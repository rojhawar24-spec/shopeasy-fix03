import assert from 'node:assert/strict';
import {recordWithdrawal,getWithdrawal,withdrawalCopy,withdrawalReceipt} from '../../src/services/withdrawal.js';
import {run} from '../../src/database.js';

export async function verifyWithdrawal(store,postgres=false){
  const created=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',
    ['Withdrawal example','withdrawal-sample','WD-CI-001',1200,2,1]);
  const productId=created.lastInsertRowid;
  const {orderId}=await store.createOrderAtomic({
    userId:null,email:'withdrawal@example.invalid',customerPhone:'+32412345678',items:[{productId,quantity:1}],
    shipping:{name:'Customer',address:'Fixture',city:'Brussel',postalCode:'1000',country:'BE'},
    clientToken:'fixture-withdrawal-cod-00000000001',currency:'EUR',paymentProvider:'cash_on_delivery',termsAcceptedAt:new Date().toISOString()
  });
  const before=await store.getOrder(orderId);
  assert.equal(await getWithdrawal(orderId),undefined);
  await assert.rejects(recordWithdrawal(orderId,'zz'),/INVALID_WITHDRAWAL/);
  const claims=await Promise.all([recordWithdrawal(orderId,'nl'),recordWithdrawal(orderId,'nl')]);
  assert.deepEqual(claims.sort(),[false,true]);
  const row=await getWithdrawal(orderId);
  assert.equal(row.statement_text,withdrawalCopy('nl').statement);
  assert.equal(new Date(row.received_at).toISOString(),row.received_at);
  assert.equal(await recordWithdrawal(orderId,'fr'),false);
  assert.deepEqual(await getWithdrawal(orderId),row);
  assert.ok(withdrawalReceipt(row).includes(row.received_at));
  assert.ok(!withdrawalReceipt(row).includes(before.email));
  assert.deepEqual(await store.getOrder(orderId),before);
  assert.equal(Number((await store.getProductById(productId)).reserved_stock),1);
  if(postgres){
    await assert.rejects(run("UPDATE order_withdrawals SET locale='en' WHERE order_id=?",[orderId]),/permission denied|42501/i);
    await assert.rejects(run('DELETE FROM order_withdrawals WHERE order_id=?',[orderId]),/permission denied|42501/i);
  }
}
