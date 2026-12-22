import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('storefront preview is local, language-aware and preserves the existing save route',()=>{
  const view=read('views/admin/branding.ejs'),js=read('public/js/spotlight-manager.js');
  assert.match(view,/action="\/admin\/branding"/);
  assert.match(view,/data-branding-locale/);
  assert.match(view,/data-branding-preview-description/);
  assert.match(view,/data-branding-photo-empty/);
  assert.match(js,/preview\.dir=/);
  assert.match(js,/target\.textContent=source\.value/);
  assert.match(js,/URL\.revokeObjectURL/);
  assert.match(js,/if\(remove\.checked\)file\.value=''/);
  assert.doesNotMatch(js,/innerHTML|fetch\(/);
});
test('homepage photo chooser exposes actual results and never substitutes placeholder covers',()=>{
  const view=read('views/admin/homepage-spotlight-settings.ejs'),js=read('public/js/spotlight-manager.js');
  assert.match(view,/copies\[locale\]\|\|copies\.en/);
  assert.match(view,/data-spotlight-search-status role="status"/);
  assert.match(view,/realPhoto\(product\.image_url\)/);
  assert.match(view,/expectedRevision/);
  assert.match(js,/originallyDisabled\.has\(option\)\|\|option\.hidden/);
  assert.match(js,/root\.dataset\.noResults/);
});
test('settings navigation leaves all form controls available and marks unverified submissions honestly',()=>{
  const view=read('views/admin/settings.ejs'),js=read('public/js/admin-settings-ux.js');
  for(const id of ['manager-market-setup','manager-language-settings','manager-business-identity','manager-market-delivery','checkout-payments','optional-storefront-features','customer-policies','manager-settings-summary'])assert.ok(view.includes('id="'+id+'"'));
  assert.match(view,/data-save-failed/);
  assert.match(view,/UNVERIFIED SUBMISSION/);
  assert.match(js,/form\.dataset\.saveFailed === 'true'/);
  assert.doesNotMatch(js,/querySelector\('\.form-page \[role="alert"\]'\)/);
});
