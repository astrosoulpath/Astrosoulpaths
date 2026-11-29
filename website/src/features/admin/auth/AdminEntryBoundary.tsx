"use client";
import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
export function AdminEntryBoundary({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<'checking'|'anonymous'|'error'>('checking');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/admin/session', { cache:'no-store', credentials:'same-origin', signal:controller.signal });
        if (controller.signal.aborted) return;
        if (response.status===401 || response.status===403) { setState('anonymous'); return; }
        const data: unknown = await response.json();
        const value = data && typeof data==='object' ? data as Record<string,unknown> : {};
        if (!response.ok || value.success!==true || value.authorized!==true || value.role!=='ADMIN') throw Error('Verification unavailable');
        router.replace('/admin');
      } catch { if(!controller.signal.aborted)setState('error'); }
    })();
    return () => controller.abort();
  },[router,attempt]);
  if(state==='anonymous')return children;
  return <main className="mx-auto max-w-xl px-6 py-16"><h1 className="text-3xl font-semibold">{state==='checking'?'Checking Admin access':'Admin verification is unavailable'}</h1><p role="status" className="my-4">{state==='checking'?'Confirming your existing authorized session.':'Your account has not been changed. Retry when the authorization service is available.'}</p>{state==='error'&&<button className="rounded-full border px-6 py-3" onClick={()=>{setState('checking');setAttempt(v=>v+1);}}>Retry verification</button>}</main>;
}
