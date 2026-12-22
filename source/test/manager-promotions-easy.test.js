import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateBundleDiscount} from '../src/bundle-promotions.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('customer view shows registered account state and separates recorded payments by currency',()=>{
 const view=read('views/admin/customers.ejs'),db=read('src/db.js');
 assert.match(view,/c.full_name/);assert.match(view,/accountStatus/);assert.match(view,/payment.currency/);assert.match(view,/Before refunds/);
 assert.match(db,/GROUP BY user_id,currency/);assert.match(db,/lower\(u.full_name\) LIKE/);
 assert.match(view,/approve-registration/);
});
test('coupon editor retains failed input and differentiates expired, disabled and active codes',()=>{
 const view=read('views/admin/coupons.ejs'),server=read('src/server.js');
 assert.match(view,/couponDraft/);assert.match(view,/formCoupon.value/);assert.match(view,/No expiry/);
 for(const key of ['code','type','value','minSubtotal','expiresAt','active','_csrf'])assert.ok(view.includes('name="'+key+'"'),key);
 assert.match(server,/DUPLICATE_CODE/);assert.match(server,/app.post\('\/admin\/coupons\/save',requireManager,verifyCsrf/);
});
test('bundle products are selected by name rather than a manually typed ID',()=>{
 const view=read('views/admin/bundles.ejs');
 assert.match(view,/<select name="productId<%= side %>"/);
 assert.match(view,/item.name/);assert.match(view,/item.image_url/);assert.match(view,/name="confirmRemove" value="yes" required/);
 assert.match(view,/Multiple existing offers are preserved/);
 assert.equal(calculateBundleDiscount([{productId:1,quantity:1,price:2000},{productId:2,quantity:1,price:1000}],[{productIds:[1,2],discountPercent:25}]).discountCents,250);
});