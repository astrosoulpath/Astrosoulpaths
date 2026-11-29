"use client";
import styles from "./currency-preferences.module.css";
import { readCurrencyPreference, preferenceStatus, saveConfirmedCurrencyPreference } from './currency-preference-api';
import { useEffect, useRef, useState } from 'react';
import { publicAuthBase, sessionCandidate, verifyNavigationSession } from '@/features/auth/public-auth';
import { verifyCustomerSession } from '@/features/auth/customer-session';
const currencies=['INR','USD','GBP','EUR','CAD','AUD','AED','JPY','SGD','NZD','CHF','HKD','MYR','SAR','QAR','KWD','BHD','OMR','ZAR'];
const countries=[['IN','India'],['US','United States'],['GB','United Kingdom'],['FR','France'],['DE','Germany'],['CA','Canada'],['AU','Australia'],['AE','United Arab Emirates'],['JP','Japan'],['SG','Singapore'],['NZ','New Zealand'],['CH','Switzerland'],['HK','Hong Kong'],['MY','Malaysia'],['SA','Saudi Arabia'],['QA','Qatar'],['KW','Kuwait'],['BH','Bahrain'],['OM','Oman'],['ZA','South Africa']];
export function CurrencyPreferences() {
 const saveLock=useRef(false);
 const [currency,setCurrency]=useState(''),[country,setCountry]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(true),[message,setMessage]=useState('Checking your account preferences…');
 useEffect(()=>{const controller=new AbortController();void(async()=>{try{let owner=sessionCandidate('/dashboard');if(!owner)throw Error('Sign in to save account preferences.');const verified=owner.portal==='customer'?await verifyCustomerSession(controller.signal):await verifyNavigationSession('/astrologer/dashboard',controller.signal);if(!verified)throw Error('Sign in to save account preferences.');owner=sessionCandidate('/dashboard');if(!owner)throw Error('Sign in to save account preferences.');const response=await fetch(publicAuthBase()+'/currency/preferences',{headers:{Authorization:'Bearer '+owner.token},cache:'no-store',credentials:'omit',signal:controller.signal});if(!response.ok)throw Error('Account currency preferences are temporarily unavailable. Your amounts retain their original currencies.');const data=readCurrencyPreference(await response.json());if(sessionCandidate('/dashboard')?.snapshot!==owner.snapshot)throw Error('Account changed.');if(!controller.signal.aborted){setCurrency(data.currency);setCountry(data.countryCode??'');setReady(data.storageReady);setMessage(preferenceStatus(data));}}catch(error){if(!controller.signal.aborted)setMessage(error instanceof Error?error.message:'Preferences are unavailable.');}finally{if(!controller.signal.aborted)setBusy(false);}})();return()=>controller.abort();},[]);
 async function save(){
  if(!ready||busy||saveLock.current)return;saveLock.current=true;setBusy(true);
  const owner=sessionCandidate('/dashboard');
  try{
   if(!owner)throw Error('Sign in again.');
   const current=()=>sessionCandidate('/dashboard')?.snapshot===owner.snapshot;
   const confirmed=await saveConfirmedCurrencyPreference({currency,...(country?{countryCode:country}:{})},async(method,body)=>{
    if(!current())throw Error('Account changed.');
    const response=await fetch(publicAuthBase()+'/currency/preferences',{method,headers:{Authorization:'Bearer '+owner.token,...(method==='PATCH'?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
    if(!current()||!response.ok)throw Error('Your preference save could not be confirmed. Check your session and retry.');
    return response.json();
   },current);
   setCurrency(confirmed.currency);setCountry(confirmed.countryCode??'');
   setMessage('Account preference saved and verified. Original transaction and payment currencies are unchanged.');
  }catch(error){setMessage(error instanceof Error?error.message:'Saving was not confirmed.');}
  finally{saveLock.current=false;setBusy(false);}
 }

 return <section className={styles.card}><h1 className={styles.title}>Country and currency</h1><p className={styles.intro}>Choose how you prefer to view amounts. Wallet balances, receipts, refunds and checkout retain their original currencies. A display preference does not enable an international payment method.</p><p role="status" className={styles.status}>{message}</p><div className={styles.fields}><label>Account country<select className={styles.select} value={country} onChange={e=>setCountry(e.target.value)} disabled={busy}><option value="">Not selected</option>{countries.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label><label>Preferred currency<select className={styles.select} value={currency} onChange={e=>setCurrency(e.target.value)} disabled={busy}><option value="">Original transaction currency</option>{currencies.map(code=><option key={code}>{code}</option>)}</select></label></div><button className={styles.save} disabled={!ready||busy||!currency} onClick={()=>void save()}>{busy?'Please wait…':ready?'Save account preference':'Saving unavailable'}</button><p className={styles.note}>When fresh approved exchange rates are unavailable, the original currency is shown. No IP-based switching or location permission is required.</p></section>;
}
