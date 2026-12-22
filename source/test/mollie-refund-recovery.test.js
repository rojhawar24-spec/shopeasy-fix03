import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMollieCredentialFingerprint,buildMollieRefundIdempotencyKey,findMollieRefundForIntent} from '../src/services/payment-providers.js';
const apiKey='test_refundRecoveryFixture',credentialFingerprint=buildMollieCredentialFingerprint(apiKey);
const order={id:41,status:'completed',payment_provider:'mollie',payment_reference:'tr_recoveryFixture',currency:'EUR',total_cents:1200,payment_credential_fingerprint:credentialFingerprint};
const intent={id:'b70a43bf-7bf4-4ba2-832a-1e4e74c26910',orderId:41,paymentId:order.payment_reference,currency:'EUR',amountCents:400,credentialFingerprint};
const key=buildMollieRefundIdempotencyKey(intent.id);
const path='/v2/payments/tr_recoveryFixture/refunds',root='https://api.mollie.com'+path;
const refund=(id='re_matching',overrides={})=>({resource:'refund',id,mode:'test',paymentId:intent.paymentId,amount:{currency:'EUR',value:'4.00'},status:'pending',metadata:{shopEasyRefundKey:key,shopEasyOrderId:'41'},...overrides});
const unrelated=refund('re_other',{metadata:{external:'manual'}});
const page=(rows,next=null)=>({count:rows.length,_embedded:{refunds:rows},_links:{next}});
const next={href:root+'?from=re_cursor&limit=25'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const recover=()=>findMollieRefundForIntent({order,intent,apiKey,nodeEnv:'test'});

test('recovery searches all bounded pages, ignores unrelated refunds and re-verifies the matched ID with GET only',async()=>{
  const original=globalThis.fetch,calls=[];
  try{
    globalThis.fetch=async(url,init)=>{
      const u=new URL(String(url));calls.push(u);
      assert.equal(init.method,'GET');assert.equal(init.headers.Authorization,'Bearer '+apiKey);
      if(u.pathname===path+'/re_matching')return json(refund('re_matching',{status:'refunded'}));
      assert.equal(u.pathname,path);assert.equal(u.searchParams.get('limit'),'25');
      if(!u.searchParams.has('from'))return json(page([unrelated],next));
      assert.equal(u.searchParams.get('from'),'re_cursor');
      return json(page([refund()]));
    };
    const result=await recover();
    assert.equal(result.id,'re_matching');assert.equal(result.completed,true);assert.equal(result.status,'refunded');
    assert.equal(calls.length,3);
  }finally{globalThis.fetch=original;}
});

test('no match is inconclusive; duplicate or mismatched checkout proof and invalid pages fail closed',async()=>{
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async()=>json(page([unrelated]));
    assert.equal(await recover(),null);
    const cases=[
      [page([refund(),refund('re_duplicate')]),/REFUND_RECOVERY_AMBIGUOUS/],
      [page([refund('re_wrong',{amount:{currency:'EUR',value:'4.01'}})]),/REFUND_PROVIDER_RESPONSE_INVALID/],
      [page([refund('re_wrong',{metadata:{shopEasyRefundKey:key,shopEasyOrderId:'42'}})]),/REFUND_PROVIDER_RESPONSE_INVALID/],
      [page([refund('re_wrong',{mode:'live'})]),/PAYMENT_PROVIDER_MODE_MISMATCH/],
      [page([refund('re_wrong',{paymentId:'tr_other'})]),/REFUND_RECOVERY_PAGE_INVALID/],
      [{...page([unrelated]),count:0},/REFUND_RECOVERY_PAGE_INVALID/],
      [page([unrelated,unrelated]),/REFUND_RECOVERY_PAGE_INVALID/],
      [{count:0,_embedded:{refunds:[]}},/REFUND_RECOVERY_PAGE_INVALID/]
    ];
    for(const [fixture,error] of cases){
      globalThis.fetch=async()=>json(fixture);
      await assert.rejects(recover,error);
    }
    let calls=0;
    globalThis.fetch=async()=>{calls++;return calls===1?json(page([refund()])):json(refund('re_other'));};
    await assert.rejects(recover,/REFUND_PROVIDER_RESPONSE_INVALID/);
    assert.equal(calls,2);
  }finally{globalThis.fetch=original;}
});

test('pagination cannot redirect credentials, change the payment, inject queries or loop indefinitely',async()=>{
  const original=globalThis.fetch;
  try{
    for(const href of ['https://evil.example.test'+path+'?from=re_cursor&limit=25',root.replace('tr_recoveryFixture','tr_other')+'?from=re_cursor&limit=25',root+'?from=re_cursor&limit=25&testmode=true',root+'?from=re_cursor&from=re_other&limit=25',root+'?from=re_cursor&limit=250','https://user@api.mollie.com'+path+'?from=re_cursor&limit=25']){
      let calls=0;globalThis.fetch=async()=>{calls++;return json(page([unrelated],{href}));};
      await assert.rejects(recover,/REFUND_RECOVERY_PAGE_INVALID/);assert.equal(calls,1);
    }
    let calls=0;
    globalThis.fetch=async()=>json(page([refund('re_unrelated'+(++calls),{metadata:null})],next));
    await assert.rejects(recover,/REFUND_RECOVERY_PAGE_INVALID/);assert.equal(calls,2);
    calls=0;
    globalThis.fetch=async()=>{calls++;return json(page([refund('re_unrelated'+calls,{metadata:null})],{href:root+'?from=re_cursor'+calls+'&limit=25'}));};
    await assert.rejects(recover,/REFUND_RECOVERY_PAGE_LIMIT/);assert.equal(calls,10);
  }finally{globalThis.fetch=original;}
});

test('credential change and provider outage never cause a recovery POST',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  try{
    globalThis.fetch=async(url,init)=>{calls++;assert.equal(init.method,'GET');return json({},503);};
    await assert.rejects(()=>findMollieRefundForIntent({order,intent,apiKey:'test_otherFixture',nodeEnv:'test'}),/REFUND_CREDENTIAL_CHANGED/);
    assert.equal(calls,0);
    await assert.rejects(recover,/PAYMENT_PROVIDER_UNAVAILABLE/);assert.equal(calls,1);
  }finally{globalThis.fetch=original;}
});
