"use client";

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { verifyCustomerSession } from './customer-session';
import { safeProfessionalHistoryRedirect, sessionCandidate, verifyNavigationSession, type NavigationSession, type Portal } from './public-auth';
import { authenticatedEntryDestination } from './auth-entry-policy';

/** Cookie/local-storage hints select a verifier; only its server result redirects. */
export function PublicAuthBoundary({ portal, children }: { portal: Portal; children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<'checking' | 'anonymous' | 'error'>('checking');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let controller: AbortController | undefined;
    let alive = true;
    const verify = () => {
      controller?.abort();
      const current = new AbortController(); controller = current;
      setState('checking');
      void (async () => {
        try {
          const pathname = portal === 'astrologer' ? '/astrologer/dashboard' : '/dashboard';
          const candidate = sessionCandidate(pathname);
          // A Customer login cannot grant or consume an Astrologer context.
          if (!candidate || candidate.portal !== portal) {
            if (alive && !current.signal.aborted) setState('anonymous');
            return;
          }
          const verified: NavigationSession | null = portal === 'customer'
            ? await verifyCustomerSession(current.signal)
            : await verifyNavigationSession(pathname, current.signal);
          if (!alive || current.signal.aborted) return;
          const destination = authenticatedEntryDestination(verified, portal);
          if (destination) router.replace(portal === 'astrologer' && destination === '/astrologer/dashboard' ? safeProfessionalHistoryRedirect(new URLSearchParams(window.location.search).get('returnTo')) : destination);
          else setState('anonymous');
        } catch {
          if (alive && !current.signal.aborted) setState('error');
        }
      })();
    };
    verify();
    const changed = (event: Event) => {
      if (event instanceof StorageEvent && event.key && !['asp_user', 'asp_customer_access_token', 'asp_astrologer_access_token', 'asp_access_token'].includes(event.key)) return;
      verify();
    };
    window.addEventListener('asp-auth-changed', changed);
    window.addEventListener('storage', changed);
    return () => { alive = false; controller?.abort(); window.removeEventListener('asp-auth-changed', changed); window.removeEventListener('storage', changed); };
  }, [portal, router, attempt]);
  if (state === 'anonymous') return children;
  return <main className="mx-auto max-w-xl px-6 py-16" aria-busy={state === 'checking'}>
    <h1 className="text-3xl font-semibold">{state === 'checking' ? 'Checking your account' : 'Account verification is unavailable'}</h1>
    <p role="status" className="mt-4">{state === 'checking' ? 'Confirming your current access before opening sign-in.' : 'Your saved account has not been changed. Check your connection and retry.'}</p>
    {state === 'error' && <button className="mt-5 rounded-full border px-6 py-3" onClick={() => setAttempt(value => value + 1)}>Retry verification</button>}
  </main>;
}
