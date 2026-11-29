import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validPrimary} from '../src/store-appearance.js';
import {moneyCents} from '../src/security.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('story manager distinguishes actual windows and paginates without changing storefront policy',()=>{
 const server=read('src/server.js'),view=read('views/admin/stories.ejs'),editor=read('views/admin/story-form.ejs');
 for(const state of ['scheduled','expired','hidden','invalid'])assert.ok(server.includes("'"+state+"'"));
 assert.match(view,/item.display_state/);assert.match(view,/featureStoriesEnabled/);assert.match(view,/hasNext/);
 assert.match(server,/WHERE active=1 ORDER BY name,id/);
 assert.match(editor,/data-story-product-preview/);assert.match(editor,/draftPublishedAt/);assert.match(editor,/retryPhoto/);
 assert.match(server,/app.post\('\/admin\/stories\/delete',requireManager,verifyCsrf/);
});
test('design uses real currency amount and keeps contrast validation on server',()=>{
 assert.equal(moneyCents('75.00','EUR'),7500);assert.equal(moneyCents('75.000','IQD'),75000);
 assert.equal(validPrimary('#ffffff'),false);assert.equal(validPrimary('#244C40'),true);
 const view=read('views/admin/appearance.ejs'),server=read('src/server.js'),js=read('public/js/manager-content-easy.js');
 assert.match(view,/name="freeShippingAmount"/);assert.match(view,/formatMoneyInput\(design.freeShippingMinimum,currency\)/);
 assert.match(server,/moneyCents\(body.freeShippingAmount,res.locals.currency\)/);
 assert.match(server,/!validPrimary\(primary\)/);
 assert.match(js,/reset.addEventListener\('click'/);assert.doesNotMatch(js,/fetch\(/);
});
