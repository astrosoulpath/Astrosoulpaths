"use client";
import Link from 'next/link';
import {useRef,useState,type FormEvent} from 'react';
import {AuthShell} from './AuthShell';
import s from './auth-premium.module.css';
import {beginPublicAuthAttempt, type Portal} from './public-auth';
/** Provider registration only: no client-created backend identity or approval flags. */
export function AstrologerEmailSignup({portal="astrologer"}:{portal?:Portal}={}){
 const professional=portal==="astrologer",login=professional?"/astrologer/login":"/login?method=email";
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState('');const lock=useRef(false);
 const [fullName,setFullName]=useState(''),[show,setShow]=useState(false);
 async function submit(event:FormEvent){event.preventDefault();if(lock.current)return;if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())||email.length>254||password.length<8||password.length>72||(!professional&&(fullName.trim().length<2||fullName.trim().length>100))){setError('Check your name, email and password (8–72 characters).');return;}if(password!==confirmation){setError('Passwords must match.');return;}lock.current=true;setBusy(true);setError('');
  try{const [{firebaseAuth},{createUserWithEmailAndPassword,sendEmailVerification,signOut,updateProfile}]=await Promise.all([import('@/lib/firebaseClient'),import('firebase/auth')]);
   // Do not replace a different provider session to register another identity.
   const activeUid=()=>firebaseAuth.currentUser?.uid;
   await firebaseAuth.authStateReady();if(activeUid())throw Error('Use the existing signed-in account through '+(professional?'Astrologer Login':'Customer Login')+'. Sign out normally before registering a different identity.');
   const current=beginPublicAuthAttempt();const credential=await createUserWithEmailAndPassword(firebaseAuth,email.trim().toLowerCase(),password);
   if(!current()||activeUid()!==credential.user.uid)throw Error('Account changed. Reopen the correct sign-in flow.');
   if(!professional) await updateProfile(credential.user,{displayName:fullName.trim()});
   await sendEmailVerification(credential.user,{url:window.location.origin+login});
   if(!current()||activeUid()!==credential.user.uid)throw Error('Account changed. Use your existing sign-in method.');
   await signOut(firebaseAuth);setPassword('');setConfirmation('');setDone(true);
  }catch(e){setError(e instanceof Error&&!('code' in e)?e.message:'Registration was not confirmed. If this email already has an account, use its original sign-in provider. A new account is not linked automatically. If a verification email was sent, verify it and sign in normally.');}
  finally{lock.current=false;setBusy(false);}
 }
 return <AuthShell eyebrow={professional?"Professional application":"Create your account"} title={professional?"Create an email identity":"Register with email"} description="Use your existing provider for an existing account. Email verification is required; accounts are never linked automatically.">{error&&<p role="alert" className={s.error}>{error}</p>}{done?<p role="status">Check your email to verify the address, then sign in using your verified email. Your canonical account and access are determined by the authorized backend workflow.</p>:<form className={s.form} onSubmit={submit}>{!professional&&<label>Full name<input required autoComplete="name" maxLength={100} value={fullName} disabled={busy} onChange={event=>setFullName(event.target.value)}/></label>}<label>Email<input required type="email" autoComplete="email" maxLength={254} value={email} disabled={busy} onChange={event=>setEmail(event.target.value)}/></label><label>Password<input required type={show?"text":"password"} autoComplete="new-password" minLength={8} maxLength={72} value={password} disabled={busy} onChange={event=>setPassword(event.target.value)}/></label><label>Confirm password<input required type={show?"text":"password"} autoComplete="new-password" minLength={8} maxLength={72} value={confirmation} disabled={busy} onChange={event=>setConfirmation(event.target.value)}/></label><button type="button" disabled={busy} aria-pressed={show} onClick={()=>setShow(value=>!value)}>{show?"Hide passwords":"Show passwords"}</button><p>By registering, review our <Link href="/terms">Terms</Link> and <Link href="/privacy-policy">Privacy Policy</Link>.</p><button className={s.submit} disabled={busy}>{busy?'Registering…':'Register and verify email'}</button></form>}<div className={s.alternate}><Link href={login}>{professional?"Google or Email Astrologer Login":"Google or Email Customer Login"}</Link></div></AuthShell>;
}
