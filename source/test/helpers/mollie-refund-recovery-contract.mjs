import assert from 'node:assert/strict';
import {buildMollieCredentialFingerprint,buildMollieRefundIdempotencyKey,buildMollieCheckoutPlan,buildMollieIdempotencyKey,parseMollieCheckoutPlan} from '../../src/services/payment-providers.js';
import {prepareMollieRefundIntent,beginMollieRefundSubmission,getMollieRefundIntent} from '../../src/services/mollie-refund-ledger.js';
import {submitPreparedMollieTestRefund,reconcileMollieTestRefund} from '../../src/services/mollie-refund-workflow.js';
const ids=Array.from({length:5},(_,i)=>'b70a43bf-7bf4-4ba2-832a-1e4e74c2691'+i);
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const page=rows=>({count:rows.length,_embedded:{refunds:rows},_links:{next:null}});
export async function verifyMollieRefundRecoveryContract(store,run){
  const apiKey='test_refundWorkflowFixture',fingerprint=buildMollieCredentialFingerprint(apiKey);
  const managerId=await store.createUser('refund-recovery-manager@example.invalid','synthetic-hash','manager','Fixture Manager');
  const customerId=await store.createUser('refund-recovery-customer@example.invalid','synthetic-hash','customer','Fixture Customer');
  const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Refund recovery fixture','refund-recovery-fixture','REFUND-RECOVERY-FIXTURE',1200,3,1]);
  const created=await store.createOrderAtomic({userId:null,email:'refund-recovery-buyer@example.invalid',customerPhone:'+32412345678',items:[{productId:product.lastInsertRowid,quantity:1}],
    shipping:{name:'Fixture',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'mollie',paymentCredentialFingerprint:fingerprint,
    clientToken:'refund-recovery-workflow-fixture-token',termsAcceptedAt:new Date().toISOString()});
  const orderId=created.orderId,paymentId='tr_refundRecoveryWorkflow';
  assert.equal(await store.attachReconciledMolliePaymentReference(orderId,paymentId,null),true);
  assert.equal(await store.markProviderOrderPaid(orderId,'mollie',paymentId,1200,'EUR'),true);
  for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(orderId,status,managerId),true);
  const prepare=(intentId,amountCents)=>prepareMollieRefundIntent({intentId,orderId,managerId,amountCents,apiKey});
  const opts=(intentId,extra={})=>({intentId,managerId,apiKey,testRefundEnabled:true,...extra});
  const submit=(intentId,extra={})=>submitPreparedMollieTestRefund(opts(intentId,extra));
  const recover=(intentId,extra={})=>reconcileMollieTestRefund(opts(intentId,extra));
  const read=intentId=>getMollieRefundIntent({intentId,managerId});
  const original=globalThis.fetch;
  const calls=[];
  const refunds=new Map();
  let hideRefunds=false,loseResponse=true;
  const paymentPath='/v2/payments/'+paymentId,refundPath=paymentPath+'/refunds';
  function providerRefund(intent,id,status){
    return {resource:'refund',id,mode:'test',status,paymentId,amount:{currency:'EUR',value:(intent.amountCents/100).toFixed(2)},metadata:{shopEasyOrderId:String(orderId),shopEasyRefundKey:buildMollieRefundIdempotencyKey(intent.id)}};
  }
  try{
    // All provider responses are synthetic. No external API or money movement.
    globalThis.fetch=async(url,init)=>{
      const address=new URL(String(url)),pathname=address.pathname;
      assert.equal(address.origin,'https://api.mollie.com');
      assert.equal(init.headers.Authorization,'Bearer '+apiKey);
      calls.push({method:init.method,pathname});
      if(init.method==='GET'&&pathname===paymentPath)return json({resource:'payment',id:paymentId,mode:'test',status:'paid',metadata:{shopEasyOrderId:String(orderId)},amount:{currency:'EUR',value:'12.00'},amountRefunded:{currency:'EUR',value:'0.00'},amountRemaining:{currency:'EUR',value:'12.00'}});
      if(init.method==='POST'&&pathname===refundPath){
        const body=JSON.parse(init.body);
        const first=body.metadata.shopEasyRefundKey===buildMollieRefundIdempotencyKey(ids[0]);
        const selected=first?ids[0]:ids[2];
        const intent=await read(selected);
        assert.equal(intent.status,'submitting','intent must be committed before provider POST');
        assert.equal(init.headers['Idempotency-Key'],body.metadata.shopEasyRefundKey);
        const id=first?'re_workflowFirst':'re_workflowSecond';
        const response=providerRefund(intent,id,'pending');
        refunds.set(id,response);
        if(loseResponse)throw Error('fixture connection lost after provider acceptance');
        return json(response,201);
      }
      if(init.method==='GET'&&pathname===refundPath)return json(page(hideRefunds?[]:[...refunds.values()]));
      if(init.method==='GET'&&pathname.startsWith(refundPath+'/')){
        const record=refunds.get(pathname.slice(refundPath.length+1));assert.ok(record);
        return json(record);
      }
      throw Error('unexpected provider call '+init.method+' '+pathname);
    };
    const first=(await prepare(ids[0],400)).intent;
    await assert.rejects(()=>recover(first.id),/REFUND_STATE_INVALID/);
    await assert.rejects(()=>submit(first.id,{managerId:customerId}),/MANAGER_REQUIRED/);
    await assert.rejects(()=>submit(first.id,{testRefundEnabled:false}),/REFUND_TEST_MODE_REQUIRED/);
    assert.equal(calls.length,0);
    const race=await Promise.allSettled([submit(first.id),submit(first.id)]);
    assert.equal(race.filter(x=>x.status==='rejected').length,2);
    assert.ok(race.some(x=>x.reason?.message==='PAYMENT_PROVIDER_UNAVAILABLE'));
    assert.equal(calls.filter(x=>x.method==='POST').length,1);
    assert.equal((await read(first.id)).status,'reconciliation_required');
    await assert.rejects(()=>submit(first.id),/REFUND_NOT_PREPARED/);
    await assert.rejects(()=>prepare(ids[1],100),/REFUND_RECONCILIATION_REQUIRED/);
    hideRefunds=true;
    const missing=await recover(first.id);
    assert.equal(missing.found,false);assert.equal(missing.intent.status,'reconciliation_required');
    await assert.rejects(()=>recover(first.id,{apiKey:'test_rotatedFixture'}),/REFUND_CREDENTIAL_CHANGED/);
    await assert.rejects(()=>recover(first.id,{managerId:customerId}),/MANAGER_REQUIRED/);
    hideRefunds=false;
    const found=await recover(first.id);
    assert.equal(found.found,true);assert.equal(found.intent.refundId,'re_workflowFirst');assert.equal(found.intent.status,'pending');
    refunds.get('re_workflowFirst').status='refunded';
    const before=calls.length;
    assert.equal((await recover(first.id)).intent.status,'refunded');
    assert.deepEqual(calls.slice(before),[{method:'GET',pathname:refundPath+'/re_workflowFirst'}]);
    const terminalCalls=calls.length;
    assert.equal((await recover(first.id)).intent.status,'refunded');assert.equal(calls.length,terminalCalls);
    await assert.rejects(()=>prepare(ids[1],801),/REFUND_EXCEEDS_REMAINING/);
    const second=(await prepare(ids[2],300)).intent;
    loseResponse=false;
    assert.equal((await submit(second.id)).status,'pending');
    refunds.get('re_workflowSecond').status='failed';
    assert.equal((await recover(second.id)).intent.status,'failed');
    const third=(await prepare(ids[3],800)).intent;
    // Simulate process death after committing the claim, before saving any ID.
    const started=await beginMollieRefundSubmission({intentId:third.id,managerId,apiKey});
    refunds.set('re_workflowThird',providerRefund(started,'re_workflowThird','refunded'));
    assert.equal((await recover(third.id)).intent.status,'refunded');
    assert.equal(calls.filter(x=>x.method==='POST').length,2,'recovery paths never submit another refund');
    await assert.rejects(()=>prepare(ids[4],1),/REFUND_EXCEEDS_REMAINING/);
    assert.equal((await store.getOrder(orderId)).status,'completed');
    assert.equal(Number((await store.getProductById(product.lastInsertRowid)).stock),2);
  }finally{globalThis.fetch=original;}
  await verifyHostedPaymentRefunds(store,run,managerId,apiKey,'Bancontact');
  await verifyHostedPaymentRefunds(store,run,managerId,apiKey,'Visa');
  await verifyHostedPaymentRefunds(store,run,managerId,apiKey,'Mastercard');
}

// Persisted payment fixtures for Bancontact and both card brands. Card labels
// are synthetic provider details, not card-network authentication evidence.
// Provider balances reflect every confirmed refund. Preserve all prior cases.
async function verifyHostedPaymentRefunds(store,run,managerId,apiKey,label){
  const prefixes={Bancontact:['c80a43bf','d90a43bf'],Visa:['e80a43bf','f90a43bf'],Mastercard:['a81a43bf','b91a43bf']};
  assert.ok(Object.hasOwn(prefixes,label));
  const card=label!=='Bancontact',method=card?'creditcard':'bancontact',slug=label.toLowerCase(),[idPrefix,overPrefix]=prefixes[label];
  const origin='https://'+slug+'-refund-fixture.example.invalid';
  const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',
    [label+' refund fixture',slug+'-refund-fixture',label.toUpperCase()+'-REFUND-FIXTURE',1200,3,1]);
  const stock=async()=>{const p=await store.getProductById(product.lastInsertRowid);return [Number(p.stock),Number(p.reserved_stock)];};
  const original=globalThis.fetch;
  try{
    for(const [index,amounts] of [[1200],[400,800]].entries()){
      const clientToken=slug+'-refund-contract-order-'+index;
      const plan=buildMollieCheckoutPlan({currency:'EUR',totalMinorUnits:1200,baseUrl:origin,locale:'nl',bancontactEnabled:!card});
      const created=await store.createOrderAtomic({userId:null,email:slug+'-refund-buyer-'+index+'@example.invalid',customerPhone:'+32412345678',items:[{productId:product.lastInsertRowid,quantity:1}],
        shipping:{name:'Fixture',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'mollie',
        paymentCredentialFingerprint:buildMollieCredentialFingerprint(apiKey),clientToken,mollieCheckoutPlan:plan,termsAcceptedAt:new Date().toISOString()});
      const orderId=created.orderId,paymentId='tr_'+slug+'Refund'+index;
      assert.equal(parseMollieCheckoutPlan((await store.getOrder(orderId)).payment_instructions_snapshot,'EUR',1200).method,card?'creditcard':'creditcard_bancontact');
      assert.equal(await store.attachReconciledMolliePaymentReference(orderId,paymentId,null),true);
      assert.equal(await store.markProviderOrderPaid(orderId,'mollie',paymentId,1200,'EUR'),true);
      for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(orderId,status,managerId),true);
      const originalStock=await stock();
      const paymentPath='/v2/payments/'+paymentId,refundPath=paymentPath+'/refunds';
      const refunds=new Map(),calls=[];
      let refunded=0,expectedAmount=0,expectedIntentId='';
      const eur=cents=>({currency:'EUR',value:(cents/100).toFixed(2)});
      globalThis.fetch=async(url,init)=>{
        const u=new URL(String(url));
        assert.equal(u.origin,'https://api.mollie.com');
        assert.equal(init.headers.Authorization,'Bearer '+apiKey);
        calls.push({method:init.method,path:u.pathname});
        if(init.method==='GET'&&u.pathname===paymentPath)return json({resource:'payment',id:paymentId,mode:'test',status:'paid',method,...(card?{details:{cardLabel:label}}:{}),
          metadata:{shopEasyOrderId:String(orderId),shopEasyCheckoutKey:buildMollieIdempotencyKey(clientToken)},amount:eur(1200),amountRefunded:eur(refunded),amountRemaining:eur(1200-refunded)});
        if(init.method==='POST'&&u.pathname===refundPath){
          const body=JSON.parse(init.body);
          assert.deepEqual(body.amount,eur(expectedAmount));
          assert.equal(body.metadata.shopEasyOrderId,String(orderId));
          assert.equal(body.metadata.shopEasyRefundKey,buildMollieRefundIdempotencyKey(expectedIntentId));
          assert.equal(init.headers['Idempotency-Key'],body.metadata.shopEasyRefundKey);
          assert.ok(refunded+expectedAmount<=1200);
          const id='re_'+slug+'Refund'+index+'part'+refunds.size;
          const response={resource:'refund',id,mode:'test',status:'pending',paymentId,amount:body.amount,metadata:body.metadata};
          refunds.set(id,response);
          return json(response,201);
        }
        if(init.method==='GET'&&u.pathname.startsWith(refundPath+'/')){
          const response=refunds.get(u.pathname.slice(refundPath.length+1));assert.ok(response);
          return json(response);
        }
        throw Error('unexpected '+label+' refund provider call');
      };
      for(const [part,amountCents] of amounts.entries()){
        expectedAmount=amountCents;
        expectedIntentId=idPrefix+'-7bf4-4ba2-832a-1e4e74c269'+index+part;
        const {intent}=await prepareMollieRefundIntent({intentId:expectedIntentId,orderId,managerId,amountCents,apiKey});
        const opts={intentId:intent.id,managerId,apiKey,testRefundEnabled:true};
        const before=calls.length;
        const submitted=await submitPreparedMollieTestRefund(opts);
        assert.equal(submitted.status,'pending');
        assert.deepEqual(calls.slice(before),[{method:'GET',path:paymentPath},{method:'POST',path:refundPath}]);
        const response=refunds.get(submitted.refundId);assert.ok(response);
        response.status='refunded';refunded+=amountCents;
        const reconciled=await reconcileMollieTestRefund(opts);
        assert.equal(reconciled.intent.status,'refunded');
        const durable=await getMollieRefundIntent({intentId:intent.id,managerId});
        assert.equal(durable.status,'refunded');
        assert.equal(durable.amountCents,amountCents);
        assert.equal(durable.refundId,submitted.refundId);
        const terminalCalls=calls.length;
        assert.equal((await reconcileMollieTestRefund(opts)).intent.status,'refunded');
        assert.equal(calls.length,terminalCalls);
        assert.equal((await store.getOrder(orderId)).status,'completed');
        assert.deepEqual(await stock(),originalStock,'refund confirmation does not restock a shipped order');
      }
      assert.equal(refunded,1200);
      assert.equal(calls.filter(call=>call.method==='POST').length,amounts.length);
      await assert.rejects(()=>prepareMollieRefundIntent({intentId:overPrefix+'-7bf4-4ba2-832a-1e4e74c2691'+index,orderId,managerId,amountCents:1,apiKey}),/REFUND_EXCEEDS_REMAINING/);
      assert.deepEqual(await stock(),originalStock);
    }
    assert.deepEqual(await stock(),[1,0]);
  }finally{globalThis.fetch=original;}
}
