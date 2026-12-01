import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const loadPackage=createRequire(import.meta.url),ts=loadPackage(root+'/node_modules/typescript');
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(root+'/src/'+file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,process:{env:{}},require:n=>deps[n]||{},URL,Map,WeakSet});return exports;}
const sections=load('features/kundli/report-sections.ts'),service=load('services/kundliService.ts',{'@/features/kundli/report-sections':sections});
const period={lord:'Sun',start:'2020-01-01T00:00:00Z',end:'2030-01-01T00:00:00Z',antardasha:[{lord:'Moon',start:'2025-01-01T00:00:00Z',end:'2027-01-01T00:00:00Z'}]};
test('current Dasha selection locates supplied intervals without changing them',()=>{const before=JSON.stringify(period);const r=service.normalizeKundliData({id:'synthetic',report:{dasha:{timeline:[period]}}},Date.parse('2026-01-01T00:00:00Z'));assert.equal(r.currentDashas.maha.planet,'Sun');assert.equal(r.currentDashas.antar.planet,'Moon');assert.equal(JSON.stringify(period),before);});
test('explicit backend current periods take precedence exactly as Flutter',()=>{const r=service.normalizeKundliData({id:'synthetic',report:{dasha:{timeline:[period],current:{mahaDasha:{lord:'Venus'},antarDasha:{lord:'Mercury'}}}}},Date.parse('2026-01-01T00:00:00Z'));assert.equal(r.currentDashas.maha.planet,'Venus');assert.equal(r.currentDashas.antar.planet,'Mercury');});
test('period end is exclusive and missing dates never invent a current period',()=>{const r=service.normalizeKundliData({id:'synthetic',report:{dasha:{timeline:[period,{lord:'Mars'}]}}},Date.parse(period.end));assert.equal(r.currentDashas.maha,undefined);assert.equal(r.currentDashas.antar,undefined);});
test('all eight Flutter prediction categories have truthful missing-data states',()=>{const s=fs.readFileSync(root+'/src/features/kundli/KundliResult.tsx','utf8');for(const title of ['Character','Career','Finance','Health','Marriage','Suggested Remedies','Transit Overview','Gemstone Suggestions'])assert.ok(s.includes(title));assert.ok(s.includes('Detailed guidance for this section is not available yet.'));});
test('prediction titles and stored detailed content are preserved',()=>{const text='Stored synthetic interpretation used only for a rendering test. '.repeat(50);const r=sections.projectReportSections({analysis:{career:text}}).find(x=>x.key==='analysis-career');assert.equal(r.title,'Career');assert.equal(r.value,text);assert.equal(r.truncated,false);});

test('both PDF languages read the existing report without regenerating or translating it',()=>{const s=fs.readFileSync(root+'/src/features/kundli/CustomerKundliGeneration.tsx','utf8');assert.ok(s.includes('Download English PDF'));assert.ok(s.includes('Download Hindi PDF'));assert.ok(s.includes('downloadCustomerKundli(generated.owner, pdfLanguage, controller.signal, generated.reportId)'));assert.ok(s.includes('Saved interpretations remain in their recorded language.'));});
