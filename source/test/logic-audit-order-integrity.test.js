import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/db.js',import.meta.url),'utf8');
function load(name,anchor,context){
 const prefix=(name==='completeCashOnDeliveryOrder'?'':'export ')+'async function '+name+'(';
 const start=source.indexOf(prefix),end=source.indexOf(anchor,start+prefix.length);
 assert.ok(start>=0&&end>start);
 return vm.runInNewContext('(()=>{'+source.slice(start,end).replace(/^export /,'')+';return '+name+';})()',context);
}
function transaction(){
 const writes=[];
 return {writes,db:{transaction:async()=>({commit:async()=>writes.push('commit'),rollback:async()=>writes.push('rollback')})},run:async(sql,args)=>{writes.push({sql,args});return {changes:1,lastInsertRowid:4};}};
}
test('legacy recovery rejects every current tender before checking reservations',async()=>{
 for(const provider of ['mollie','bank_transfer','gift_card','cash_on_delivery']){
  const t=transaction();
  const fn=load('confirmLegacyPendingOrderAsCod','async function completePaidOnlineOrder',{...t,isTestOrder:()=>false,getRow:async()=>({id:1,status:'pending',payment_provider:provider}),getRows:async()=>{throw Error('must not inspect reservations');}});
  const result=await fn(1,provider,2);assert.equal(result.changed,false);assert.equal(result.reason,'LEGACY_ORDER_NOT_CONFIRMABLE');assert.ok(t.writes.every(x=>x==='rollback'));
 }
});
test('legacy recovery preserves the valid historical-provider path',async()=>{
 const t=transaction();
 const fn=load('confirmLegacyPendingOrderAsCod','async function completePaidOnlineOrder',{...t,isTestOrder:()=>false,getRow:async()=>({id:1,status:'pending',payment_provider:'legacy',payment_reference:null,payment_url:null}),getRows:async()=>[{product_id:7,quantity:1,reserved_stock:1}]});
 assert.equal((await fn(1,'legacy',2)).changed,true);assert.ok(t.writes.includes('commit'));
});
test('an empty shipped cash order cannot be completed',async()=>{
 const t=transaction();const fn=load('completeCashOnDeliveryOrder','export async function confirmLegacyPendingOrderAsCod',{...t,isTestOrder:()=>false,getRow:async()=>({id:1,status:'shipped',payment_provider:'cash_on_delivery'}),getRows:async()=>[]});
 await assert.rejects(fn(1,2),/STOCK_INTEGRITY/);assert.ok(t.writes.every(x=>x==='rollback'));
});
test('return window with an invalid delivery timestamp refuses the request',async()=>{
 const t=transaction();const fn=load('createOrderReturnRequest','export async function processOrderReturn',{...t,getRow:async sql=>sql.includes('FROM orders')?{id:1,status:'completed',user_id:null,updated_at:'invalid'}:sql.includes('FROM order_items')?{id:3,quantity:2}:sql.includes('order_status_history')?{created_at:'invalid'}:{qty:0}});
 await assert.rejects(fn({orderId:1,userId:null,orderItemId:3,quantity:1,requestType:'return',reason:'Wrong product received',returnWindowDays:14}),/RETURN_DELIVERY_DATE_INVALID/);
 assert.ok(t.writes.every(x=>x==='rollback'));
});
test('returned stock cannot exceed the same 100 million unit cap used by inventory restock',async()=>{
 for(const variantId of [null,5]){
  const t=transaction();const run=async(sql,args)=>{t.writes.push({sql,args});return {changes:0};};
  const fn=load('processOrderReturn','export async function listUserOrders',{...t,run,getRow:async()=>({id:8,order_id:1,order_status:'completed',status:'approved',request_type:'return',product_id:7,variant_id:variantId,quantity:2})});
  const result=await fn({returnId:8,action:'receive',managerUserId:2,restock:true});
  assert.equal(result.changed,false);const update=t.writes.find(x=>typeof x==='object');assert.ok(update.sql.includes('stock<=?'));assert.equal(update.args.at(-1),99999998);assert.ok(!t.writes.includes('commit'));
 }
});
