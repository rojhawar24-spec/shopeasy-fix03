import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMollieRefundIdempotencyKey,createMollieTestRefund,getMollieRefund,buildMollieCredentialFingerprint} from '../src/services/payment-providers.js';

const key='test_refundFixture';
const fingerprint=buildMollieCredentialFingerprint(key);
const order={id:41,status:'completed',payment_provider:'mollie',payment_reference:'tr_refundFixture',currency:'EUR',total_cents:1234,provider_amount_refunded_cents:0,provider_amount_charged_back_cents:0,payment_credential_fingerprint:fingerprint};
const intent=(amountCents=1234)=>({id:'c80a43bf-7bf4-4ba2-832a-1e4e74c26918',orderId:41,paymentId:order.payment_reference,currency:'EUR',amountCents,credentialFingerprint:fingerprint,firstAttemptAtMs:Date.now()-1000});
const payment=(overrides={})=>({resource:'payment',id:order.payment_reference,mode:'test',status:'paid',metadata:{shopEasyOrderId:'41'},amount:{currency:'EUR',value:'12.34'},amountRefunded:{currency:'EUR',value:'0.00'},amountRemaining:{currency:'EUR',value:'12.34'},...overrides});
const refund=(i,status='pending',overrides={})=>({resource:'refund',id:'re_refundFixture',mode:'test',paymentId:i.paymentId,amount:{currency:i.currency,value:(i.amountCents/100).toFixed(2)},status,metadata:{shopEasyRefundKey:buildMollieRefundIdempotencyKey(i.id),shopEasyOrderId:String(i.orderId)},...overrides});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const opts=i=>({order,intent:i,apiKey:key,nodeEnv:'test',testRefundEnabled:true});

test('full and partial test refunds send exact minor units with an opaque stable refund key',async()=>{
  const original=globalThis.fetch;
  try{
    for(const amount of [1234,1,333]){
      const i=intent(amount),calls=[];
      globalThis.fetch=async(url,init)=>{calls.push({url:String(url),init});return init.method==='GET'?json(payment()):json(refund(i,'pending'),201);};
      const result=await createMollieTestRefund(opts(i));
      assert.equal(result.amountCents,amount);
      assert.equal(result.completed,false);
      assert.equal(result.terminal,false);
      assert.equal(calls.length,2);
      assert.equal(calls[0].url,'https://api.mollie.com/v2/payments/tr_refundFixture');
      assert.equal(calls[1].url,calls[0].url+'/refunds');
      const body=JSON.parse(calls[1].init.body),idempotency=calls[1].init.headers['Idempotency-Key'];
      assert.equal(idempotency,buildMollieRefundIdempotencyKey(i.id));
      assert.equal(body.metadata.shopEasyRefundKey,idempotency);
      assert.notEqual(idempotency,i.id);
      assert.deepEqual(body.amount,{currency:'EUR',value:(amount/100).toFixed(2)});
      assert.equal(calls[1].init.redirect,'error');
    }
    assert.throws(()=>buildMollieRefundIdempotencyKey('not-a-uuid'),/REFUND_INTENT_INVALID/);
  }finally{globalThis.fetch=original;}
});

test('refund POST is blocked outside explicit test mode, on expired intents or changed order details',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw Error('network must not be reached');};
  try{
    const i=intent();
    await assert.rejects(()=>createMollieTestRefund({...opts(i),nodeEnv:'production',apiKey:'live_fixture'}),/REFUND_TEST_MODE_REQUIRED/);
    await assert.rejects(()=>createMollieTestRefund({...opts(i),testRefundEnabled:false}),/REFUND_TEST_MODE_REQUIRED/);
    await assert.rejects(()=>createMollieTestRefund({...opts(i),apiKey:'live_fixture'}),/PAYMENT_PROVIDER_NOT_CONFIGURED/);
    await assert.rejects(()=>createMollieTestRefund(opts({...i,firstAttemptAtMs:Date.now()-51*60*1000})),/REFUND_RECONCILIATION_REQUIRED/);
    await assert.rejects(()=>createMollieTestRefund(opts({...i,firstAttemptAtMs:Date.now()+10000})),/REFUND_RECONCILIATION_REQUIRED/);
    for(const bad of [{amountCents:1235},{amountCents:0},{amountCents:1.5},{currency:'USD'},{paymentId:'tr_other'},{orderId:42}]){
      await assert.rejects(()=>createMollieTestRefund(opts({...i,...bad})),/REFUND_INTENT_INVALID/);
    }
    await assert.rejects(()=>createMollieTestRefund({...opts(i),order:{...order,status:'pending'}}),/REFUND_ORDER_NOT_PAID/);
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});

test('provider preflight rejects chargebacks, unverified balances, wrong orders and excessive remaining refunds without a POST',async()=>{
  const original=globalThis.fetch;
  let posts=0;
  try{
    const cases=[
      [payment({amountRemaining:{currency:'EUR',value:'5.00'}}),/REFUND_EXCEEDS_REMAINING/],
      [payment({amountRefunded:{currency:'EUR',value:'8.00'}}),/REFUND_EXCEEDS_REMAINING/],
      [payment({amountChargedBack:{currency:'EUR',value:'0.01'}}),/REFUND_PROVIDER_BALANCE_UNVERIFIED/],
      [payment({amountRemaining:null}),/REFUND_PROVIDER_BALANCE_UNVERIFIED/],
      [payment({amountRefunded:null}),/REFUND_PROVIDER_BALANCE_UNVERIFIED/],
      [payment({amountRemaining:{currency:'USD',value:'12.34'}}),/REFUND_PROVIDER_BALANCE_UNVERIFIED/],
      [payment({status:'authorized'}),/REFUND_PAYMENT_NOT_VERIFIED/],
      [payment({metadata:{shopEasyOrderId:'42'}}),/REFUND_PAYMENT_NOT_VERIFIED/]
    ];
    for(const [fixture,error] of cases){
      globalThis.fetch=async(url,init)=>{if(init.method==='POST')posts++;return json(fixture);};
      await assert.rejects(()=>createMollieTestRefund(opts(intent())),error);
    }
    globalThis.fetch=async(url,init)=>{if(init.method==='POST')posts++;return json(payment());};
    await assert.rejects(()=>createMollieTestRefund({...opts(intent()),order:{...order,provider_amount_refunded_cents:1}}),/REFUND_EXCEEDS_REMAINING/);
    assert.equal(posts,0);
  }finally{globalThis.fetch=original;}
});

test('refund lookup distinguishes provider statuses and validates the exact refund identity, currency, amount and metadata',async()=>{
  const original=globalThis.fetch;
  const i=intent(333),lookup={order,intent:i,refundId:'re_refundFixture',apiKey:key,nodeEnv:'test'};
  try{
    for(const status of ['queued','pending','processing','refunded','failed','canceled']){
      globalThis.fetch=async(url,init)=>{
        assert.equal(String(url),'https://api.mollie.com/v2/payments/tr_refundFixture/refunds/re_refundFixture');
        assert.equal(init.method,'GET');return json(refund(i,status));
      };
      const result=await getMollieRefund(lookup);
      assert.equal(result.completed,status==='refunded');
      assert.equal(result.terminal,['refunded','failed','canceled'].includes(status));
    }
    for(const bad of [{id:'re_other'},{paymentId:'tr_other'},{amount:{currency:'USD',value:'3.33'}},{amount:{currency:'EUR',value:'3.34'}},{status:'paid'},{metadata:{}},{resource:'payment'}]){
      globalThis.fetch=async()=>json(refund(i,'refunded',bad));
      await assert.rejects(()=>getMollieRefund(lookup),/REFUND_PROVIDER_RESPONSE_INVALID/);
    }
    globalThis.fetch=async()=>json(refund(i,'refunded',{mode:'live'}));
    await assert.rejects(()=>getMollieRefund(lookup),/PAYMENT_PROVIDER_MODE_MISMATCH/);
    await assert.rejects(()=>getMollieRefund({...lookup,refundId:'https://example.test/'}),/REFUND_REFERENCE_INVALID/);
  }finally{globalThis.fetch=original;}
});

test('uncertain refund POST is never automatically repeated and provider response must match the request',async()=>{
  const original=globalThis.fetch;
  let posts=0;
  const i=intent(333);
  try{
    globalThis.fetch=async(url,init)=>{
      if(init.method==='GET')return json(payment());
      posts++;throw Error('connection lost after possible acceptance');
    };
    await assert.rejects(()=>createMollieTestRefund(opts(i)),/PAYMENT_PROVIDER_UNAVAILABLE/);
    assert.equal(posts,1);
    globalThis.fetch=async(url,init)=>init.method==='GET'?json(payment()):json(refund(i,'pending',{metadata:{}}),201);
    await assert.rejects(()=>createMollieTestRefund(opts(i)),/REFUND_PROVIDER_RESPONSE_INVALID/);
  }finally{globalThis.fetch=original;}
});

test('a refund cannot use a different credential than its durable intent and original payment',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw Error('network must not be reached');};
  try{
    const i=intent(100);
    await assert.rejects(()=>createMollieTestRefund({...opts(i),apiKey:'test_rotatedFixture'}),/REFUND_CREDENTIAL_CHANGED/);
    await assert.rejects(()=>getMollieRefund({order,intent:i,refundId:'re_refundFixture',apiKey:'test_rotatedFixture',nodeEnv:'test'}),/REFUND_CREDENTIAL_CHANGED/);
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});
