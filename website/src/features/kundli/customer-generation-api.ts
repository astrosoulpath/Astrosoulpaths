import { verifyCustomerSession } from "@/features/auth/customer-session";
import { supportBase, supportSession } from "@/features/support/customer-support-api";
import { normalizeKundliData } from "@/services/kundliService";
import { birthErrors, type BirthDetails } from "./birth-details";
import { resolveIanaBirthTime } from "./iana-birth-time";

type RecordValue = Record<string, unknown>;
function record(value: unknown): RecordValue {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
}
function assertSession(owner: string, signal: AbortSignal) {
  if (signal.aborted || !owner || supportSession() !== owner) throw Error("Your Customer session changed. Sign in again before continuing.");
  const token = (JSON.parse(owner) as string[])[0];
  if (!token || localStorage.getItem("asp_customer_access_token") !== token) throw Error("Sign in with your Customer account before continuing.");
}
function assertLocalActivation() {
  if (process.env.NEXT_PUBLIC_LOCAL_KUNDLI_ENABLED !== "true" || typeof window === "undefined" || !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) {
    throw Error("Customer generation is not activated in this local workspace.");
  }
}
async function request(owner: string, path: string, signal: AbortSignal, payload?: RecordValue, method = "GET") {
  assertLocalActivation(); assertSession(owner, signal);
  const base = supportBase();
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname)) throw Error("Local Kundli verification requires an isolated local backend.");
  const token = (JSON.parse(owner) as string[])[0];
  const response = await fetch(base + path, {
    method, headers: { Authorization: `Bearer ${token}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
    credentials: "omit", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
  });
  assertSession(owner, signal);
  if (response.status === 401 || response.status === 403) {
    const body = record(await response.json().catch(() => null));
    const reason = body.code === "CUSTOMER_CONTEXT_REQUIRED"
      ? "Open your Customer portal to access your personal Kundli. Your account roles have not changed."
      : body.message === "Customer account is inactive or blocked"
        ? "This Customer account is inactive or blocked."
        : response.status === 403 ? "The backend denied permission for this operation. Signing in again does not grant permission."
          : "The backend could not verify the current Customer session.";
    throw Error(`${reason} (${method} ${path.split("?")[0]}: ${response.status})`);
  }
  if (response.status === 409) {
    const body: unknown = await response.json().catch(() => null);
    assertSession(owner, signal);
    if (record(body).code === "CUSTOMER_KUNDLI_HISTORY_REVIEW_REQUIRED") {
      throw Error("Your earlier Kundli history needs verification. Your existing authorized reports remain available; contact support before generating again.");
    }
  }
  if (!response.ok) throw Error("Unable to complete this Kundli request. Check your birth profile and try again.");
  return response;
}
export function customerBirthPayload(form: BirthDetails) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (Object.keys(birthErrors(form, today)).length) throw Error("Check the birth details before generating.");
  const manualOffset = form.timezone.trim() ? Number(form.timezone) : undefined;
  if (manualOffset !== undefined && (!Number.isFinite(manualOffset) || manualOffset < -12 || manualOffset > 14)) {
    throw Error("Enter a verified historical UTC offset between -12 and +14.");
  }
  const offset = form.timezoneName.trim()
    ? resolveIanaBirthTime(form.dob, form.tob, form.timezoneName.trim(), manualOffset).offsetHours
    : Number(form.timezone);
  if (form.timezoneName.trim() && manualOffset !== undefined && Math.abs(offset - manualOffset) > 1e-9) {
    throw Error("The supplied historical offset conflicts with this birthplace and birth time.");
  }
  return { fullName: form.name.trim(), gender: form.gender, dateOfBirth: form.dob, timeOfBirth: form.tob,
    birthTimeKnown: true, latitude: Number(form.lat), longitude: Number(form.lon), timezone: offset,
    // Clear any previous IANA zone when switching to a verified numeric-only location.
    timezoneName: form.timezoneName.trim(), city: form.birthPlace.trim(), lang: form.language };
}
export async function loadExistingCustomerKundli(signal: AbortSignal) {
  const verified = await verifyCustomerSession(signal);
  if (!verified || verified.portal !== "customer" || verified.role !== "CUSTOMER") throw Error("A verified Customer context is required. No calculation was requested.");
  const owner = supportSession();
  const body = record(await (await request(owner, "/kundli/personal/access", signal)).json());
  assertSession(owner, signal);
  const data = record(body.data);
  const statuses = ["EXISTING_REPORT", "ELIGIBLE"];
  if (body.success !== true || typeof data.status !== "string" || !statuses.includes(data.status)) throw Error("Kundli access could not be verified. No calculation was requested.");
  if (data.status !== "EXISTING_REPORT") return { status: data.status, generated: null };
  const existing = record(data.existing), kundli = record(existing.kundli), profile = record(existing.profile), report = record(existing.report);
  if (typeof kundli.id !== "string" || !Array.isArray(report.planetaryPositions) || !report.planetaryPositions.length) throw Error("The saved report is incomplete. No replacement calculation was requested.");
  if (existing.userId !== verified.id) throw Error("The saved Kundli does not belong to the verified Customer. No report was displayed.");
  const language = typeof report.language === "string" ? report.language : "en";
  const result = normalizeKundliData({ ...kundli, ...profile, id: kundli.id, lang: language, createdAt: typeof kundli.createdAt === "string" ? kundli.createdAt : "", report } as Parameters<typeof normalizeKundliData>[0]);
  return { status: data.status, generated: { result, owner, language, reportId: typeof existing.personalReportId === "string" ? existing.personalReportId : undefined } };
}

export async function generateCustomerKundli(form: BirthDetails, accepted: boolean, signal: AbortSignal) {
  if (!accepted) throw Error("Confirm that these are your own birth details and may be saved to your profile.");
  const payload = customerBirthPayload(form); // Reject invalid/DST-gap input before any write.
  // Use the existing server verifier and provider renewal before snapshotting
  // the token. Never retry a generation or switch roles after a denial.
  const verified = await verifyCustomerSession(signal);
  if (!verified || verified.portal !== "customer" || verified.role !== "CUSTOMER") throw Error("A verified Customer context is required. No calculation was requested.");
  const owner = supportSession();
  const current = record(await (await request(owner, "/user/profile", signal)).json());
  assertSession(owner, signal);
  if (current.success !== true || !(current.data === null || typeof current.data === "object")) throw Error("Your birth profile could not be verified.");
  const method = current.data ? "PATCH" : "POST";
  const saved = record(await (await request(owner, "/user/profile", signal, payload, method)).json());
  assertSession(owner, signal);
  if (saved.success !== true) throw Error("Your birth profile was not saved. No calculation was requested.");
  const body = record(await (await request(owner, "/kundli/personal/generate", signal, { name: payload.fullName, gender: payload.gender, birthPlace: payload.city, dob: payload.dateOfBirth, tob: payload.timeOfBirth, lat: payload.latitude, lon: payload.longitude, timezone: payload.timezone, timezoneName: payload.timezoneName, lang: form.language, consent: true }, "POST")).json());
  assertSession(owner, signal);
  const data = record(body.data), profile = record(data.profile), kundli = record(data.kundli), report = record(data.report);
  if (data.userId !== verified.id || typeof data.personalReportId !== "string") throw Error("The personal report ownership could not be verified.");
  if (body.success !== true || typeof kundli.id !== "string" || !Array.isArray(report.planetaryPositions) || !report.planetaryPositions.length) throw Error("No complete Kundli calculation was returned.");
  const result = normalizeKundliData({ ...kundli, ...profile, id: kundli.id, lang: form.language,
    createdAt: typeof kundli.createdAt === "string" ? kundli.createdAt : "", report,
  } as Parameters<typeof normalizeKundliData>[0]);
  return { result, owner, language: form.language, reportId: data.personalReportId as string };
}
export async function downloadCustomerKundli(owner: string, language: string, signal: AbortSignal, reportId?: string) {
  const verified = await verifyCustomerSession(signal);
  if (!verified || verified.portal !== "customer" || verified.role !== "CUSTOMER") throw Error("A verified Customer session is required before downloading a private PDF.");
  assertSession(owner, signal);
  const path = reportId ? `/kundli/personal/reports/${encodeURIComponent(reportId)}/pdf?lang=${encodeURIComponent(language)}` : `/kundli/my-kundli/pdf?lang=${encodeURIComponent(language)}`;
  const response = await request(owner, path, signal);
  if (!response.headers.get("content-type")?.toLowerCase().includes("application/pdf")) throw Error("No PDF was returned.");
  const blob = await response.blob(); assertSession(owner, signal);
  if (!blob.size || blob.size > 25 * 1024 * 1024 || await blob.slice(0, 5).text() !== "%PDF-") throw Error("The PDF response was invalid.");
  assertSession(owner, signal); return blob;
}

export type PersonalHistoryItem = { id: string; name: string; dob: string; tob: string; createdAt: string };
export async function loadCustomerKundliHistory(signal: AbortSignal, offset = 0): Promise<{ items: PersonalHistoryItem[]; nextOffset: number | null }> {
  const verified = await verifyCustomerSession(signal);
  if (!verified || verified.portal !== "customer" || verified.role !== "CUSTOMER") throw Error("A verified Customer session is required.");
  const owner = supportSession();
  const body = record(await (await request(owner, `/kundli/personal/reports?offset=${offset}`, signal)).json());
  const data = record(body.data);
  if (body.success !== true || !Array.isArray(data.items)) throw Error("Personal history is unavailable.");
  const items = data.items.filter((v: unknown): v is PersonalHistoryItem => { const r = record(v); return ["id", "name", "dob", "tob", "createdAt"].every(k => typeof r[k] === "string"); });
  return { items, nextOffset: typeof data.nextOffset === "number" ? data.nextOffset : null };
}
export async function readCustomerPersonalKundli(id: string, signal: AbortSignal) {
  const verified = await verifyCustomerSession(signal);
  if (!verified || verified.portal !== "customer" || verified.role !== "CUSTOMER") throw Error("A verified Customer session is required.");
  const owner = supportSession();
  const body = record(await (await request(owner, `/kundli/personal/reports/${encodeURIComponent(id)}`, signal)).json());
  const data = record(body.data), profile = record(data.profile), kundli = record(data.kundli), report = record(data.report);
  if (body.success !== true || data.userId !== verified.id || data.personalReportId !== id || typeof kundli.id !== "string" || !Array.isArray(report.planetaryPositions)) throw Error("The personal report ownership could not be verified.");
  const language = typeof report.language === "string" ? report.language : "en";
  const result = normalizeKundliData({ ...kundli, ...profile, id: kundli.id, lang: language, createdAt: typeof kundli.createdAt === "string" ? kundli.createdAt : "", report } as Parameters<typeof normalizeKundliData>[0]);
  return { result, owner, language, reportId: id };
}

export type PersonalInterpretationStatus = { status: "READY" | "AVAILABLE" | "IN_PROGRESS" | "APPROVAL_REQUIRED" | "REVIEW_REQUIRED"; canComplete: boolean };
async function interpretationRequest(id: string, owner: string, signal: AbortSignal, accepted?: boolean): Promise<PersonalInterpretationStatus> {
  const verified = await verifyCustomerSession(signal);
  if (!verified || verified.portal !== "customer" || verified.role !== "CUSTOMER") throw Error("A verified Customer session is required.");
  assertSession(owner, signal);
  const body = record(await (await request(owner, `/kundli/personal/reports/${encodeURIComponent(id)}/interpretations`, signal, accepted === undefined ? undefined : { accepted }, accepted === undefined ? "GET" : "POST")).json());
  const data = record(body.data);
  if (body.success !== true || !["READY", "AVAILABLE", "IN_PROGRESS", "APPROVAL_REQUIRED", "REVIEW_REQUIRED"].includes(String(data.status))) throw Error("Detailed guidance is temporarily unavailable.");
  return { status: data.status as PersonalInterpretationStatus["status"], canComplete: data.canComplete === true };
}
export function loadCustomerInterpretationStatus(id: string, owner: string, signal: AbortSignal) { return interpretationRequest(id, owner, signal); }
export function completeCustomerInterpretations(id: string, owner: string, accepted: boolean, signal: AbortSignal) {
  if (!accepted) throw Error("Confirm use of your saved chart information.");
  return interpretationRequest(id, owner, signal, true);
}
