"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { beginPublicAuthAttempt, publicAuthRequest, type Portal, type SessionResult } from './public-auth';
import { exchangeFirebasePhoneProof } from './firebase-phone-proof';
import s from './auth-premium.module.css';

export function FirebasePhoneSignIn({ portal, onAuthenticated, onBusyChange }: {
  portal: Portal;
  onAuthenticated: (result: SessionResult) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const confirmation = useRef<ConfirmationResult | null>(null);
  const current = useRef<() => boolean>(() => false);
  const alive = useRef(true);
  const lock = useRef(false);
  const sentAt = useRef(0);
  const id = 'firebase-phone-' + useId().replace(/[^a-zA-Z0-9-]/g, '');
  useEffect(() => { alive.current = true; return () => {
    alive.current = false;
    confirmation.current = null;
    verifier.current?.clear();
    verifier.current = null;
  }; }, []);
  useEffect(() => {
    if (!sent) return;
    const timer = window.setInterval(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [sent]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const normalized = phone.trim();
    if (!/^\+[1-9]\d{9,14}$/.test(normalized)) {
      setError('Enter your phone in international format, including + and the country code.');
      return;
    }
    if (sent && !/^\d{6}$/.test(code)) {
      setError('Enter the six-digit verification code.');
      return;
    }
    lock.current = true;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try {
      const [{ firebaseAuth }, sdk] = await Promise.all([
        import('@/lib/firebaseClient'), import('firebase/auth'),
      ]);
      if (!sent) {
        current.current = beginPublicAuthAttempt();
        verifier.current?.clear();
        verifier.current = new sdk.RecaptchaVerifier(firebaseAuth, id, { size: 'invisible' });
        const result = await sdk.signInWithPhoneNumber(firebaseAuth, normalized, verifier.current);
        if (!alive.current || !current.current()) return;
        confirmation.current = result;
        sentAt.current = Date.now();
        setCooldown(30);
        setSent(true);
      } else {
        if (!confirmation.current || !current.current() || Date.now() - sentAt.current > 600000)
          throw new Error('PHONE_REQUEST_EXPIRED');
        const credential = await confirmation.current.confirm(code);
        const result = await exchangeFirebasePhoneProof(
          firebaseAuth, credential.user, normalized, portal,
          () => alive.current && current.current(), publicAuthRequest,
        );
        if (alive.current && current.current()) {
          setCode('');
          confirmation.current = null;
          onAuthenticated(result);
        }
      }
    } catch (failure) {
      if (!alive.current) return;
      const value = failure as { code?: string; message?: string };
      if (value.code === 'auth/invalid-verification-code') setError('The code is incorrect. Check the latest message and try again.');
      else if (value.code === 'auth/too-many-requests' || value.code === 'auth/quota-exceeded') setError('Phone verification is temporarily limited. Try later or use your existing Google sign-in.');
      else if (value.code === 'auth/unauthorized-domain' || value.code === 'auth/operation-not-allowed') setError('Phone verification is not authorized for this website. Contact support or use Google.');
      else if (value.code === 'auth/code-expired' || value.message === 'PHONE_REQUEST_EXPIRED') setError('This request expired. Start a new phone verification.');
      else setError('Phone sign-in could not be completed. No accounts were merged. Retry or use your existing sign-in method.');
    } finally {
      lock.current = false;
      if (alive.current) { setBusy(false); onBusyChange(false); }
    }
  }

  return <form className={s.form} onSubmit={event => void submit(event)} aria-busy={busy}>
    {error && <p role="alert" className={s.error}>{error}</p>}
    <div className={s.field}><label htmlFor={id + '-number'}>Phone number</label>
      <input id={id + '-number'} type="tel" autoComplete="tel" inputMode="tel" placeholder="+91…" value={phone} maxLength={16} disabled={busy || sent} onChange={event => setPhone(event.target.value)} />
      <small>Firebase verifies your number. Standard message and data charges may apply. An existing account is linked only after the backend verifies ownership.</small>
    </div>
    {sent && <div className={s.field}><label htmlFor={id + '-code'}>Verification code</label>
      <input id={id + '-code'} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={busy} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
    </div>}
    <div id={id} />
    <button className={s.submit} type="submit" disabled={busy}>{busy ? 'Please wait…' : sent ? 'Verify and sign in' : 'Send verification code'}</button>
    {sent && <button type="button" disabled={busy || cooldown > 0} onClick={() => {
      confirmation.current = null;
      verifier.current?.clear();
      verifier.current = null;
      setSent(false); setCode(''); setError('');
    }}>Start a new verification</button>}
  </form>;
}
