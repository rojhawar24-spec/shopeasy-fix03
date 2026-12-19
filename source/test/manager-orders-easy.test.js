import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';
import {isTestOrder,testOrderNote} from '../src/services/checkout-access.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('order list has status links, customer names and safe management links',()=>{
 const view=read('views/admin/orders.ejs'),db=read('src/db.js');
 assert.match(view,/manager-order-status-tabs/);
 assert.match(view,/new URLSearchParams\(\{search,status:value\}\)/);
 assert.match(view,/o.shipping_name/);
 assert.match(view,/Cancellation requested/);
 assert.match(view,/href="\/admin\/orders\/<%= o.id %>"/);
 const filter=db.slice(db.indexOf('function orderListFilter('),db.indexOf('export async function listOrders('));
 assert.match(filter,/o\.shipping_name LIKE @likeSearch/);
 for(const fn of ['listOrders','countOrders']){
   const start=db.indexOf('export async function '+fn+'(');
   assert.ok(start>=0);
   assert.match(db.slice(start,db.indexOf('\n}',start)),/const \{where,params\}=orderListFilter\(search,status\)/);
 }
});
test('shared summary shows recorded data rather than treating a test or incomplete order as paid',()=>{
 const template=read('views/partials/manager-order-summary.ejs');
 const render=(order,history=[])=>ejs.render(template,{order:{id:4,items:[{quantity:2}],payment_provider:'cash_on_delivery',status:'pending',currency:'EUR',total_cents:2500,...order},orderHistory:history,returns:[],formatPrice:()=> '€25.00',formatDateTimeDisplay:()=> '2026-11-29',storeTimeZone:'Europe/Brussels',isTestOrder});
 assert.match(render({}),/Cash not yet recorded/);
 assert.match(render({status:'completed',payment_reference:'cash_received:4'}),/Cash recorded as received/);
 assert.match(render({status:'completed'}),/Cash receipt needs review/);
 assert.match(render({status:'completed',customer_note:testOrderNote('test'),payment_reference:'cash_received:4'}),/Test only/);
 assert.doesNotMatch(render({status:'completed',customer_note:testOrderNote('test'),payment_reference:'cash_received:4'}),/Cash recorded as received/);
 assert.match(render({status:'processing',cancellation_requested_at:'2026-01-01',cancellation_request_decision:'pending'}),/Review the cancellation request before shipping/);
 assert.match(render({},[{from_status:'pending',to_status:'processing',actor_type:'manager',created_at:'2026-11-29'}]),/pending → processing/);
 assert.match(render({}),/No status changes have been recorded/);
});
test('both details have the same overview and preserve existing server-side payment actions',()=>{
 for(const path of ['views/admin/order.ejs','views/admin/order-cash.ejs']){
  const view=read(path);
  assert.match(view,/manager-order-summary/);assert.match(view,/id="manager-order-fulfilment"/);
  assert.match(view,/action="\/admin\/orders\/status"/);assert.match(view,/order-email-deliveries/);
 }
 const view=read('views/admin/order.ejs');
 for(const route of ['confirm-bank-transfer','refresh-mollie-financials','reconcile-mollie-payment','confirm-legacy-cod'])assert.ok(view.includes('/admin/orders/'+route));
});