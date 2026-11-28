'use client';
import {publicAuthBase,sessionCandidate,verifyNavigationSession} from '../auth/public-auth';
import {inboxRequest} from './inbox-api';
import {subscriptionPath,type SubscriptionRole} from './subscription-api';
import {workerBindingReceipt} from './web-push-binding';
type Binding={token:string;credential:string;snapshot:string;path:string;ownerId:string;bindingId:string;role:SubscriptionRole};
let binding:Binding|null=null,version=0,queue:Promise<unknown>=Promise.resolve();
const optIn='asp_web_push_opt_in',ownerKey='asp_web_push_owner',bindingKey='asp_web_push_binding',backgroundKey='asp_web_push_background';
const enabled=()=>process.env.NEXT_PUBLIC_WEB_PUSH_ENABLED==='true',vapid=()=>process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY||'';
function serial<T>(work:()=>Promise<T>):Promise<T>{const task=async():Promise<T>=>{if(navigator.locks)return await navigator.locks.request('asp-web-push',work);return await work();};const next=queue.then(task,task);queue=next.catch(()=>{});return next;}
async function sdk(){const {isSupported,getMessaging}=await import('firebase/messaging');if(!await isSupported())throw Error('Push is not supported by this browser.');const {default:app}=await import('@/lib/firebaseClient');return getMessaging(app);}
async function device(action:string,token:string,credential:string,deviceId?:string){const r=await fetch(publicAuthBase()+'/notifications/devices/'+action,{method:'POST',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+credential},body:JSON.stringify({fcmToken:token,...(action==='register'?{platform:'WEB',deviceId}:{})}),signal:AbortSignal.timeout(8000)});const result=await r.json().catch(()=>null);if(!r.ok||result?.success!==true)throw Error('Notification device change could not be confirmed.');return result.data;}
async function registration(){return(await navigator.serviceWorker?.getRegistrations()||[]).find(r=>r.active?.scriptURL===location.origin+'/asp-push-sw.js');}
function command(worker:ServiceWorker,data:object){return new Promise<void>((resolve,reject)=>{const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error('Push consent storage could not be confirmed.'));},8000);channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();if(event.data?.ok===true)resolve();else reject(Error('Push consent change rejected.'));};worker.postMessage(data,[channel.port2]);});}
async function clearWorker(reg:ServiceWorkerRegistration|undefined,ownerId:string,bindingId:string){if(reg?.active&&ownerId&&bindingId)await command(reg.active,{type:'ASP_PUSH_CLEAR',ownerId,bindingId});}
export async function stopWebPush(path=location.pathname){
 version++;return serial(async()=>{let failure=false;let previous=binding;binding=null;const optedIn=localStorage.getItem(optIn)==='true',reg=await registration();const oldOwner=previous?.ownerId||localStorage.getItem(ownerKey)||'',oldBinding=previous?.bindingId||localStorage.getItem(bindingKey)||'';
 try{await clearWorker(reg,oldOwner,oldBinding);}catch{failure=true;try{const sub=await reg?.pushManager.getSubscription();await sub?.unsubscribe();await reg?.unregister();}catch{/* Report incomplete cleanup; never claim it succeeded. */}}
 let messaging:Awaited<ReturnType<typeof sdk>>|null=null;
 try{if(!previous&&optedIn&&enabled()){const selected=sessionCandidate(path);if(!selected||!reg)throw Error('Cannot confirm previous push owner.');messaging=await sdk();const {getToken}=await import('firebase/messaging');previous={token:await getToken(messaging,{vapidKey:vapid(),serviceWorkerRegistration:reg}),credential:selected.token,snapshot:selected.snapshot,path,ownerId:oldOwner,bindingId:oldBinding,role:selected.portal==='astrologer'?'ASTROLOGER':'CUSTOMER'};}if(previous)await device('unregister',previous.token,previous.credential);}catch{failure=true;}
 const selectedOwner=localStorage.getItem(ownerKey),ownsInstallation=!selectedOwner||!oldOwner||selectedOwner===oldOwner;
 if(ownsInstallation){try{if(previous||optedIn){const {deleteToken}=await import('firebase/messaging');await deleteToken(messaging||await sdk());}}catch{failure=true;}for(const key of [optIn,ownerKey,bindingKey,backgroundKey])localStorage.removeItem(key);}
 if(failure)throw Error('Push logout cleanup could not be confirmed. Revoke browser notification permission on shared devices.');
 });
}
export async function enableWebPush(role:SubscriptionRole,askPermission:boolean,background?:boolean){
 if(!enabled())throw Error('Browser push is not enabled for this release.');
 if(!window.isSecureContext||!('serviceWorker'in navigator)||!('Notification'in window))throw Error('Browser push requires a supported secure context.');
 if(!/^[A-Za-z0-9_-]{87}$/.test(vapid()))throw Error('Public VAPID configuration is unavailable.');
 const path=subscriptionPath(role),owner=sessionCandidate(path);if(!owner||owner.portal.toUpperCase()!==role)throw Error('Verify the selected account first.');
 const generation=version;
 // The permission prompt must remain in the explicit button gesture, before network awaits.
 if(Notification.permission==='default'&&askPermission)await Notification.requestPermission();
 if(Notification.permission!=='granted')throw Error('Browser notification permission is not granted.');
 const identity=await verifyNavigationSession(path,new AbortController().signal);if(!identity||identity.portal.toUpperCase()!==role||sessionCandidate(path)?.snapshot!==owner.snapshot)throw Error('Account changed.');
 return serial(async()=>{
 if(generation!==version||sessionCandidate(path)?.snapshot!==owner.snapshot)throw Error('Account changed.');
 const messaging=await sdk(),{getToken,deleteToken}=await import('firebase/messaging');const reg=await navigator.serviceWorker.register('/asp-push-sw.js',{scope:'/asp-push/'});
 if(!reg.active)await new Promise<void>((resolve,reject)=>{const worker=reg.installing||reg.waiting;if(!worker){reject(Error('Push worker unavailable.'));return;}const timeout=setTimeout(()=>reject(Error('Push worker activation timed out.')),8000);worker.addEventListener('statechange',()=>{if(worker.state==='activated'){clearTimeout(timeout);resolve();}});});
 const token=await getToken(messaging,{vapidKey:vapid(),serviceWorkerRegistration:reg});if(!token)throw Error('No browser push token.');let installed:ReturnType<typeof workerBindingReceipt>|null=null;
 try{
 if(generation!==version||sessionCandidate(path)?.snapshot!==owner.snapshot)throw Error('Account changed.');
 let id=localStorage.getItem('asp_web_push_installation');if(!id){id=crypto.randomUUID();localStorage.setItem('asp_web_push_installation',id);}
 const receipt=await device('register',token,owner.token,id),choice=background??localStorage.getItem(backgroundKey)==='true';installed=workerBindingReceipt(receipt,identity.id,role,choice);
 if(generation!==version||sessionCandidate(path)?.snapshot!==owner.snapshot)throw Error('Account changed.');
 if(!reg.active)throw Error('Push worker is not active.');await command(reg.active,{type:'ASP_PUSH_BIND',binding:installed});
 if(generation!==version||sessionCandidate(path)?.snapshot!==owner.snapshot)throw Error('Account changed.');
 binding={token,credential:owner.token,snapshot:owner.snapshot,path,ownerId:identity.id,bindingId:installed.bindingId,role};
 localStorage.setItem(optIn,'true');localStorage.setItem(ownerKey,identity.id);localStorage.setItem(bindingKey,installed.bindingId);localStorage.setItem(backgroundKey,String(choice));
 }catch(error){try{if(installed)await clearWorker(reg,installed.ownerId,installed.bindingId);}finally{try{await device('unregister',token,owner.token);}finally{await deleteToken(messaging);}}throw error;}
 });
}
export function listenWebPush(role:SubscriptionRole){
 let disposed=false;
 const listener=async(event:MessageEvent)=>{if(!enabled()||disposed||event.origin!==location.origin||event.data?.type!=='ASP_PUSH_VERIFY'||!/^[A-Za-z0-9_-]{1,120}$/.test(event.data.notificationId||''))return;const reg=await registration();if(event.source!==reg?.active)return;const path=subscriptionPath(role),owner=sessionCandidate(path);if(!owner||!binding||binding.snapshot!==owner.snapshot||Notification.permission!=='granted')return;try{const inbox=await inboxRequest(role,new AbortController().signal);if(disposed||sessionCandidate(path)?.snapshot!==owner.snapshot||!inbox?.items.some(x=>x.id===event.data.notificationId))return;reg?.active?.postMessage({type:'ASP_PUSH_VERIFIED',nonce:event.data.nonce});window.dispatchEvent(new Event('asp-inbox-updated'));}catch{}};
 const changed=()=>{if(binding&&sessionCandidate(binding.path)?.snapshot!==binding.snapshot)void stopWebPush().catch(()=>{});};
 const focus=()=>{if(enabled()&&typeof Notification!=='undefined'&&localStorage.getItem(optIn)==='true'&&Notification.permission==='granted')void enableWebPush(role,false).catch(()=>{});};
 navigator.serviceWorker?.addEventListener('message',listener);window.addEventListener('asp-auth-changed',changed);window.addEventListener('storage',changed);window.addEventListener('focus',focus);focus();
 return()=>{disposed=true;navigator.serviceWorker?.removeEventListener('message',listener);window.removeEventListener('asp-auth-changed',changed);window.removeEventListener('storage',changed);window.removeEventListener('focus',focus);};
}
