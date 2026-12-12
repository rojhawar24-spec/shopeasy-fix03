import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyMolliePaymentLifecycleContract} from './helpers/mollie-payment-lifecycle-contract.mjs';
import {verifyCheckoutFulfillmentContract} from './helpers/checkout-fulfillment-contract.mjs';
import {isTestOrder,testOrderNote} from '../src/services/checkout-access.js';
import ejs from 'ejs';
if(process.env.NODE_ENV!=='test'||!process.env.SHOPEASY_TEST_ROOT||!process.env.DATABASE_URL?.startsWith('file:')||process.env.VERCEL==='1'||process.env.SHOP_DB_BACKEND)throw new Error('Run using the isolated test launcher only.');
const store=await import('../src/db.js');
const {run}=await import('../src/database.js');
after(()=>store.default.close());
test('SQLite: test orders cannot be fulfilled; normal COD progresses and adjusts stock once',()=>verifyCheckoutFulfillmentContract(store,run));
test('actual Manager order actions separate normal COD from test and legacy orders',()=>{
  const template=readFileSync(new URL('../views/admin/order.ejs',import.meta.url),'utf8');
  const begin=template.indexOf("    <% if (typeof isTestOrder==='function' && isTestOrder(order))");
  const end=template.indexOf("    <p class=\"muted\">Terms accepted:",begin);
  assert.ok(begin>=0&&end>begin);
  const render=note=>ejs.render(template.slice(begin,end),{order:{id:1,status:'pending',payment_provider:'cash_on_delivery',customer_note:note},csrf:'fixture',isTestOrder});
  const ordinary=render('Normal order');
  assert.match(ordinary,/name="status" value="processing"/);
  assert.match(ordinary,/name="status" value="cancelled"/);
  assert.doesNotMatch(ordinary,/confirm-legacy-cod/);
  const fixture=render(testOrderNote('Fixture'));
  assert.match(fixture,/TEST ORDER/);
  assert.match(fixture,/name="status" value="cancelled"/);
  assert.doesNotMatch(fixture,/name="status" value="processing"|confirm-legacy-cod/);
});
test('test orders never enter the order notification delivery ledger',()=>{
  const server=readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
  const begin=server.indexOf('async function maybeSendOrderNotification(');
  const claim=server.indexOf('claim=await claimOrderEmailDelivery(',begin);
  assert.ok(begin>=0&&claim>begin);
  assert.match(server.slice(begin,claim),/if\(!order\|\|isTestOrder\(order\)\)return \{sent:false,skipped:true\}/);
});

test('actual cash order detail blocks test fulfillment and exposes only legal actions',()=>{
  const template=readFileSync(new URL('../views/admin/order-cash.ejs',import.meta.url),'utf8');
  const begin=template.indexOf('<h2 id="manager-order-fulfilment">');
  const end=template.indexOf('<p class="muted">Terms accepted:',begin);
  assert.ok(begin>=0&&end>begin);
  const render=(status,note,extra={})=>ejs.render(template.slice(begin,end),{order:{id:3,status,payment_provider:'cash_on_delivery',customer_note:note,currency:'EUR',total_cents:1200,...extra},csrf:'fixture',locale:'en',isTestOrder,formatPrice:()=> '€12.00',formatDateTimeDisplay:()=> 'date',storeTimeZone:'Europe/Brussels'});
  for(const status of ['pending','processing','shipped','completed','cancelled']){
    const html=render(status,testOrderNote('Fixture'));
    assert.match(html,/TEST ORDER/);
    assert.doesNotMatch(html,/name="status" value="(?:processing|shipped|completed)"/);
    assert.equal(html.includes('name="status" value="cancelled"'),['pending','processing'].includes(status));
  }
  assert.match(render('pending','Ordinary'),/name="status" value="processing"/);
  assert.match(render('shipped','Ordinary'),/data-confirm="Confirm delivery and actual receipt/);
  assert.match(render('processing','Ordinary',{cancellation_requested_at:'2026-01-01',cancellation_request_decision:'pending'}),/Approve cancellation/);
  assert.doesNotMatch(render('processing','Ordinary',{cancellation_requested_at:'2026-01-01',cancellation_request_decision:'pending'}),/name="status" value="shipped"/);
  assert.match(render('completed','Ordinary'),/receipt reference is missing or invalid/);
  assert.match(render('completed','Ordinary',{payment_reference:'cash_received:3'}),/cash recorded as received/);
});

test('SQLite: Mollie pending recovery, exact paid transition, financial snapshots, and failed payment release',()=>verifyMolliePaymentLifecycleContract(store,run));
