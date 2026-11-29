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
  if (response.status === 401 || response.status === 403) throw Error("Your Customer session could not authorize this request. Sign in again.");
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
  const offset = form.timezoneName.trim()
    ? resolveIanaBirthTime(form.dob, form.tob, form.timezoneName.trim()).offsetHours
    : Number(form.timezone);
  return { fullName: form.name.trim(), gender: form.gender, dateOfBirth: form.dob, timeOfBirth: form.tob,
    birthTimeKnown: true, latitude: Number(form.lat), longitude: Number(form.lon), timezone: offset,
    // Clear any previous IANA zone when switching to a verified numeric-only location.
    timezoneName: form.timezoneName.trim(), city: form.birthPlace.trim(), lang: form.language };
}
export async function generateCustomerKundli(form: BirthDetails, accepted: boolean, signal: AbortSignal) {
  if (!accepted) throw Error("Confirm that these are your own birth details and may be saved to your profile.");
  const payload = customerBirthPayload(form); // Reject invalid/DST-gap input before any write.
  const owner = supportSession();
  const current = record(await (await request(owner, "/user/profile", signal)).json());
  assertSession(owner, signal);
  if (current.success !== true || !(current.data === null || typeof current.data === "object")) throw Error("Your birth profile could not be verified.");
  const method = current.data ? "PATCH" : "POST";
  const saved = record(await (await request(owner, "/user/profile", signal, payload, method)).json());
  assertSession(owner, signal);
  if (saved.success !== true) throw Error("Your birth profile was not saved. No calculation was requested.");
  const body = record(await (await request(owner, `/kundli/my-kundli?lang=${encodeURIComponent(form.language)}`, signal)).json());
  assertSession(owner, signal);
  const data = record(body.data), profile = record(data.profile), kundli = record(data.kundli), report = record(data.report);
  if (body.success !== true || typeof kundli.id !== "string" || !Array.isArray(report.planetaryPositions) || !report.planetaryPositions.length) throw Error("No complete Kundli calculation was returned.");
  const result = normalizeKundliData({ ...kundli, ...profile, id: kundli.id, lang: form.language,
    createdAt: typeof kundli.createdAt === "string" ? kundli.createdAt : "", report,
  } as Parameters<typeof normalizeKundliData>[0]);
  return { result, owner, language: form.language };
}
export async function downloadCustomerKundli(owner: string, language: string, signal: AbortSignal) {
  const response = await request(owner, `/kundli/my-kundli/pdf?lang=${encodeURIComponent(language)}`, signal);
  if (!response.headers.get("content-type")?.toLowerCase().includes("application/pdf")) throw Error("No PDF was returned.");
  const blob = await response.blob(); assertSession(owner, signal);
  if (!blob.size || blob.size > 25 * 1024 * 1024 || await blob.slice(0, 5).text() !== "%PDF-") throw Error("The PDF response was invalid.");
  assertSession(owner, signal); return blob;
}
