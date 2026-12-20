import { renderOrderTracking } from '../src/order-ui.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import ejs from 'ejs';
import { readFileSync } from 'node:fs';
import { customerText } from '../src/customer-page-copy.js';

const template=name=>ejs.compile(readFileSync(new URL('../views/partials/'+name+'.ejs',import.meta.url),'utf8'));
const timeline=template('order-tracker'), receipt=template('order-receipt');
const locals=(status='pending',locale='nl')=>({
  renderOrderTracking, locale, storeName:'A & B', statusEmailAvailable:false, storeTimeZone:'UTC',
  order:{id:5,created_at:'2026-01-03T08:00:00Z',status,payment_provider:'cash_on_delivery',currency:'EUR',
    items:[{product_name:'<shirt>',quantity:2,total_cents:1800,variant_value:'Red',variant_value_2:'M'}],
    subtotal_cents:2000,automatic_discount_cents:200,bundle_discount_cents:50,discount_cents:100,
    tax_rate_bps:1000,tax_cents:175,tax_included:0,shipping_cents:100,total_cents:1925},
  orderHistory:[], customerText:value=>customerText(locale,value),formatDateTimeDisplay:v=>v,itemsTitle:'Items',
  formatPrice:(n,c)=>n+' '+c
});
const history=states=>states.map((to_status,i)=>({to_status,created_at:'2026-01-03T0'+(i+1)+':00:00Z',actor_email:'private@example.invalid',note:'internal note'}));
for(const [state,past,next] of [
  ['pending',['pending'],['processing','shipped','completed']],
  ['paid',['pending','paid'],['processing','shipped','completed']],
  ['processing',['pending','paid','processing'],['shipped','completed']],
  ['shipped',['pending','processing','shipped'],['completed']],
  ['completed',['pending','processing','shipped','completed'],[]],
  ['cancelled',['pending','processing','cancelled'],[]]
]){
  test('order tracker separates recorded milestones from planned ones for '+state,()=>{
    const html=timeline({...locals(state),orderHistory:history(past)});
    assert.deepEqual([...html.matchAll(/data-stage="(\w+)"/g)].map(m=>m[1]),past);
    assert.deepEqual([...html.matchAll(/data-upcoming="(\w+)"/g)].map(m=>m[1]),next);
    assert.ok(html.includes('data-stage="'+state+'" aria-current="step"'));
    assert.equal(html.match(/aria-current="step"/g).length,1);
    assert.equal(html.match(/<time /g).length,past.length);
    assert.equal(html.includes('parcel-mail'),next.length>0);
    assert.doesNotMatch(html,/private@example|internal note/);
  });
}
test('legacy history has no invented acceptance, dispatch or completion dates',()=>{
  const html=timeline({...locals('completed'),orderHistory:[{to_status:'completed',created_at:'incorrect',note:'History initialized from existing order'}]});
  assert.doesNotMatch(html,/incorrect|data-stage="processing"|data-stage="shipped"/);
  assert.equal(html.match(/<time /g).length,1);
});
test('cash receipt reflects stored discounts, variants, shipping and taxes without a second charge',()=>{
  const html=receipt(locals());
  assert.match(html,/&lt;shirt&gt;/);
  assert.match(html,/Red · M/);
  for(const amount of ['1800','200','−50','−100','100','175','1925'])assert.ok(html.includes('>'+amount+' EUR<'));
  assert.doesNotMatch(html,/<form|<video|<script|<shirt>|href=/);
  assert.match(html,/data-print-effect/);
});
test('pending provider verification and test orders have no celebratory printing',()=>{
  const data=locals();
  data.order.payment_provider='mollie';
  assert.doesNotMatch(receipt(data),/data-print-effect/);
  assert.doesNotMatch(receipt({...locals(),isTestOrder:()=>true}),/data-print-effect/);
});
test('account and guest refresh links use distinct already protected routes',()=>{
  assert.match(timeline(locals()),/href="\/account\/order\/5"/);
  const guest=timeline({...locals(),isGuestOrder:true,statusEmailAvailable:true});
  assert.match(guest,/href="\/checkout\/success\?order=5"/);
  assert.doesNotMatch(guest,/parcel-mail|@|token=/);
});
test('order progress and receipt labels are localized in every storefront language',()=>{
  for(const locale of ['nl','en','fr','ar','ckb','kmr']){
    const data=locals('paid',locale);
    const html=timeline(data)+receipt(data);
    assert.doesNotMatch(html,/undefined|NaN|null/);
    if(locale!=='en')assert.doesNotMatch(html,/Track your order|Order summary|Email updates are currently unavailable/);
  }
});
