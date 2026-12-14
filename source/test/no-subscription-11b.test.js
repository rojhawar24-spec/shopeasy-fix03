import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('Manager navigation has 19 real destinations and no subscription/license destination',()=>{
 const nav=read('views/partials/admin-nav.ejs');
 const routes=[...nav.matchAll(/<a href="(\/admin(?:\/[^"]+)?)"/g)].map(m=>m[1]);
 assert.equal(routes.length,19);
 assert.equal(new Set(routes).size,19);
 assert.ok(!routes.includes('/admin/license'));
 assert.doesNotMatch(nav,/\/admin\/license|subscription/i);
 assert.match(nav,/if\(user\?\.role==='manager'\)/);
});
test('retired Manager page has no view, no runtime entitlement data and a guarded 410',()=>{
 const server=read('src/server.js');
 assert.equal(existsSync(new URL('../views/admin/license.ejs',import.meta.url)),false);
 assert.doesNotMatch(server,/\blicenseInfo\b|\bgetLicenseInfo\b|\bwarnIfLicenseMetadataIncomplete\b/);
 assert.match(server,/app\.get\('\/admin\/license',requireManager,\(_req,res\)=>\{res\.set\('Cache-Control','private, no-store, max-age=0'\);return res\.sendStatus\(410\);\}\);/);
 assert.doesNotMatch(read('views/partials/header.ejs'),/gdpr\|license/);
});
test('normal checkout and newsletter consent remain independent of the retired page',()=>{
 const server=read('src/server.js');
 assert.ok(server.includes("app.get('/checkout'"));
 assert.ok(server.includes("app.post('/checkout'"));
 assert.ok(server.includes("app.get('/newsletter/confirm'"));
});
