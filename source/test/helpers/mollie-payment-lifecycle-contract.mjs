import assert from 'node:assert/strict';
import {validateMolliePaymentForOrder, parseMollieFinancialSnapshot,buildMollieCheckoutPlan,parseMollieCheckoutPlan,buildMollieIdempotencyKey} from '../../src/services/payment-providers.js';

// These are isolated database fixtures, NOT Mollie API calls or production orders.
// Exercise the same state transitions in both supported database engines before
// any future change to public card checkout availability.
export async function verifyMolliePaymentLifecycleContract(store,run){
  const created=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',
    ['Mollie lifecycle fixture','mollie-lifecycle-fixture','MOLLIE-LIFECYCLE-CI',1500,3,1]);
  const productId=created.lastInsertRowid;
  const managerId=await store.createUser('mollie-ci-manager@example.invalid','fixture-hash','manager','Fixture Manager');
  const base={userId:null,email:'mollie-ci-buyer@example.invalid',customerPhone:'+32412345678',
    items:[{productId,quantity:1}],shipping:{name:'Fixture buyer',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},
    currency:'EUR',paymentProvider:'mollie',paymentCredentialFingerprint:'a'.repeat(64),termsAcceptedAt:new Date().toISOString()};
  const firstToken='mollie-lifecycle-ci-order-first';
  const secondToken='mollie-lifecycle-ci-order-second';
  const stock=async()=>{const p=await store.getProductById(productId);return [Number(p.stock),Number(p.reserved_stock)];};
  await assert.rejects(()=>store.createOrderAtomic({...base,clientToken:firstToken,paymentCredentialFingerprint:''}),/PAYMENT_CREDENTIAL_FINGERPRINT_REQUIRED/);
  assert.deepEqual(await stock(),[3,0]);
  const plan=buildMollieCheckoutPlan({currency:'EUR',totalMinorUnits:1500,baseUrl:'https://checkout-fixture.example.invalid',locale:'nl',bancontactEnabled:true});
  await assert.rejects(()=>store.createOrderAtomic({...base,clientToken:firstToken,mollieCheckoutPlan:{...plan,totalMinorUnits:1499}}),/PAYMENT_METHOD_SET_INVALID/);
  assert.deepEqual(await stock(),[3,0]);
  const first=await store.createOrderAtomic({...base,clientToken:firstToken,mollieCheckoutPlan:plan});
  assert.deepEqual(parseMollieCheckoutPlan((await store.getOrder(first.orderId)).payment_instructions_snapshot,'EUR',1500),plan);
  const second=await store.createOrderAtomic({...base,clientToken:secondToken});
  assert.equal(first.total,1500);
  assert.equal(second.total,1500);
  assert.deepEqual(await stock(),[3,2]);
  const id=first.orderId,otherId=second.orderId,reference='tr_mollieLifecycleFirst',otherReference='tr_mollieLifecycleSecond';
  const checkoutUrl='https://checkout.mollie.com/fixture-first';
  assert.equal(await store.setOrderStatus(id,'processing',managerId),false,'unpaid card order cannot be fulfilled');
  assert.equal(await store.cancelPendingOrder(id,'unverified timeout'),false,'unknown provider state must preserve reservations');
  // The missing URL path is intentionally exercised: PostgreSQL must infer the
  // correct parameter type even when a verified webhook supplies no checkout URL.
  assert.equal(await store.attachReconciledMolliePaymentReference(id,reference,null),true);
  assert.equal(await store.attachReconciledMolliePaymentReference(id,reference,checkoutUrl),true);
  assert.equal(await store.attachReconciledMolliePaymentReference(id,reference,null),true);
  assert.equal(await store.updatePendingOrderPaymentDetails(id,'mollie',reference,checkoutUrl),true);
  assert.equal(await store.attachReconciledMolliePaymentReference(id,'tr_wrongReference',checkoutUrl),false);
  assert.equal(await store.attachReconciledMolliePaymentReference(id,reference,'https://checkout.mollie.com/other'),false);
  assert.equal(await store.updatePendingOrderPaymentDetails(id,'mollie',reference,'https://untrusted.example.invalid/'),false);
  const pending=await store.getOrder(id);
  assert.equal(pending.payment_reference,reference);
  assert.equal(pending.payment_url,checkoutUrl);
  const verified={id:reference,metadata:{shopEasyOrderId:String(id),shopEasyCheckoutKey:buildMollieIdempotencyKey(firstToken)},amount:{currency:'EUR',value:'15.00'},status:'paid',method:'bancontact'};
  assert.equal(validateMolliePaymentForOrder({...verified,method:'paypal'},pending),false);
  assert.equal(validateMolliePaymentForOrder(verified,pending),true);
  assert.equal(validateMolliePaymentForOrder({...verified,metadata:{shopEasyOrderId:String(otherId)}},pending),false);
  assert.equal(validateMolliePaymentForOrder({...verified,amount:{currency:'EUR',value:'14.99'}},pending),false);
  assert.equal(await store.markProviderOrderPaid(id,'mollie',reference,1499,'EUR'),false);
  assert.equal(await store.markProviderOrderPaid(id,'mollie',reference,1500,'USD'),false);
  assert.equal(await store.markProviderOrderPaid(id,'mollie','tr_wrongReference',1500,'EUR'),false);
  assert.equal((await store.getOrder(id)).status,'pending');
  assert.deepEqual(await stock(),[3,2]);
  // Duplicate paid callbacks are idempotent and preserve the reservation.
  assert.deepEqual(await Promise.all([store.markProviderOrderPaid(id,'mollie',reference,1500,'EUR'),store.markProviderOrderPaid(id,'mollie',reference,1500,'EUR')]),[true,true]);
  assert.equal((await store.getOrder(id)).status,'paid');
  assert.equal((await store.listOrderStatusHistory(id)).filter(event=>event.to_status==='paid').length,1);
  assert.equal(await store.cancelProviderPendingOrder(id,'mollie',reference,'late failed event'),false);
  assert.deepEqual(await stock(),[3,2]);
  assert.equal(await store.setOrderStatus(id,'processing',managerId),true);
  assert.equal(await store.setOrderStatus(id,'shipped',managerId),true);
  // A dispute after actual dispatch must not stop recording physical delivery.
  await store.recordMolliePaymentFinancialSnapshot({orderId:id,paymentId:reference,currency:'EUR',refundedCents:0,chargedBackCents:100});
  assert.equal(await store.setOrderStatus(id,'completed',managerId),true);
  assert.equal(await store.setOrderStatus(id,'completed',managerId),false);
  assert.deepEqual(await stock(),[2,1]);
  const snapshot=parseMollieFinancialSnapshot({...verified,amountRefunded:{currency:'EUR',value:'2.00'},amountChargedBack:{currency:'EUR',value:'1.00'}},'EUR');
  const financial=await store.recordMolliePaymentFinancialSnapshot({orderId:id,paymentId:reference,currency:'EUR',...snapshot});
  assert.equal(financial.changed,true);
  assert.equal((await store.getOrder(id)).provider_amount_refunded_cents,200);
  assert.equal((await store.getOrder(id)).provider_amount_charged_back_cents,100);
  await assert.rejects(()=>store.recordMolliePaymentFinancialSnapshot({orderId:id,paymentId:reference,currency:'USD',...snapshot}),/PAYMENT_PROVIDER_FINANCIAL_CURRENCY_MISMATCH/);
  assert.equal((await store.getOrder(id)).status,'completed');
  assert.equal(await store.attachReconciledMolliePaymentReference(otherId,otherReference,null),true);
  assert.equal(await store.cancelProviderPendingOrder(otherId,'mollie',otherReference,'verified failed payment'),true);
  assert.equal(await store.cancelProviderPendingOrder(otherId,'mollie',otherReference,'duplicate failed payment'),false);
  assert.equal(await store.markProviderOrderPaid(otherId,'mollie',otherReference,1500,'EUR'),false);
  assert.equal((await store.getOrder(otherId)).status,'cancelled');
  assert.deepEqual(await stock(),[2,0]);
  // Use two more synthetic payments to verify both forbidden pre-shipment transitions.
  const third=await store.createOrderAtomic({...base,clientToken:'mollie-lifecycle-ci-order-third'});
  const fourth=await store.createOrderAtomic({...base,clientToken:'mollie-lifecycle-ci-order-fourth'});
  const thirdRef='tr_mollieLifecycleThird',fourthRef='tr_mollieLifecycleFourth';
  for(const [fixture,ref] of [[third,thirdRef],[fourth,fourthRef]]){
    assert.equal(await store.attachReconciledMolliePaymentReference(fixture.orderId,ref,null),true);
    assert.equal(await store.markProviderOrderPaid(fixture.orderId,'mollie',ref,1500,'EUR'),true);
  }
  await store.recordMolliePaymentFinancialSnapshot({orderId:third.orderId,paymentId:thirdRef,currency:'EUR',refundedCents:200,chargedBackCents:0});
  assert.equal(await store.setOrderStatus(third.orderId,'processing',managerId),false,'even a partial provider refund requires reconciliation before preparing');
  assert.equal((await store.getOrder(third.orderId)).status,'paid');
  assert.equal((await store.listOrderStatusHistory(third.orderId)).filter(event=>event.to_status==='processing').length,0);
  assert.equal(await store.setOrderStatus(fourth.orderId,'processing',managerId),true);
  await store.recordMolliePaymentFinancialSnapshot({orderId:fourth.orderId,paymentId:fourthRef,currency:'EUR',refundedCents:0,chargedBackCents:1500});
  assert.equal(await store.setOrderStatus(fourth.orderId,'shipped',managerId),false,'a chargeback arriving before the dispatch write must block it');
  assert.equal((await store.getOrder(fourth.orderId)).status,'processing');
  assert.equal((await store.listOrderStatusHistory(fourth.orderId)).filter(event=>event.to_status==='shipped').length,0);
  assert.deepEqual(await stock(),[2,2],'the financial hold must not mutate inventory');
}
