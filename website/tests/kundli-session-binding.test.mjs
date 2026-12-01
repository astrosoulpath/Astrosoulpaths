import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),require=createRequire(root+'/package.json'),ts=require('typescript');
const source=fs.readFileSync(root+'/src/features/kundli/customer-generation-api.ts','utf8');
function harness({verified={id:'owned-user',portal:'customer',role:'CUSTOMER'},failure,existingUser='owned-user',status='EXISTING_REPORT',http=200}={}){
 const calls=[],verifiedCalls=[];const token='synthetic-context',owner=JSON.stringify([token,'owned-user']);
 const exports={};const deps={
  '@/features/auth/customer-session':{verifyCustomerSession:async()=>{verifiedCalls.push(true);if(failure)throw Error(failure);return verified;}},
  '@/features/auth/public-auth':{verifyNavigationSession:()=>{throw Error('WEAKER_VERIFIER_MUST_NOT_AUTHORIZE_PRIVATE_KUNDLI');}},
  '@/features/support/customer-support-api':{supportBase:()=> 'http://127.0.0.1:4000',supportSession:()=>owner},
  '@/services/kundliService':{normalizeKundliData:v=>v},
  './birth-details':{birthErrors:()=>({})},'./iana-birth-time':{resolveIanaBirthTime:()=>({offsetHours:5.5})}
 };
 const payload={success:true,data:{status,existing:{userId:existingUser,kundli:{id:'owned-chart'},profile:{},report:{language:'en',planetaryPositions:[{name:'Sun'}]}}}};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>deps[n]||{},process:{env:{NEXT_PUBLIC_LOCAL_KUNDLI_ENABLED:'true'}},window:{location:{hostname:'localhost'}},localStorage:{getItem:k=>k==='asp_customer_access_token'?token:null},AbortSignal,URL,Date,Error,Number,Math,fetch:async(url,options)=>{calls.push({url,method:options.method});return{ok:http===200,status:http,json:async()=>payload,headers:{get:()=> 'application/pdf'},blob:async()=>new Blob(['%PDF-1.4'])};}});
 return{api:exports,calls,verifiedCalls,owner,signal:new AbortController().signal};
}
test('Firebase/Customer mismatch prevents private report request',async()=>{const h=harness({failure:'Firebase and Customer identities do not match'});await assert.rejects(h.api.loadExistingCustomerKundli(h.signal),/identities do not match/);assert.equal(h.calls.length,0);});
test('absent Customer proof prevents private report request',async()=>{const h=harness({verified:null});await assert.rejects(h.api.loadExistingCustomerKundli(h.signal),/verified Customer/);assert.equal(h.calls.length,0);});
test('professional context cannot load personal report',async()=>{const h=harness({verified:{id:'owned-user',portal:'astrologer',role:'ASTROLOGER'}});await assert.rejects(h.api.loadExistingCustomerKundli(h.signal),/verified Customer/);assert.equal(h.calls.length,0);});
test('misrouted saved report cannot display another canonical owner',async()=>{const h=harness({existingUser:'foreign-user'});await assert.rejects(h.api.loadExistingCustomerKundli(h.signal),/does not belong/);assert.equal(h.calls.length,1);});
test('fully verified Customer retrieves own saved report without generation',async()=>{const h=harness();const r=await h.api.loadExistingCustomerKundli(h.signal);assert.equal(r.generated.result.id,'owned-chart');assert.equal(r.generated.owner,h.owner);assert.equal(h.calls.length,1);assert.equal(h.calls[0].method,'GET');assert.match(h.calls[0].url,/personal\/access$/);});
test('retired lifetime-HOLD response cannot authorize the new unlimited endpoint',async()=>{const h=harness({status:'HISTORY_REVIEW_REQUIRED'});await assert.rejects(h.api.loadExistingCustomerKundli(h.signal),/access could not be verified/);assert.ok(h.calls.every(c=>c.method==='GET'));});
test('failed identity verification blocks profile writes and new generation',async()=>{const h=harness({failure:'Firebase identity unavailable'});await assert.rejects(h.api.generateCustomerKundli({name:'Synthetic Customer',gender:'OTHER',dob:'1994-04-17',tob:'06:23',birthPlace:'Sitamarhi, Bihar, India',lat:'26.59357',lon:'85.4906',timezone:'',timezoneName:'Asia/Kolkata',language:'en'},true,h.signal),/identity unavailable/);assert.equal(h.calls.length,0);});
test('PDF requires the same full identity verification, not a stored token alone',async()=>{const h=harness({failure:'Firebase identity unavailable'});await assert.rejects(h.api.downloadCustomerKundli(h.owner,'en',h.signal),/identity unavailable/);assert.equal(h.calls.length,0);});
test('verified Customer may download the existing authorized PDF',async()=>{const h=harness();const blob=await h.api.downloadCustomerKundli(h.owner,'hi',h.signal);assert.equal(await blob.text(),'%PDF-1.4');assert.equal(h.verifiedCalls.length,1);assert.equal(h.calls.length,1);assert.match(h.calls[0].url,/my-kundli\/pdf\?lang=hi$/);});
test('backend denial is not retried under another role or weaker verifier',async()=>{const h=harness({http:403});await assert.rejects(h.api.loadExistingCustomerKundli(h.signal),/denied permission/);assert.equal(h.calls.length,1);});

test('pre-cutover status is eligible under the unlimited website contract',async()=>{const h=harness({status:'ELIGIBLE'});const r=await h.api.loadExistingCustomerKundli(h.signal);assert.equal(r.status,'ELIGIBLE');assert.equal(r.generated,null);assert.equal(h.calls.length,1);assert.match(h.calls[0].url,/personal\/access$/);});
test('selected personal PDF uses its owned report ID, never the latest profile',async()=>{const h=harness();await h.api.downloadCustomerKundli(h.owner,'hi',h.signal,'selected-owned-id');assert.equal(h.calls.length,1);assert.match(h.calls[0].url,/personal\/reports\/selected-owned-id\/pdf\?lang=hi$/);});
