import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyBancontactTestPayment,main} from '../scripts/verify-bancontact-test.mjs';

const options={apiKey:'test_bancontactEvidenceFixture',orderId:'41',paymentId:'tr_bancontactEvidence',amount:'12.34',status:'paid'};
const response={resource:'payment',id:options.paymentId,mode:'test',method:'bancontact',status:'paid',amount:{currency:'EUR',value:'12.34'},metadata:{shopEasyOrderId:'41',shopEasyCheckoutKey:'a'.repeat(64)}};
const json=body=>new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});

test('Bancontact evidence performs exactly one GET and returns only safe test payment facts',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  try{
    globalThis.fetch=async(url,init)=>{
      calls++;
      assert.equal(String(url),'https://api.mollie.com/v2/payments/tr_bancontactEvidence');
      assert.equal(init.method,'GET');
      assert.equal(init.redirect,'error');
      assert.equal(init.headers.Authorization,'Bearer '+options.apiKey);
      assert.equal(init.body,undefined);
      return json(response);
    };
    assert.deepEqual(await verifyBancontactTestPayment(options),{mode:'test',method:'bancontact',status:'paid',currency:'EUR',amountCents:1234,providerEvidence:'verified',storefrontEvidence:'requires-separate-verification'});
    assert.equal(calls,1);
  }finally{globalThis.fetch=original;}
});

test('Bancontact evidence rejects live credentials and invalid arguments before any network call',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  try{
    globalThis.fetch=async()=>{calls++;throw Error('unexpected network call');};
    for(const apiKey of [undefined,'','live_fixture','test_','test_bad key']){
      await assert.rejects(()=>verifyBancontactTestPayment({...options,apiKey}),/BANCONTACT_TEST_KEY_REQUIRED/);
    }
    for(const bad of [{orderId:'0'},{orderId:41},{paymentId:['tr_bancontactEvidence']},{paymentId:'tr_'+'a'.repeat(78)},{amount:'12.340'},{amount:'0.00'},{status:'open'}]){
      await assert.rejects(()=>verifyBancontactTestPayment({...options,...bad}),/BANCONTACT_EVIDENCE_INPUT_INVALID/);
    }
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});

test('Bancontact evidence requires exact payment type, mode, method, amount, order proof and status',async()=>{
  const original=globalThis.fetch;
  try{
    for(const bad of [{resource:'refund'},{mode:'live'},{method:'creditcard'},{method:null},{status:'pending'},{amount:{currency:'USD',value:'12.34'}},{amount:{currency:'EUR',value:'12.35'}},{amount:{currency:'EUR',value:12.34}},{metadata:{shopEasyOrderId:'42',shopEasyCheckoutKey:'a'.repeat(64)}},{metadata:{shopEasyOrderId:'41'}}]){
      globalThis.fetch=async()=>json({...response,...bad});
      await assert.rejects(()=>verifyBancontactTestPayment(options),/BANCONTACT_EVIDENCE_MISMATCH|PAYMENT_PROVIDER_MODE_MISMATCH/);
    }
    for(const status of ['failed','canceled','expired']){
      globalThis.fetch=async()=>json({...response,status});
      assert.equal((await verifyBancontactTestPayment({...options,status})).status,status);
    }
  }finally{globalThis.fetch=original;}
});

test('Bancontact CLI failure never logs a secret, raw provider error or a success claim',async()=>{
  const original=globalThis.fetch,log=console.log,error=console.error;
  const output=[];
  try{
    globalThis.fetch=async()=>{throw Error('sensitive fixture '+options.apiKey);};
    console.log=(...values)=>output.push(values.join(' '));
    console.error=(...values)=>output.push(values.join(' '));
    assert.equal(await main([],{}),2);
    assert.equal(await main([options.orderId,options.paymentId,options.amount,options.status],{MOLLIE_API_KEY:options.apiKey}),1);
    assert.ok(!output.join('\n').includes(options.apiKey));
    assert.ok(!output.join('\n').includes('sensitive fixture'));
    assert.ok(!output.join('\n').includes('"providerEvidence":"verified"'));
  }finally{globalThis.fetch=original;console.log=log;console.error=error;}
});
