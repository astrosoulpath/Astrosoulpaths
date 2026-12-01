"use client";
import { useEffect, useRef, useState } from "react";
import { completeCustomerInterpretations, loadCustomerInterpretationStatus, type PersonalInterpretationStatus } from "./customer-generation-api";

export default function CustomerKundliInterpretations({ reportId, owner, onCompleted }: { reportId: string; owner: string; onCompleted: (signal: AbortSignal) => Promise<void> }) {
  const [status, setStatus] = useState<PersonalInterpretationStatus | null>(null), [accepted, setAccepted] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    const c = new AbortController(); active.current = c; setStatus(null); setAccepted(false); setError("");
    void loadCustomerInterpretationStatus(reportId, owner, c.signal).then(value => { if (!c.signal.aborted) setStatus(value); }).catch(() => { if (!c.signal.aborted) setError("We couldn't check your detailed guidance. Please try again later."); }).finally(() => { if (active.current === c) active.current = null; });
    return () => { c.abort(); active.current?.abort(); active.current = null; };
  }, [reportId, owner]);
  async function check(prepare = false) {
    if (active.current) return;
    const c = new AbortController(); active.current = c; setBusy(true); setError("");
    try {
      const next = prepare ? await completeCustomerInterpretations(reportId, owner, accepted, c.signal) : await loadCustomerInterpretationStatus(reportId, owner, c.signal);
      if (c.signal.aborted) return;
      setStatus(next);
      if (next.status === "READY") await onCompleted(c.signal);
    } catch { if (!c.signal.aborted) setError("We couldn't complete your detailed guidance. Your saved chart is unchanged. Please contact support before trying again."); }
    finally { if (active.current === c) active.current = null; if (!c.signal.aborted) setBusy(false); }
  }
  return <section className="my-6 rounded-2xl border border-[#D4AF37]/30 bg-[#FAF7F0] p-5" aria-label="Detailed personal guidance">
    <h3 className="text-xl font-semibold text-[#0B1026]">Your detailed guidance</h3>
    <p className="mt-2 leading-relaxed">Personal interpretations use this saved chart. Preparing them does not change your birth details or calculate another chart.</p>
    {status?.status === "READY" ? <p role="status" className="mt-3">Your detailed guidance is ready.</p> : status?.status === "IN_PROGRESS" ? <p role="status" className="mt-3">Your guidance is being prepared. You can return to this saved report later.</p> : status?.status === "REVIEW_REQUIRED" ? <p role="status" className="mt-3">Please contact support to complete the guidance for this chart.</p> : <p role="status" className="mt-3">Detailed guidance is not available for this chart yet.</p>}
    {status?.canComplete && <div className="mt-4 space-y-3"><label className="flex items-start gap-3"><input type="checkbox" checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)} /><span>I agree to use my saved chart information for AI-assisted guidance.</span></label><button type="button" disabled={busy || !accepted} onClick={() => void check(true)}>{busy ? "Preparing guidance…" : "Prepare detailed guidance"}</button></div>}
    {status?.status === "IN_PROGRESS" && <button type="button" className="mt-4" disabled={busy} onClick={() => void check()}>Check guidance readiness</button>}
    {error && <p role="alert" className="mt-3">{error}</p>}
  </section>;
}
