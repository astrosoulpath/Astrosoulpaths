const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function load(file,imports={},globals={}) { const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>imports[n]??require(n),Intl,Date,AbortSignal,URL,process:{env:{NEXT_PUBLIC_LOCAL_KUNDLI_ENABLED:'true'}},...globals});return exports; }
const birth=load('src/features/kundli/birth-details.ts'),time=load('src/features/kundli/iana-birth-time.ts');
const valid=()=>({name:'Synthetic Customer',gender:'OTHER',dob:'1995-08-15',tob:'10:30',birthPlace:'Synthetic Patna',lat:'25.5941',lon:'85.1376',timezone:'',timezoneName:'Asia/Kolkata',language:'hi'});
function setup(handle,globals={}) {let owner=JSON.stringify(['synthetic-token','synthetic-user']),calls=[];const api=load('src/features/kundli/customer-generation-api.ts',{
 '@/features/support/customer-support-api':{supportBase:()=> 'http://127.0.0.1:14310',supportSession:()=>owner},
 '@/services/kundliService':{normalizeKundliData:value=>value},'./birth-details':birth,'./iana-birth-time':time,
 },{window:{location:{hostname:'localhost'}},localStorage:{getItem:key=>key==='asp_customer_access_token'?'synthetic-token':null},fetch:async(url,init)=>{calls.push({url,init});return handle(url,init,()=>owner='changed-session');},...globals});
 return {api,calls}; }
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const owner=JSON.stringify(['synthetic-token','synthetic-user']);
test('birth payload preserves zero coordinates and resolves historical offset without assuming India',()=>{
 const {api}=setup(()=>{});const form={...valid(),dob:'2024-01-15',timezoneName:'America/New_York',lat:'0',lon:'0'};const p=api.customerBirthPayload(form);assert.equal(p.timezone,-5);assert.equal(p.latitude,0);assert.equal(p.longitude,0);assert.equal(p.fullName,'Synthetic Customer');assert.equal(p.birthTimeKnown,true);
});
test('DST gaps, repeated times, invalid dates and missing consent make no network requests',async()=>{
 for(const form of [{...valid(),dob:'2024-03-10',tob:'02:30',timezoneName:'America/New_York'},{...valid(),dob:'2024-11-03',tob:'01:30',timezoneName:'America/New_York'},{...valid(),dob:'2024-02-30'}]) {const r=setup(()=>{throw Error('unexpected')});await assert.rejects(r.api.generateCustomerKundli(form,true,new AbortController().signal));assert.equal(r.calls.length,0);}
 const r=setup(()=>{});await assert.rejects(r.api.generateCustomerKundli(valid(),false,new AbortController().signal),/Confirm/);assert.equal(r.calls.length,0);
});
test('customer flow updates canonical UserProfile then calls free endpoint without professional subscription',async()=>{
 const r=setup((url,init)=>url.endsWith('/user/profile')?json({success:true,data:{id:'synthetic-profile'}}):json({success:true,data:{kundli:{id:'synthetic-kundli'},profile:{name:'Synthetic'},report:{planetaryPositions:[{name:'Sun'}]}}}));
 const result=await r.api.generateCustomerKundli(valid(),true,new AbortController().signal);assert.equal(r.calls.length,3);assert.equal(r.calls[1].init.method,'PATCH');assert.ok(r.calls[2].url.endsWith('/kundli/my-kundli?lang=hi'));assert.equal(result.language,'hi');assert.equal(r.calls[0].init.credentials,'omit');assert.equal(r.calls[0].init.cache,'no-store');
});
test('missing canonical profile uses supported creation, never a duplicate profile-model endpoint',async()=>{
 const r=setup((url,init)=>url.endsWith('/user/profile')?json({success:true,data:init.method==='GET'?null:{id:'created'}}):json({success:true,data:{kundli:{id:'k'},profile:{},report:{planetaryPositions:[{}]}}}));await r.api.generateCustomerKundli(valid(),true,new AbortController().signal);assert.equal(r.calls[1].init.method,'POST');assert.ok(r.calls.every(c=>!c.url.endsWith('/profile')||c.url.endsWith('/user/profile')));
});
test('expired session stops before profile writes and does not expose raw server response',async()=>{const r=setup(()=>new Response('PRIVATE',{status:401}));await assert.rejects(r.api.generateCustomerKundli(valid(),true,new AbortController().signal),/session/);assert.equal(r.calls.length,1);});
test('account switch during profile response stops subsequent writes',async()=>{const r=setup((_url,_init,change)=>({ok:true,status:200,json:async()=>{change();return {success:true,data:{id:'profile'}};}}));await assert.rejects(r.api.generateCustomerKundli(valid(),true,new AbortController().signal),/session changed/);assert.equal(r.calls.length,1);});
test('production hostname or absent local activation flag rejects before network',async()=>{
 for(const globals of [{window:{location:{hostname:'astrosoulpath.com'}}},{process:{env:{}}}]) {const r=setup(()=>{},globals);await assert.rejects(r.api.generateCustomerKundli(valid(),true,new AbortController().signal),/not activated/);assert.equal(r.calls.length,0);}
});
test('missing portal-specific Customer token cannot reuse a generic token',async()=>{const r=setup(()=>{}, {localStorage:{getItem:()=>null}});await assert.rejects(r.api.generateCustomerKundli(valid(),true,new AbortController().signal),/Customer account/);assert.equal(r.calls.length,0);});
test('PDF path carries language and rejects wrong MIME, HTML and account switches',async()=>{
 for(const response of [new Response('<html>',{headers:{'content-type':'text/html'}}),new Response('<html>',{headers:{'content-type':'application/pdf'}})]) {const r=setup(()=>response);await assert.rejects(r.api.downloadCustomerKundli(owner,'hi',new AbortController().signal));}
 const r=setup(()=>new Response('%PDF-1.4\nsynthetic test only',{headers:{'content-type':'application/pdf'}}));
 const blob=await r.api.downloadCustomerKundli(owner,'hi',new AbortController().signal);assert.ok(blob.size>0);assert.ok(r.calls[0].url.endsWith('/pdf?lang=hi'));
 const switched=setup((_url,_init,change)=>({ok:true,status:200,headers:new Headers({'content-type':'application/pdf'}),blob:async()=>{change();return new Blob(['%PDF-1.4']);}}));await assert.rejects(switched.api.downloadCustomerKundli(owner,'hi',new AbortController().signal),/session changed/);
});

test('historical review is actionable and does not expose private response details or retry generation',async()=>{
 const r=setup((url)=>url.endsWith('/user/profile')?json({success:true,data:{id:'synthetic-profile'}}):new Response(JSON.stringify({code:'CUSTOMER_KUNDLI_HISTORY_REVIEW_REQUIRED',message:'PRIVATE_EVIDENCE'}),{status:409,headers:{'content-type':'application/json'}}));
 await assert.rejects(r.api.generateCustomerKundli(valid(),true,new AbortController().signal),error=>/earlier Kundli history needs verification/.test(error.message)&&!error.message.includes('PRIVATE_EVIDENCE'));
 assert.equal(r.calls.length,3);
});
