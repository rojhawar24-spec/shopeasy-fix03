import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ejs from 'ejs';
import {privacyActionCopy} from '../src/privacy-action-copy.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('privacy page renders all six locales with explicit action, protected confirmation and audit filter',()=>{
 const source=read('views/admin/gdpr.ejs');
 for(const locale of ['en','nl','fr','ckb','kmr','ar']){
  const html=ejs.render(source,{locale,privacyCopy:privacyActionCopy(locale),user:{role:'manager'},csrf:'synthetic',logs:[],error:null,customerId:'',email:'',include:()=>'',formatDateTimeDisplay:v=>v,storeTimeZone:'Europe/Brussels'});
  assert.match(html,/name="privacyMode" required/);
  assert.match(html,/<option value="" selected disabled>/);
  assert.match(html,/name="confirmation" required pattern="DELETE"/);
  assert.match(html,/data-privacy-action/);
  assert.match(html,/data-record-list/);
  assert.doesNotMatch(html,/success-alert/);
 }
});

test('privacy routes reject ambiguous or repeated identity, missing mode and incorrect confirmation before mutation',async()=>{
 const server=read('src/server.js'),start=server.indexOf('function privacyIdentityFromBody('),end=server.indexOf("app.get('/admin/license',",start);
 assert.ok(start>=0&&end>start);
 const handlers={},guard=()=>{},csrf=()=>{},calls=[];
 vm.runInNewContext(server.slice(start,end),{
   app:{get:(path,...f)=>{handlers['GET '+path]=f.at(-1)},post:(path,...f)=>{assert.equal(f[0],guard);assert.equal(f[1],csrf);handlers['POST '+path]=f.at(-1)}},
   requireManager:guard,verifyCsrf:csrf,privacyActionCopy,listGdprAuditLogs:async()=>[],
   render:(res,view,data)=>res.render(view,data),
   deleteGdprCustomerData:async(...args)=>{calls.push(args);return {mode:args[1].mode}},
   exportGdprCustomerData:async()=>{throw Error('Export must not run for invalid identity')},
 });
 const response=()=>({locals:{locale:'en'},headers:{},code:200,set(k,v){this.headers[k]=v;return this;},status(v){this.code=v;return this;},render(_view,data){this.data=data;return this;},redirect(code,location){this.code=code;this.location=location;return this;}});
 const remove=handlers['POST /admin/gdpr/delete'],exportData=handlers['POST /admin/gdpr/export'];
 for(const body of [{customerId:'1',email:'x@example.invalid',privacyMode:'delete',confirmation:'DELETE'},{customerId:['1'],privacyMode:'delete',confirmation:'DELETE'},{customerId:'1',confirmation:'DELETE'},{customerId:'1',privacyMode:['delete'],confirmation:'DELETE'},{customerId:'1',privacyMode:'delete',confirmation:['DELETE']}]) {
  const res=response();await remove({body,user:{id:99}},res);
  assert.equal(res.code,400);assert.match(res.headers['Cache-Control'],/no-store/);
 }
 assert.equal(calls.length,0);
 const invalidExport=response();await exportData({body:{email:['x@example.invalid']}},invalidExport);assert.equal(invalidExport.code,400);
 const get=response();await handlers['GET /admin/gdpr']({query:{deleted:'1',minimized:'1'}},get);assert.equal(get.data.deleted,undefined);assert.equal(get.data.minimized,undefined);
 const valid=response();await remove({body:{customerId:'1',privacyMode:'delete',confirmation:'DELETE'},user:{id:99}},valid);
 assert.equal(calls.length,1);assert.equal(valid.location,'/admin/gdpr#gdpr-audit-log');assert.equal(valid.code,303);
});

test('privacy interaction requires exactly one identity and conditional retention fields',()=>{
 const el=value=>({value,required:false,handlers:{},message:'',addEventListener(key,fn){this.handlers[key]=fn},setCustomValidity(message){this.message=message}});
 const id=el(''),email=el(''),mode=el(''),policy=el(''),ack=el('');
 const form={elements:{namedItem:key=>({customerId:id,email,privacyMode:mode,retentionPolicyReference:policy,retentionAcknowledged:ack})[key]},hasAttribute:key=>key==='data-privacy-action'};
 const document={documentElement:{lang:'en'},querySelector:()=>null,querySelectorAll:s=>s==='[data-privacy-identity]'?[form]:[]};
 vm.runInNewContext(read('public/js/manager-content-easy.js'),{document,window:{}});
 assert.notEqual(id.message,'');
 id.value='4';id.handlers.input();assert.equal(id.message,'');
 email.value='customer@example.invalid';email.handlers.input();assert.notEqual(id.message,'');
 id.value='';id.handlers.input();assert.equal(id.message,'');
 mode.value='minimize-retain-financial';mode.handlers.change();assert.equal(policy.required,true);assert.equal(ack.required,true);
 mode.value='delete';mode.handlers.change();assert.equal(policy.required,false);assert.equal(ack.required,false);
});
