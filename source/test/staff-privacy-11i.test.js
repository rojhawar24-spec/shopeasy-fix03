import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const view=n=>read('views/admin/'+n+'.ejs');
const locales=['en','nl','fr','ckb','kmr','ar'];
const defs=[['staff','staffUiCopyMap','staffUiCopy'],['audit','auditScopeCopyMap','auditScopeCopy'],['gdpr','privacyNavCopyMap','privacyNavCopy']];
for(const locale of locales){
 test('Staff, audit and privacy guidance resolves in '+locale,()=>{
  for(const [name,map,expression] of defs){
   const source=view(name),anchor='const '+map+'=',start=source.indexOf(anchor),end=source.indexOf('%>',start);
   assert.ok(start>=0&&end>start,map);
   const html=ejs.render('<% '+source.slice(start,end)+' %><%- JSON.stringify('+expression+') %>',{locale});
   const copy=JSON.parse(html);
   const values=Array.isArray(copy)?copy:[copy];
   assert.ok(values.every(value=>typeof value==='string'&&value.trim()));
   if(locale!=='en')assert.notDeepEqual(copy,JSON.parse(ejs.render('<% '+source.slice(start,end)+' %><%- JSON.stringify('+expression+') %>',{locale:'en'})));
  }
 });
}
test('Staff UI keeps role separation, explicit removal and account secrets out of markup',()=>{
 const staff=view('staff'),server=read('src/server.js');
 assert.doesNotMatch(staff,/\blicensing\b|password_hash|\/admin\/license/);
 assert.match(staff,/staffUiCopy\[6\]/);
 assert.match(staff,/staffUiCopy\[8\]/);
 for(const name of ['newEmail','email'])assert.match(staff,new RegExp('name="'+name+'" dir="ltr"'));
 assert.match(staff,/name="fullName" dir="auto"/);
 assert.match(staff,/name="newPassword" required minlength="15"/);
 assert.match(staff,/name="currentPassword" required/);
 for(const action of ['create-admin','delete-admin','update-email','change-password'])assert.ok(server.includes("app.post('/admin/staff/"+action+"',managerAccountLimiter,requireManager"));
 assert.doesNotMatch(view('limited-dashboard'),/\/admin\/(?:staff|audit|gdpr)/);
});
test('Privacy keeps explicit confirmation, distinct modes and conditional retention fields',()=>{
 const gdpr=view('gdpr'),server=read('src/server.js');
 assert.equal((gdpr.match(/name="customerId" dir="ltr"/g)||[]).length,2);
 assert.equal((gdpr.match(/name="email" dir="ltr"/g)||[]).length,2);
 assert.match(gdpr,/name="confirmation" required pattern="DELETE" dir="ltr"/);
 assert.match(gdpr,/name="retentionPolicyReference" dir="auto"/);
 assert.match(gdpr,/name="retentionAcknowledged"/);
 assert.match(gdpr,/value="minimize-retain-financial"/);
 assert.match(server,/app.post\('\/admin\/gdpr\/delete',requireManager,verifyCsrf/);
 assert.match(server,/app.post\('\/admin\/gdpr\/export',requireManager,verifyCsrf/);
 assert.match(server,/if\(confirmation!=='DELETE'\)/);
 assert.match(view('audit'),/auditScopeCopy/);
 assert.match(read('views/partials/manager-record-filter.ejs'),/data-record-query dir="auto"/);
});
test('Staff and privacy styles are scoped, responsive and respect reduced motion',()=>{
 const css=read('public/css/manager-content-easy.css').split('/* 11I:')[1];
 assert.ok(css);
 for(const token of ['#manager-account','#manager-create-admin','#manager-admin-accounts','#privacy-export','#privacy-action','#gdpr-audit-log','min-block-size:44px',':focus-visible','prefers-reduced-motion:reduce','overflow-wrap:anywhere'])assert.ok(css.includes(token),token);
 assert.doesNotMatch(read('views/partials/admin-nav.ejs'),/\/admin\/license/);
});
