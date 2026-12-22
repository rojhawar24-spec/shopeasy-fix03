import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {buildMollieCheckoutPlan,buildMollieIdempotencyKey,buildMollieCredentialFingerprint} from '../src/services/payment-providers.js';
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

function localFixture(){
  const directory=mkdtempSync(join(tmpdir(),'bancontact-evidence-'));
  const filename=join(directory,'test.sqlite');
  const db=new DatabaseSync(filename);
  const token='bancontact-test-checkout-fixture-token';
  const plan=buildMollieCheckoutPlan({currency:'EUR',totalMinorUnits:1234,baseUrl:'https://test-shop.example.com',bancontactEnabled:true});
  db.exec("CREATE TABLE orders(id INTEGER PRIMARY KEY,status TEXT,payment_provider TEXT,payment_reference TEXT,payment_credential_fingerprint TEXT,client_token TEXT,currency TEXT,total_cents INTEGER,payment_instructions_snapshot TEXT,reservation_expires_at TEXT); CREATE TABLE order_status_history(id INTEGER PRIMARY KEY,order_id INTEGER,from_status TEXT,to_status TEXT,actor_type TEXT,note TEXT)");
  db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?)').run(41,'paid','mollie',options.paymentId,buildMollieCredentialFingerprint(options.apiKey),token,'EUR',1234,JSON.stringify(plan),null);
  db.exec("INSERT INTO order_status_history VALUES(1,41,'pending','paid','system','Payment confirmed by Mollie API')");
  db.close();
  return {directory,filename,token,plan,payload:{...response,metadata:{shopEasyOrderId:'41',shopEasyCheckoutKey:buildMollieIdempotencyKey(token)}}};
}
function writeFixture(filename,sql,...params){
  const db=new DatabaseSync(filename);
  try{db.prepare(sql).run(...params);}finally{db.close();}
}

test('Bancontact local evidence links an existing SQLite order and exact checkout proof without changing the database',async()=>{
  const f=localFixture(),original=globalThis.fetch;
  try{
    const before=readFileSync(f.filename);
    let calls=0;
    globalThis.fetch=async(url,init)=>{calls++;assert.equal(init.method,'GET');return json(f.payload);};
    const result=await verifyBancontactTestPayment({...options,sqlitePath:f.filename});
    assert.equal(result.storefrontEvidence,'local-order-transition-verified');
    assert.equal(calls,1);
    assert.deepEqual(readFileSync(f.filename),before);
    assert.ok(!JSON.stringify(result).includes(f.token));
    assert.ok(!JSON.stringify(result).includes(f.filename));
    globalThis.fetch=async()=>json({...f.payload,metadata:{...f.payload.metadata,shopEasyCheckoutKey:'b'.repeat(64)}});
    await assert.rejects(()=>verifyBancontactTestPayment({...options,sqlitePath:f.filename}),/BANCONTACT_LOCAL_ORDER_MISMATCH/);
    const missing=join(f.directory,'missing.sqlite');
    await assert.rejects(()=>verifyBancontactTestPayment({...options,sqlitePath:missing}));
    assert.equal(existsSync(missing),false);
  }finally{globalThis.fetch=original;rmSync(f.directory,{recursive:true,force:true});}
});

test('Bancontact local evidence fails closed on wrong credential, plan, amount, order status and duplicate paid history before any GET',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  try{
    globalThis.fetch=async()=>{calls++;throw Error('network must not be reached');};
    const changes=[
      ["UPDATE orders SET payment_credential_fingerprint=?",['0'.repeat(64)]],
      ["UPDATE orders SET payment_reference=?",['tr_other']],
      ["UPDATE orders SET payment_instructions_snapshot=?",['']],
      ["UPDATE orders SET total_cents=?", [1235]],
      ["UPDATE orders SET status=?",['pending']],
      ["UPDATE orders SET reservation_expires_at=?",['2099-01-01']],
      ["INSERT INTO order_status_history VALUES(2,41,'pending','paid','system','Payment confirmed by Mollie API')",[]],
      ["UPDATE order_status_history SET note=?",['Unverified manual update']]
    ];
    for(const [sql,params] of changes){
      const f=localFixture();
      try{
        writeFixture(f.filename,sql,...params);
        await assert.rejects(()=>verifyBancontactTestPayment({...options,sqlitePath:f.filename}),/BANCONTACT_LOCAL_(?:ORDER|TRANSITION)_MISMATCH/);
      }finally{rmSync(f.directory,{recursive:true,force:true});}
    }
    await assert.rejects(()=>verifyBancontactTestPayment({...options,sqlitePath:'https://example.test/test.sqlite'}),/BANCONTACT_LOCAL_DATABASE_REQUIRED/);
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});

test('failed or canceled Bancontact local evidence requires one provider cancellation and no paid transition',async()=>{
  const f=localFixture(),original=globalThis.fetch;
  try{
    writeFixture(f.filename,"UPDATE orders SET status='cancelled'");
    writeFixture(f.filename,"UPDATE order_status_history SET to_status='cancelled',note='Provider payment not completed: failed'");
    globalThis.fetch=async()=>json({...f.payload,status:'failed'});
    assert.equal((await verifyBancontactTestPayment({...options,status:'failed',sqlitePath:f.filename})).storefrontEvidence,'local-order-transition-verified');
    writeFixture(f.filename,"UPDATE order_status_history SET actor_type='manager'");
    await assert.rejects(()=>verifyBancontactTestPayment({...options,status:'failed',sqlitePath:f.filename}),/BANCONTACT_LOCAL_TRANSITION_MISMATCH/);
  }finally{globalThis.fetch=original;rmSync(f.directory,{recursive:true,force:true});}
});
