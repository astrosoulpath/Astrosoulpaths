import {formatStoredMoney,storedMinorUnits,currencyDigits} from '@/lib/currency-display';
import {readCurrencyPreference,type CurrencyPreferenceData} from '@/features/account/currency-preference-api';
export type DashboardDisplay={preference:CurrencyPreferenceData;rates:Record<string,unknown>};
type Request=(path:string)=>Promise<Record<string,unknown>>;
export async function loadDashboardDisplay(currencies:unknown[],request:Request):Promise<DashboardDisplay|null>{
 try{const preference=readCurrencyPreference(await request('/currency/preferences'));const bases=[...new Set(currencies.filter((x):x is string=>typeof x==='string'&&/^[A-Z]{3}$/.test(x)))];const rates:Record<string,unknown>={};await Promise.all(bases.map(async base=>{try{rates[base]=(await request('/currency/display-rate?base='+base)).data}catch{rates[base]=null}}));return{preference,rates}}catch{return null}
}
function quote(value:unknown,base:string,target:string){
 if(!value||typeof value!=='object')return null;const q=value as Record<string,unknown>;
 if(q.available!==true||q.baseCurrency!==base||q.targetCurrency!==target||q.settlementChanged!==false||typeof q.rateDecimal!=='string'||!/^\d{1,16}(?:\.\d{1,48})?$/.test(q.rateDecimal))return null;
 if(q.source==='native'&&base===target&&q.rateDecimal==='1')return q;
 if(q.source!=='openexchangerates'||typeof q.providerTimestamp!=='string')return null;
 const time=Date.parse(q.providerTimestamp);if(!Number.isFinite(time)||Date.now()-time>86400000||time>Date.now()+300000)return null;return q;
}
/** Display-only rational arithmetic. Does not rewrite a ledger or a checkout amount. */
export function dashboardMoney(value:unknown,currency:unknown,country:unknown,display?:DashboardDisplay|null){
 const original=formatStoredMoney(value,currency,country);const fallback={primary:original,original,note:'Original transaction currency. No conversion is applied.'};
 if(typeof currency!=='string'||!display)return fallback;
 const target=display.preference.currency,locale=display.preference.countryCode??country;
 if(currency===target)return{primary:formatStoredMoney(value,currency,locale,'symbol'),original,note:'Original transaction currency; no conversion is needed.'};
 const rate=quote(display.rates[currency],currency,target);if(!rate)return{...fallback,note:'Preferred '+target+' display is unavailable without a verified current exchange rate. Original currency shown.'};
 try{const source=storedMinorUnits(value,currency),parts=(rate.rateDecimal as string).split('.'),denominator=BigInt(10)**BigInt(parts[1]?.length??0),numerator=BigInt(parts.join(''));if(numerator<=BigInt(0))return fallback;const targetDigits=currencyDigits(target),sourceScale=BigInt(10)**BigInt(currencyDigits(currency)),targetScale=BigInt(10)**BigInt(targetDigits),negative=source<BigInt(0),absolute=negative?-source:source;const top=absolute*numerator*targetScale,bottom=sourceScale*denominator,rounded=top/bottom+(top%bottom*BigInt(2)>=bottom?BigInt(1):BigInt(0));const decimal=(negative?'-':'')+String(rounded/targetScale)+(targetDigits?'.'+String(rounded%targetScale).padStart(targetDigits,'0'):'');const formatted=formatStoredMoney(decimal,target,locale,'symbol');if(formatted==='Unavailable')return fallback;return{primary:'≈ '+formatted,original,note:'Approximate display only. Original '+original+'. Rate as of '+String(rate.providerTimestamp)+'.'};}catch{return fallback}
}
