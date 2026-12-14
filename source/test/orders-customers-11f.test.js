import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const orders=read('views/admin/orders.ejs');
const customers=read('views/admin/customers.ejs');
const returns=read('views/admin/returns.ejs');
const server=read('src/server.js');
function mapFrom(source,name){
 const start=source.indexOf('const '+name+'=')+('const '+name+'=').length;
 assert.ok(start>('const '+name+'=').length);
 const end=source.indexOf(';',start);
 // Maps are JSON; find the matching JSON closing brace independently of punctuation in strings.
 const match=source.slice(start).match(/^\{.*?\};/);
 assert.ok(match, name);
 return JSON.parse(match[0].slice(0,-1));
}
const orderMap=mapFrom(orders,'orderListCopyMap');
const customerMap=mapFrom(customers,'customerTableCopyMap');
const registrationMap=mapFrom(customers,'registrationCopy');
const warningMap=mapFrom(returns,'returnWarningMap');
for(const locale of ['en','nl','fr','ckb','kmr','ar']){
 test('localized orders, customer table and refund guidance: '+locale,()=>{
  for(const key of ['table','hint','all','allStatuses','pending','paid','processing','shipped','completed','cancelled'])assert.ok(orderMap[locale][key].trim());
  assert.equal(customerMap[locale].length,2);
  assert.equal(warningMap[locale].length,2);
  for(const key of Object.keys(registrationMap.en))assert.ok(registrationMap[locale][key].trim(),key);
  if(locale!=='en'){
   assert.notEqual(orderMap[locale].table,orderMap.en.table);
   assert.notEqual(warningMap[locale][1],warningMap.en[1]);
   assert.notEqual(registrationMap[locale].guidance,registrationMap.en.guidance);
  }
  const output=ejs.render('<span><%= copy.pending %></span>',{copy:orderMap[locale]});
  assert.ok(output.includes(orderMap[locale].pending));
 });
}
test('table accessibility and mixed direction preserve query and order status keys',()=>{
 assert.match(orders,/aria-describedby="order-table-scroll-hint"/);
 assert.match(orders,/id="order-table-scroll-hint"/);
 assert.match(customers,/aria-describedby="customer-table-scroll-hint"/);
 assert.match(customers,/id="customer-table-scroll-hint"/);
 for(const view of [orders,customers])assert.match(view,/name="search" dir="auto"/);
 assert.match(orders,/new URLSearchParams\(\{search,status:value\}\)/);
 assert.match(orders,/orderListCopy\[o.status\]/);
 assert.match(customers,/accountStatus:nextStatus/);
});
test('both order detail templates keep contact information isolated from surrounding RTL text',()=>{
 for(const path of ['views/admin/order.ejs','views/admin/order-cash.ejs']){
  const view=read(path);
  assert.match(view,/<bdi dir="ltr" data-no-translate><%= order.email %><\/bdi>/);
  assert.match(view,/dir="auto" data-no-translate><%= order.shipping_name %>/);
  assert.match(view,/class="policy-copy" dir="auto"/);
  assert.match(view,/action="\/admin\/orders\/status"/);
 }
 assert.match(read('views/admin/order.ejs'),/name="bankReference" dir="ltr"/);
});
test('refund, exchange, ownership and cash confirmation safeguards remain unchanged',()=>{
 assert.match(returns,/returnWarning\[1\]/);
 assert.match(warningMap.en[1],/audit record only/);
 assert.match(warningMap.en[1],/does not move money/);
 for(const field of ['refundConfirmed','inspectionConfirmed','exchangeDispatched','exchangeDelivered'])assert.match(returns,new RegExp('name="'+field+'" value="yes" required'));
 assert.match(returns,/name="refundReference" dir="ltr"/);
 assert.match(returns,/name="exchangeReference" dir="ltr"/);
 assert.match(returns,/r.refund_max_cents/);
 assert.match(customers,/name="identityConfirmed" value="yes" required/);
 assert.match(customers,/name="password" autocomplete="new-password" required minlength="15"/);
 assert.match(read('views/admin/order-cash.ejs'),/name="confirmCashReceived" value="yes" required/);
 for(const route of ['/admin/orders/status','/admin/orders/confirm-bank-transfer','/admin/returns/:id/action','/admin/customers/:id/approve-registration'])assert.ok(server.includes("app.post('"+route+"',requireManager,verifyCsrf"),route);
});
test('scoped accessible controls and reduced motion remain present without subscription destinations',()=>{
 for(const file of ['manager-orders-easy.css','manager-after-sales.css']){
  const css=read('public/css/'+file);
  for(const fragment of ['min-block-size:44px',':focus-visible','prefers-reduced-motion:reduce','overflow-wrap:anywhere'])assert.ok(css.includes(fragment),fragment);
 }
 assert.doesNotMatch(read('views/partials/admin-nav.ejs'),/\/admin\/license/);
});
