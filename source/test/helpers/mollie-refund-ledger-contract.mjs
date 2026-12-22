import assert from 'node:assert/strict';
import {buildMollieCredentialFingerprint} from '../../src/services/payment-providers.js';
import {prepareMollieRefundIntent,beginMollieRefundSubmission,markMollieRefundUncertain,recordMollieRefundObservation,getMollieRefundIntent} from '../../src/services/mollie-refund-ledger.js';
const ids=Array.from({length:9},(_,i)=>'a70a43bf-7bf4-4ba2-832a-1e4e74c2691'+i);
export async function verifyMollieRefundLedgerContract(store,run){
  const apiKey='test_refundLedgerFixture',fingerprint=buildMollieCredentialFingerprint(apiKey);
  const managerId=await store.createUser('refund-ledger-manager@example.invalid','synthetic-hash','manager','Fixture Manager');
  const customerId=await store.createUser('refund-ledger-customer@example.invalid','synthetic-hash','customer','Fixture Customer');
  const product=await run("INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)",['Refund ledger item','refund-ledger-item','REFUND-LEDGER-ITEM',1200,5,1]);
  const productId=product.lastInsertRowid;
  async function create(n){
    const row=await store.createOrderAtomic({userId:null,email:'refund-ledger-buyer-'+n+'@example.invalid',customerPhone:'+32412345678',items:[{productId,quantity:1}],
      shipping:{name:'Fixture',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'mollie',
      paymentCredentialFingerprint:fingerprint,clientToken:'refund-ledger-checkout-token-'+n,termsAcceptedAt:new Date().toISOString()});
    const paymentId='tr_refundLedger'+n;
    assert.equal(await store.attachReconciledMolliePaymentReference(row.orderId,paymentId,null),true);
    assert.equal(await store.markProviderOrderPaid(row.orderId,'mollie',paymentId,1200,'EUR'),true);
    for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(row.orderId,status,managerId),true);
    return row.orderId;
  }
  async function approveReturn(orderId){
    const order=await store.getOrder(orderId);
    const id=await store.createOrderReturnRequest({orderId,userId:null,orderItemId:order.items[0].id,quantity:1,requestType:'refund',reason:'Synthetic refund request'});
    assert.equal((await store.processOrderReturn({returnId:id,action:'approve',managerUserId:managerId})).changed,true);
    return id;
  }
  const orderId=await create(1),returnId=await approveReturn(orderId);
  const prepare=(intentId,amountCents,extra={})=>prepareMollieRefundIntent({intentId,orderId,amountCents,managerId,apiKey,...extra});
  const begin=(intentId,extra={})=>beginMollieRefundSubmission({intentId,managerId,apiKey,...extra});
  const read=intentId=>getMollieRefundIntent({intentId,managerId});
  const obs=(row,refundId,status,extra={})=>({id:refundId,intentId:row.id,paymentId:row.paymentId,currency:row.currency,amountCents:row.amountCents,credentialFingerprint:fingerprint,status,...extra});
  const observe=(row,observation)=>recordMollieRefundObservation({intentId:row.id,managerId,observation});
  await assert.rejects(()=>prepare(ids[0],400,{managerId:customerId}),/MANAGER_REQUIRED/);
  await assert.rejects(()=>prepare(ids[0],1201),/REFUND_EXCEEDS_REMAINING/);
  await assert.rejects(()=>prepare(ids[0],400,{apiKey:'live_fixture'}),/REFUND_TEST_MODE_REQUIRED/);
  const competing=await Promise.allSettled([prepare(ids[0],400),prepare(ids[1],400)]);
  assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);
  assert.match(competing.find(x=>x.status==='rejected').reason.message,/REFUND_RECONCILIATION_REQUIRED/);
  const first=competing.find(x=>x.status==='fulfilled').value.intent;
  assert.equal(first.status,'prepared');
  assert.equal(first.firstAttemptAtMs,null);
  assert.equal((await prepare(first.id,400)).created,false);
  await assert.rejects(()=>prepare(first.id,401),/REFUND_INTENT_CONFLICT/);
  await assert.rejects(()=>observe(first,obs(first,'re_firstLedger','refunded')),/REFUND_STATE_INVALID/);
  assert.deepEqual(await store.processOrderReturn({returnId,action:'record_refund',managerUserId:managerId,refundAmountCents:100,refundMethod:'cash'}),{changed:false,reason:'refund-provider-ledger'});
  assert.equal(Number((await store.listOrderReturnRequests({})).find(row=>Number(row.id)===returnId).refund_max_cents),0);
  await assert.rejects(()=>begin(first.id,{apiKey:'test_rotatedFixture'}),/REFUND_CREDENTIAL_CHANGED/);
  const submitting=await Promise.allSettled([begin(first.id),begin(first.id)]);
  assert.equal(submitting.filter(x=>x.status==='fulfilled').length,1);
  const started=submitting.find(x=>x.status==='fulfilled').value;
  assert.equal(started.status,'submitting');
  assert.ok(Number.isSafeInteger(started.firstAttemptAtMs)&&started.firstAttemptAtMs>0);
  assert.equal((await markMollieRefundUncertain({intentId:first.id,managerId})).status,'reconciliation_required');
  await assert.rejects(()=>begin(first.id),/REFUND_NOT_PREPARED/);
  await assert.rejects(()=>prepare(ids[2],100),/REFUND_RECONCILIATION_REQUIRED/);
  await assert.rejects(()=>observe(started,obs(started,'re_firstLedger','refunded',{amountCents:401})),/REFUND_OBSERVATION_MISMATCH/);
  await assert.rejects(()=>observe(started,obs(started,'re_firstLedger','refunded',{credentialFingerprint:'a'.repeat(64)})),/REFUND_OBSERVATION_MISMATCH/);
  assert.equal((await observe(started,obs(started,'re_firstLedger','pending'))).status,'pending');
  await assert.rejects(()=>observe(started,obs(started,'re_wrongLedger','refunded')),/REFUND_OBSERVATION_MISMATCH/);
  assert.equal((await observe(started,obs(started,'re_firstLedger','refunded'))).status,'refunded');
  assert.equal((await observe(started,obs(started,'re_firstLedger','refunded'))).status,'refunded');
  await assert.rejects(()=>observe(started,obs(started,'re_firstLedger','failed')),/REFUND_TERMINAL_STATE/);
  assert.equal((await read(first.id)).refundId,'re_firstLedger');
  await assert.rejects(()=>prepare(ids[2],801),/REFUND_EXCEEDS_REMAINING/);
  const second=await prepare(ids[2],800);
  const secondStarted=await begin(second.intent.id);
  await assert.rejects(()=>observe(secondStarted,obs(secondStarted,'re_firstLedger','refunded')),/REFUND_OBSERVATION_MISMATCH/);
  assert.equal((await observe(secondStarted,obs(secondStarted,'re_secondLedger','failed'))).status,'failed');
  const third=(await prepare(ids[3],800)).intent;
  const thirdStarted=await begin(third.id);
  assert.equal((await observe(thirdStarted,obs(thirdStarted,'re_thirdLedger','refunded'))).status,'refunded');
  await assert.rejects(()=>prepare(ids[4],1),/REFUND_EXCEEDS_REMAINING/);
  assert.equal((await store.getOrder(orderId)).status,'completed');
  assert.equal((await store.getOrderReturn(returnId)).status,'approved');
  assert.equal(Number((await store.getProductById(productId)).stock),4);
  const otherOrder=await create(2),otherReturn=await approveReturn(otherOrder);
  assert.equal((await store.processOrderReturn({returnId:otherReturn,action:'record_refund',managerUserId:managerId,refundAmountCents:100,refundMethod:'cash'})).changed,true);
  await assert.rejects(()=>prepare(ids[5],100,{orderId:otherOrder}),/REFUND_MANUAL_RECONCILIATION_REQUIRED/);
  const disputed=await create(3);
  await store.recordMolliePaymentFinancialSnapshot({orderId:disputed,paymentId:'tr_refundLedger3',currency:'EUR',refundedCents:0,chargedBackCents:1});
  await assert.rejects(()=>prepare(ids[6],100,{orderId:disputed}),/REFUND_PROVIDER_BALANCE_UNVERIFIED/);
  const pendingOrder=await create(4);
  const pending=(await prepare(ids[7],100,{orderId:pendingOrder})).intent;
  await store.recordMolliePaymentFinancialSnapshot({orderId:pendingOrder,paymentId:'tr_refundLedger4',currency:'EUR',refundedCents:1200,chargedBackCents:0});
  await assert.rejects(()=>begin(pending.id),/REFUND_EXCEEDS_REMAINING/);
  assert.equal((await read(pending.id)).status,'prepared');
  await assert.rejects(()=>store.deleteGdprCustomerData({email:'refund-ledger-buyer-4@example.invalid'},{actorUserId:managerId,mode:'minimize-retain-financial',retentionAcknowledged:true,retentionPolicyReference:'Synthetic fixture policy'}),/GDPR_OPEN_REFUNDS/);
}
