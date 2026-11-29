import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Peppol UI matches server approval requirements and does not report failed validation as success',()=>{
 const view=read('views/admin/e-invoicing.ejs'),server=read('src/server.js');
 assert.ok(view.includes("canSend?'':'disabled'"));
 assert.ok(view.includes("canValidate?'':'disabled'"));
 assert.ok(view.includes("if(result&&!error)"));
 assert.ok(server.includes("status:422,error:"));
 assert.ok(server.includes("peppol_adapter_updated"));
 assert.ok(server.includes("PEPPOL_PRODUCTION_SEND_APPROVED==='1'"));
 assert.ok(!view.includes("val('iban')"));
 assert.ok(!view.includes("val('confirmation')"));
});
test('Manager staff retains existing security rules and audit history is explicitly bounded',()=>{
 const staff=read('views/admin/staff.ejs'),audit=read('views/admin/audit.ejs'),server=read('src/server.js');
 assert.ok(staff.includes('data-password-match="newPassword"'));
 assert.ok(staff.includes('data-password-match="password"'));
 assert.ok(staff.includes('minlength="15"'));
 assert.ok(staff.includes('name="currentPassword"'));
 assert.ok(audit.includes('Latest 150 records at most'));
 assert.ok(audit.includes('data-record-row'));
 assert.ok(server.includes('listAuditLogs(150)'));
 assert.ok(!audit.includes('meta_json'));
});
test('localized record filters retain counts and no-results handling',()=>{
 const partial=read('views/partials/manager-record-filter.ejs'),js=read('public/js/manager-content-easy.js');
 for(const locale of ['en','nl','fr','ckb','kmr','ar'])assert.ok(partial.includes(locale+':['));
 assert.ok(js.includes('row.hidden=!match'));
 assert.ok(js.includes("tools.dataset.empty"));
 assert.ok(js.includes("event.submitter?.value==='send'"));
 assert.ok(js.includes("if(locked){event.preventDefault();return;}"));
 assert.ok(!js.includes('localStorage'));
});
