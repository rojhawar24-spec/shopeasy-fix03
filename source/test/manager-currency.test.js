import test from 'node:test';
import assert from 'node:assert/strict';
import { store, run, getRow, product, order, complete, cleanup } from './fix03-commerce-fixture.mjs';

test.after(cleanup);
const change = (oldCurrency,newCurrency) => store.saveStoreSettingsWithCurrency(
  [['currency',newCurrency]], {oldCurrency,newCurrency,allowAmountRescale:true}
);
test('Manager can switch back and forth after sales without mixing currencies',async()=>{
  const id=await product({price:2500,cost:1200});
  await run("INSERT INTO settings(key,value) VALUES('appearance_free_shipping_minimum','6000') ON CONFLICT(key) DO UPDATE SET value='6000'");
  await store.adminCreateOrUpdateCoupon({code:'AMOUNT', type:'fixed',value:155,minSubtotalCents:1050,active:true});
  const first=await order(id);
  await complete(first.orderId);
  await change('EUR','IQD');
  assert.equal((await store.getProductById(id)).price_cents,25000);
  assert.equal((await store.getProductById(id)).cost_price_cents,12000);
  assert.equal((await getRow("SELECT value FROM settings WHERE key='appearance_free_shipping_minimum'")).value,'60000');
  assert.equal((await getRow("SELECT value FROM settings WHERE key='currency_price_review_required'")).value,'1');
  const coupon=await getRow("SELECT * FROM coupons WHERE code='AMOUNT'");
  assert.equal(coupon.value,1550);
  assert.equal(coupon.min_subtotal_cents,10500);
  assert.equal((await store.getDashboardStats()).orders.revenue,0);
  assert.equal((await store.getDashboardStats()).accounting.gross_profit_cents,0);
  await assert.rejects(change('EUR','USD'),/CURRENCY_CHANGED_CONCURRENTLY/);
  await run("UPDATE settings SET value='0' WHERE key='currency_price_review_required'");
  const second=await order(id,{currency:'IQD'});
  await complete(second.orderId);
  assert.equal((await store.getDashboardStats()).orders.revenue,25000);
  await change('IQD','EUR');
  assert.equal((await store.getProductById(id)).price_cents,2500);
  assert.equal((await store.getDashboardStats()).orders.revenue,2500);
  assert.equal((await store.getDashboardStats()).accounting.gross_profit_cents,1300);
  for (const [orderId,currency,total] of [[first.orderId,'EUR',2500],[second.orderId,'IQD',25000]]){
    const row=await store.getOrder(orderId);
    assert.equal(row.currency,currency);
    assert.equal(row.total_cents,total);
  }
});
