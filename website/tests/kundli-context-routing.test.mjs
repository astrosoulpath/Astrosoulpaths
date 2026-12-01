import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),loadPackage=createRequire(import.meta.url),ts=loadPackage(root+'/node_modules/typescript');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(root+'/src/'+file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,process:{env:{}},require:n=>deps[n]||{},URL});return exports;}
const auth=load('features/auth/public-auth.ts');
class Response {
 static next(){return {kind:'next'};}
 static redirect(url){return {kind:'redirect',url:String(url),cookies:{delete(){},set(){}}};}
}
const {proxy}=load('proxy.ts',{'next/server':{NextResponse:Response},'./features/admin/auth/admin-contract':{checkAdminToken:async()=>false}});
function request(user,route='/astrologer/kundli/saved'){return {url:'http://localhost:3000'+route,nextUrl:{pathname:route},headers:{get:()=> 'localhost:3000'},cookies:{get:()=>user?{value:encodeURIComponent(JSON.stringify(user))}:undefined}};}
test('dual-role Customer history navigation requests professional context instead of registration',async()=>{const r=await proxy(request({portal:'customer',role:'CUSTOMER',isAstrologer:true}));assert.equal(new URL(r.url).pathname,'/astrologer/login');assert.equal(new URL(r.url).searchParams.get('returnTo'),'/astrologer/kundli/saved');});
test('ordinary Customer and anonymous history navigation do not register new identities',async()=>{for(const user of [{portal:'customer',role:'CUSTOMER'},null]){const r=await proxy(request(user));assert.equal(new URL(r.url).pathname,'/astrologer/login');assert.equal(new URL(r.url).searchParams.get('returnTo'),'/astrologer/kundli/saved');}});
test('approved professional routing stays available and pending approval stays restricted',async()=>{assert.equal((await proxy(request({portal:'astrologer',role:'ASTROLOGER',isAstrologer:true,astrologerStatus:'APPROVED'}))).kind,'next');const r=await proxy(request({portal:'astrologer',role:'ASTROLOGER_APPLICANT',isAstrologer:true,astrologerStatus:'PENDING'}));assert.equal(new URL(r.url).pathname,'/astrologer/pending');});
test('only approved professional sign-in may return to professional history',()=>{const approved={nextStep:'OPEN_ASTROLOGER_DASHBOARD',role:'ASTROLOGER'};assert.equal(auth.destinationFor(approved,'astrologer','/astrologer/kundli/saved'),'/astrologer/kundli/saved');assert.equal(auth.destinationFor({nextStep:'WAIT_FOR_ADMIN_APPROVAL',role:'ASTROLOGER_APPLICANT'},'astrologer','/astrologer/kundli/saved'),'/astrologer/pending');assert.equal(auth.destinationFor({role:'CUSTOMER'},'customer','/astrologer/kundli/saved'),'/dashboard');});
test('professional history return target rejects external, Admin, traversal and encoded redirects',()=>{for(const value of ['https://example.invalid','//example.invalid','/admin','/astrologer/kundli/saved/../admin','/astrologer/kundli/saved?next=/admin','/%2fastrologer/kundli/saved'])assert.equal(auth.safeProfessionalHistoryRedirect(value),'/astrologer/dashboard');assert.equal(auth.safeProfessionalHistoryRedirect('/astrologer/kundli/saved/owned-id'),'/astrologer/kundli/saved/owned-id');});
test('personal frontend does not equate an Astrologer association with Customer ineligibility',()=>{const s=fs.readFileSync(root+'/src/features/kundli/customer-generation-api.ts','utf8');assert.equal(s.includes('PROFESSIONAL_REQUIRED'),false);assert.ok(s.includes('HISTORY_REVIEW_REQUIRED'));assert.ok(s.includes('CUSTOMER_CONTEXT_REQUIRED'));});
