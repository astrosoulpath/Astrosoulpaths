/* Only opaque consent/binding metadata persists. No bearer tokens, message text or private keys. */
function createAspPushWorker(env) {
  const pending = new Map(); let queue = Promise.resolve();
  const serial = work => {const next=queue.then(work,work);queue=next.catch(()=>{});return next;};
  const valid = value => typeof value==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
  const path = source => {try{const u=new URL(source.url);return u.origin===env.origin?u.pathname:null;}catch{return null;}};
  const href = role => role==='ASTROLOGER'?'/astrologer/notifications':'/notifications';
  const current = binding => binding && binding.expiresAt>env.now() && env.permission()==='granted';
  async function show(id,binding){
    let accepted=false;
    await env.update(state=>{if(current(state.binding)&&state.binding.ownerId===binding.ownerId&&state.binding.bindingId===binding.bindingId&&state.binding.epoch===binding.epoch&&!state.seen.includes(id)){state.seen=[...state.seen.slice(-127),id];accepted=true;}return state;});
    if(accepted)await env.show('Astro Soul Path',{body:'An account update is available. Sign in to view it.',tag:'asp-update-'+id,data:{href:href(binding.role)}});
  }
  return {
    push:message=>serial(async()=>{
      if(message?.notification)return;const d=message?.data;if(!valid(d?.notificationId)||!valid(d?.ownerId)||!valid(d?.bindingId))return;
      const state=await env.read(),b=state.binding;if(!current(b)||b.ownerId!==d.ownerId||b.bindingId!==d.bindingId||state.seen.includes(d.notificationId))return;
      if(b.background){await show(d.notificationId,b);return;}
      for(const [key,value] of pending)if(value.expires<env.now())pending.delete(key);
      for(const client of await env.clients())if(path(client)===href(b.role)&&pending.size<100){const nonce=env.uuid();pending.set(nonce,{clientId:client.id,id:d.notificationId,binding:b,expires:env.now()+15000});client.postMessage({type:'ASP_PUSH_VERIFY',nonce,notificationId:d.notificationId});}
    }),
    message:(data,source)=>serial(async()=>{
      const sourcePath=path(source);if(!sourcePath)return false;
      if(data?.type==='ASP_PUSH_BIND'){
        const b=data.binding;
        if(!b||!valid(b.ownerId)||!valid(b.bindingId)||!['CUSTOMER','ASTROLOGER'].includes(b.role)||sourcePath!==href(b.role)||typeof b.background!=='boolean'||!Number.isFinite(b.expiresAt)||b.expiresAt<=env.now()||b.expiresAt>env.now()+86400000||env.permission()!=='granted')return false;
        const stored={ownerId:b.ownerId,bindingId:b.bindingId,role:b.role,background:b.background,expiresAt:b.expiresAt,epoch:env.uuid()};
        await env.update(state=>({binding:stored,seen:state.binding?.ownerId===stored.ownerId&&state.binding?.bindingId===stored.bindingId?state.seen:[]}));pending.clear();await env.close();return true;
      }
      if(data?.type==='ASP_PUSH_CLEAR'){
        let cleared=false;await env.update(state=>{if(state.binding&&state.binding.ownerId===data.ownerId&&state.binding.bindingId===data.bindingId){cleared=true;return{binding:null,seen:[]};}return state;});
        if(cleared){pending.clear();await env.close();}return true;
      }
      if(data?.type!=='ASP_PUSH_VERIFIED')return false;const proof=pending.get(data.nonce);pending.delete(data.nonce);
      if(!proof||proof.expires<env.now()||source.id!==proof.clientId||sourcePath!==href(proof.binding.role))return false;
      await show(proof.id,proof.binding);return true;
    }),
    click:notification=>serial(async()=>{const p=notification?.data?.href;if(!['/notifications','/astrologer/notifications'].includes(p))return;await env.open(env.origin+p);}),
  };
}
function attachAspPushWorker(scope) {
  function database(){return new Promise((resolve,reject)=>{const request=indexedDB.open('asp-web-push-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('state');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('PUSH_STORAGE_UNAVAILABLE'));});}
  async function update(transform){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),get=store.get('binding');get.onsuccess=()=>{try{store.put(transform(get.result||{binding:null,seen:[]}),'binding');}catch{tx.abort();}};tx.oncomplete=()=>{db.close();resolve();};tx.onerror=tx.onabort=()=>{db.close();reject(Error('PUSH_STORAGE_UPDATE_FAILED'));};});}
  async function read(){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('state','readonly'),get=tx.objectStore('state').get('binding');get.onsuccess=()=>resolve(get.result||{binding:null,seen:[]});get.onerror=()=>reject(Error('PUSH_STORAGE_READ_FAILED'));tx.oncomplete=()=>db.close();});}
  const worker=createAspPushWorker({origin:scope.location.origin,now:()=>Date.now(),permission:()=>scope.Notification?.permission,uuid:()=>crypto.randomUUID(),update,read,clients:()=>scope.clients.matchAll({type:'window',includeUncontrolled:true}),show:(t,o)=>scope.registration.showNotification(t,o),close:async()=>{for(const n of await scope.registration.getNotifications())n.close();},open:u=>scope.clients.openWindow(u)});
  scope.addEventListener('push',event=>{event.waitUntil((async()=>{try{await worker.push(event.data.json());}catch{/* Storage/transport failure never permits fallback display. */}})());});
  scope.addEventListener('message',event=>{event.waitUntil((async()=>{let ok=false;try{ok=await worker.message(event.data,event.source);}catch{}event.ports?.[0]?.postMessage({ok});})());});
  scope.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(worker.click(event.notification).catch(()=>{}));});
}
if(typeof module!=='undefined'&&module.exports)module.exports={createAspPushWorker};else attachAspPushWorker(self);
