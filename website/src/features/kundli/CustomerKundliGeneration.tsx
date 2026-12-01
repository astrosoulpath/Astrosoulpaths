"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { supportSession } from "@/features/support/customer-support-api";
import type { BirthDetails } from "./birth-details";
import { downloadCustomerKundli, generateCustomerKundli, loadExistingCustomerKundli, loadCustomerKundliHistory, readCustomerPersonalKundli, type PersonalHistoryItem } from "./customer-generation-api";
import CustomerKundliInterpretations from "./CustomerKundliInterpretations";
import { KundliResult } from "./KundliResult";

function CustomerPersonalFlow({ details, hasCustomerContext }: { details?: BirthDetails; hasCustomerContext: boolean }) {
  const [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [generated, setGenerated] = useState<Awaited<ReturnType<typeof generateCustomerKundli>> | NonNullable<Awaited<ReturnType<typeof loadExistingCustomerKundli>>["generated"]> | null>(null);
  const active = useRef<AbortController | null>(null);
  const [history, setHistory] = useState<PersonalHistoryItem[]>([]), [nextOffset, setNextOffset] = useState<number | null>(null);
  const [accessMessage, setAccessMessage] = useState("");
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_LOCAL_KUNDLI_ENABLED !== "true" || !hasCustomerContext) return;
    let controller: AbortController | undefined, stopped = false;
    let unsubscribeFirebase: (() => void) | undefined;
    const recheck = () => {
      if (stopped) return;
      controller?.abort();
      active.current?.abort(); active.current = null;
      const current = new AbortController(); controller = current;
      setGenerated(null); setHistory([]); setNextOffset(null); setAccessMessage(""); setError(""); setBusy(false);
      void loadExistingCustomerKundli(current.signal).then(async access => {
        if (stopped || current.signal.aborted) return;
        if (access.generated) { setGenerated(access.generated); setAccessMessage("Your existing Kundli was loaded. No new chart or charge was created."); }
        else setAccessMessage("Your Customer access is verified. Personal Kundli generation is free and unlimited.");
        const saved = await loadCustomerKundliHistory(current.signal); if (!current.signal.aborted) { setHistory(saved.items); setNextOffset(saved.nextOffset); }
      }).catch(failure => { if (!stopped && !current.signal.aborted) { setGenerated(null); setError(failure instanceof Error ? failure.message : "Kundli access could not be verified."); } });
    };
    recheck();
    window.addEventListener("focus", recheck);
    window.addEventListener("asp-auth-changed", recheck);
    // Provider sign-out/account switches invalidate a displayed private report,
    // even when an old backend token remains in this browser's storage.
    void Promise.all([import("firebase/auth"), import("@/lib/firebaseClient")]).then(([sdk, client]) => {
      if (!stopped) unsubscribeFirebase = sdk.onAuthStateChanged(client.firebaseAuth, recheck);
    }).catch(() => { if (!stopped) { controller?.abort(); setGenerated(null); setAccessMessage(""); setError("Customer identity verification is unavailable. No private report is displayed."); } });
    return () => { stopped = true; controller?.abort(); unsubscribeFirebase?.(); window.removeEventListener("focus", recheck); window.removeEventListener("asp-auth-changed", recheck); };
  }, [hasCustomerContext]);
  useEffect(() => () => active.current?.abort(), []);
  async function run(pdfLanguage?: "en" | "hi") {
    if (active.current) return;
    const controller = new AbortController(); active.current = controller; setBusy(true); setError("");
    try {
      if (pdfLanguage && generated) {
        const blob = await downloadCustomerKundli(generated.owner, pdfLanguage, controller.signal, generated.reportId);
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob), link = document.createElement("a");
        link.href = url; link.download = `my-kundli-${pdfLanguage}.pdf`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        if (!details) throw Error("Check your birth details before requesting a new personal Kundli.");
        const next = await generateCustomerKundli(details, accepted, controller.signal);
        if (!controller.signal.aborted) { setGenerated(next); const saved = await loadCustomerKundliHistory(controller.signal); if (controller.signal.aborted) return; setHistory(saved.items); setNextOffset(saved.nextOffset); requestAnimationFrame(() => document.getElementById("customer-kundli-result")?.scrollIntoView({ block: "start", behavior: "smooth" })); }
      }
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to generate your Kundli."); }
    finally { if (active.current === controller) active.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  async function openSaved(id?: string) {
    if (active.current) return;
    const controller = new AbortController(); active.current = controller; setBusy(true); setError("");
    try {
      if (id) { setGenerated(null); const saved = await readCustomerPersonalKundli(id, controller.signal); if (!controller.signal.aborted) setGenerated(saved); }
      else if (nextOffset !== null) { const older = await loadCustomerKundliHistory(controller.signal, nextOffset); if (!controller.signal.aborted) { setHistory(current => [...current, ...older.items.filter(item => !current.some(row => row.id === item.id))]); setNextOffset(older.nextOffset); } }
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Personal history is unavailable."); }
    finally { if (active.current === controller) active.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  if (process.env.NEXT_PUBLIC_LOCAL_KUNDLI_ENABLED !== "true") return null;
  return <section aria-label="Generate your personal Kundli">
    {!hasCustomerContext && <p>Open your Customer portal to access your personal Kundli. No Astrologer registration, KYC or professional subscription is required.</p>}
    {details && <><p>Your personal Kundli is free and unlimited and uses your own birth profile. Generating saves these details to that profile. No professional subscription or paid consultation is required.</p>
    <label><input type="checkbox" checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)} /> These are my own birth details. I agree to save them to my profile and calculate my Kundli.</label>
    <button type="button" disabled={busy || !accepted} onClick={() => void run()}>{busy ? "Please wait…" : "Generate Kundli"}</button></>}
    {accessMessage && <p role="status">{accessMessage}</p>}
    {error && <p role="alert">{error}</p>}
    {hasCustomerContext && <section id="personal-kundli-history" className="my-6 rounded-xl border border-[#D4AF37]/30 bg-[#FAF7F0] p-4"><h3 className="text-xl font-semibold">Your personal Kundli history</h3>{history.length ? <ul className="mt-3 space-y-2">{history.map(item => <li key={item.id}><button type="button" disabled={busy} onClick={() => void openSaved(item.id)}>{item.name} · {item.dob} · {item.tob}</button></li>)}</ul> : <p>Your saved personal Kundlis appear here after generation.</p>}{nextOffset !== null && <button type="button" disabled={busy} onClick={() => void openSaved()}>Load older personal reports</button>}</section>}
    {generated && <><p role="status">Your saved Kundli is ready.</p><button type="button" disabled={busy} onClick={() => void run("en")}>Download English PDF</button><button type="button" disabled={busy} onClick={() => void run("hi")}>Download Hindi PDF</button><p>PDF layout is available in English and Hindi. Saved interpretations remain in their recorded language.</p><div id="customer-kundli-result"><KundliResult result={generated.result} predictionActions={generated.reportId ? <CustomerKundliInterpretations reportId={generated.reportId} owner={generated.owner} onCompleted={async (signal) => { const updated = await readCustomerPersonalKundli(generated.reportId!, signal); if (!signal.aborted && supportSession() === generated.owner) setGenerated(current => current && current.reportId === generated.reportId && current.owner === generated.owner ? updated : current); }} /> : undefined} /></div></>}
  </section>;
}

function customerSnapshot() {
  try { return supportSession(); } catch { return ""; }
}
function subscribeCustomer(notify: () => void) {
  const events = ["asp-auth-changed", "storage", "focus", "pageshow"];
  events.forEach(event => window.addEventListener(event, notify));
  return () => events.forEach(event => window.removeEventListener(event, notify));
}
export default function CustomerKundliGeneration({ details }: { details?: BirthDetails }) {
  const owner = useSyncExternalStore(subscribeCustomer, customerSnapshot, () => "");
  return <CustomerPersonalFlow key={owner} details={details} hasCustomerContext={!!owner} />;
}
