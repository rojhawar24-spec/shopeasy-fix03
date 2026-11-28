import assert from 'node:assert/strict';
import {isTestOrder,testOrderNote} from '../../src/services/checkout-access.js';
export async function verifyCheckoutFulfillmentContract(store,run){
  const created=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Fulfillment fixture','fulfillment-ci-fixture','FULFILL-CI-001',1500,3,1]);
  const productId=created.lastInsertRowid;
  const managerId=await store.createUser('fulfillment-manager@example.invalid','fixture-hash','manager','Fixture Manager');
  await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[managerId]);
  const sessionId=await store.createSession(managerId);
  await store.saveSessionCart(sessionId,[{productId,quantity:1}]);
  const session=await store.getSession(sessionId);
  const base={userId:null,email:'fulfillment-buyer@example.invalid',customerPhone:'+32412345678',items:[{productId,quantity:1}],shipping:{name:'Fixture buyer',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'cash_on_delivery',termsAcceptedAt:new Date().toISOString()};
  const test={...base,userId:managerId,clientToken:session.checkout_idempotency_key,expectedCheckoutSession:{id:sessionId,revision:Number(session.cart_revision)},customerNote:testOrderNote('Fixture'),testOrder:true};
  await assert.rejects(()=>store.createOrderAtomic({...test,testOrder:false}),/INVALID_TEST_ORDER/);
  await assert.rejects(()=>store.createOrderAtomic({...test,expectedCheckoutSession:null}),/INVALID_TEST_ORDER/);
  await run('UPDATE users SET mfa_enabled=0 WHERE id=?',[managerId]);
  await assert.rejects(()=>store.createOrderAtomic(test),/INVALID_TEST_ORDER/);
  await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[managerId]);
  const testResult=await store.createOrderAtomic(test);
  assert.equal(isTestOrder(await store.getOrder(testResult.orderId)),true);
  assert.equal(Number((await store.getProductById(productId)).reserved_stock),1);
  for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(testResult.orderId,status,managerId),false);
  assert.equal(await store.setOrderStatus(testResult.orderId,'cancelled',managerId),true);
  let p=await store.getProductById(productId);assert.equal(Number(p.stock),3);assert.equal(Number(p.reserved_stock),0);
  const ordinary=await store.createOrderAtomic({...base,clientToken:'fulfillment-ci-token-ordinary-001',customerNote:'Normal order'});
  assert.equal(isTestOrder(await store.getOrder(ordinary.orderId)),false);
  for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(ordinary.orderId,status,managerId),true,status);
  p=await store.getProductById(productId);assert.equal(Number(p.stock),2);assert.equal(Number(p.reserved_stock),0);
  assert.equal((await store.getOrder(ordinary.orderId)).status,'completed');
}
