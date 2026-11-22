"use client";
import { useEffect, useRef, useState } from "react";
import type { BirthDetails } from "./birth-details";
import { downloadCustomerKundli, generateCustomerKundli } from "./customer-generation-api";
import { KundliResult } from "./KundliResult";

export default function CustomerKundliGeneration({ details }: { details: BirthDetails }) {
  const [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [generated, setGenerated] = useState<Awaited<ReturnType<typeof generateCustomerKundli>> | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function run(pdf = false) {
    if (active.current) return;
    const controller = new AbortController(); active.current = controller; setBusy(true); setError("");
    try {
      if (pdf && generated) {
        const blob = await downloadCustomerKundli(generated.owner, generated.language, controller.signal);
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob), link = document.createElement("a");
        link.href = url; link.download = `my-kundli-${generated.language}.pdf`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        const next = await generateCustomerKundli(details, accepted, controller.signal);
        if (!controller.signal.aborted) setGenerated(next);
      }
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to generate your Kundli."); }
    finally { if (active.current === controller) active.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  if (process.env.NEXT_PUBLIC_LOCAL_KUNDLI_ENABLED !== "true") return null;
  return <section aria-label="Generate your free Kundli">
    <p>Your free Kundli uses your own birth profile. Generating saves these details to that profile. No professional subscription or paid consultation is required.</p>
    <label><input type="checkbox" checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)} /> These are my own birth details. I agree to save them to my profile and calculate my Kundli.</label>
    <button type="button" disabled={busy || !accepted} onClick={() => void run()}>{busy ? "Please wait…" : "Generate Free Kundli"}</button>
    {error && <p role="alert">{error}</p>}
    {generated && <><p role="status">Your Kundli is ready. Your birth profile has been saved.</p><button type="button" disabled={busy} onClick={() => void run(true)}>Download {generated.language === "hi" ? "Hindi" : generated.language === "en" ? "English" : generated.language} PDF</button><KundliResult result={generated.result} /></>}
  </section>;
}
