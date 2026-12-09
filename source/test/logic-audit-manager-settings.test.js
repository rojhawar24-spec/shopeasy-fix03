import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readPolicyForm } from '../src/settings-inputs.js';
import { SUPPORTED_UI_LOCALES } from '../src/store-config.js';
const fields={privacy:'privacy_policy',terms:'terms_policy',shipping:'shipping_policy',returns:'returns_policy'};
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('the 24 policy inputs have unique names and keys, including Badini and Arabic',()=>{
 const body={};for(const field of Object.keys(fields))for(const locale of SUPPORTED_UI_LOCALES)body[field+'Policy'+(locale==='en'?'':locale[0].toUpperCase()+locale.slice(1))]=field+' '+locale;
 const result=readPolicyForm(body,fields);
 assert.equal(result.valid,true);assert.equal(result.entries.length,24);assert.equal(new Set(result.entries.map(([k])=>k)).size,24);
 assert.equal(result.policies.privacy.kmr,'privacy kmr');assert.equal(result.policies.privacy.ar,'privacy ar');
 assert.match(read('views/admin/settings.ejs'),/def.base\+locale.code\[0\].toUpperCase\(\)\+locale.code.slice\(1\)/);
});
test('partial policy saves never overwrite absent translations, while explicit blank clears only that field',()=>{
 const saved=new Map([['privacy_policy','English policy'],['privacy_policy_ar','Arabic policy'],['privacy_policy_kmr','Badini policy']]);
 const result=readPolicyForm({privacyPolicyKmr:'',termsPolicyNl:'Dutch terms'},fields);
 assert.equal(result.valid,true);for(const [key,value] of result.entries)saved.set(key,value);
 assert.equal(saved.get('privacy_policy'),'English policy');assert.equal(saved.get('privacy_policy_ar'),'Arabic policy');assert.equal(saved.get('privacy_policy_kmr'),'');assert.equal(saved.get('terms_policy_nl'),'Dutch terms');
 assert.match(read('src/server.js'),/for\(const \[key,value\] of policyForm.entries\)entries\[key\]=value/);
});
test('malformed and oversized policy text fails validation without coercing arrays or truncating legal text',()=>{
 for(const bad of [['Arabic','Badini'],{text:'policy'},null,'x'.repeat(12001)]){
  const result=readPolicyForm({privacyPolicyAr:bad},fields);
  assert.equal(result.valid,false);assert.equal(result.entries.length,0);
 }
 assert.equal(readPolicyForm({returnsPolicyKmr:'x'.repeat(8001)},fields).valid,false);
 assert.equal(readPolicyForm({privacyPolicy:'Line one\nLine two'},fields).policies.privacy.en,'Line one\nLine two');
});
test('settings persistence checks both malformed legal and policy fields before writing',()=>{
 const server=read('src/server.js'),start=server.indexOf("app.post('/admin/settings'");
 const route=server.slice(start);
 assert.match(route,/policyVersionsValid=policyForm.valid/);
 assert.match(route,/policyVersionsValid&&legalFieldTypesValid/);
 assert.ok(route.indexOf('if(!inputIsValid)')<route.indexOf('await saveStoreSettingsWithCurrency(settingsEntries'));
 assert.match(route,/if\(!Object.hasOwn\(body,field\)\)delete entries\[key\]/);
});
test('appearance route rejects repeated scalar fields rather than silently accepting first or joined values',async()=>{
 const source=read('src/server.js'),start=source.indexOf("app.post('/admin/appearance'"),end=source.indexOf("app.get('/admin/branding'",start);
 let handler,writes=0;
 const globals={app:{post(_path,...handlers){handler=handlers.at(-1);}},requireManager(){},upload:{single(){return ()=>{};}},verifyCsrf(){},APPEARANCE_SWITCHES:{newsletter:true},validPrimary:()=>true,safeHex:x=>x.toUpperCase(),allowedFonts:['Inter'],formatMoneyInput:()=>'',setSettings:async()=>writes++,render:(_res,_page,data)=>data};
 vm.runInNewContext(source.slice(start,end).split('\n});')[0]+'\n});',globals);
 const req={body:{brandPrimary:['#244C40'],brandAccent:'#D8B68A',font:'Inter',freeShippingMinimum:'0'}};
 let status;const res={locals:{currency:'EUR',appearance:{brandPrimary:'#244C40',brandAccent:'#D8B68A',font:'Inter',freeShippingMinimum:0}},status(n){status=n;return this;}};
 await handler(req,res);assert.equal(status,400);assert.equal(writes,0);
});
