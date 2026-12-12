import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {buildMollieIdempotencyKey,buildMollieCredentialFingerprint,buildMollieCheckoutPlan} from '../src/services/payment-providers.js';

test('HTTP webhook verifies provider proof, rejects malformed and cross-order events, and handles replays and outages',async t=>{
  assert.equal(process.env.NODE_ENV,'test');
  assert.ok(process.env.SHOPEASY_TEST_ROOT&&process.env.DATABASE_URL?.startsWith('file:'));
  assert.ok(!process.env.VERCEL&&!process.env.SHOP_DB_BACKEND);
  process.env.BASE_URL='https://webhook-fixture.example.test';
  process.env.TRUST_PROXY='0';
  process.env.RATE_LIMIT_BACKEND='memory-single-instance';
  process.env.MOLLIE_API_KEY='test_webhookFixtureOnly';
  const {db,run}=await import('../src/database.js');
  const store=await import('../src/db.js');
  const {default:app}=await import('../src/server.js');
  const originalFetch=globalThis.fetch;
  const responses=new Map();
  let requests=0;
  // No external network. The browser request itself uses the saved loopback fetch.
  globalThis.fetch=async(url,init)=>{
    requests++;
    assert.equal(init.method,'GET');
    assert.equal(init.headers.Authorization,'Bearer '+process.env.MOLLIE_API_KEY);
    const address=new URL(String(url));
    assert.equal(address.origin,'https://api.mollie.com');
    const fixture=responses.get(address.pathname.split('/').pop());
    assert.ok(fixture,'unexpected payment lookup');
    return new Response(JSON.stringify(fixture.body),{status:fixture.status||200,headers:{'content-type':'application/json'}});
  };
  const server=createServer(app);
  t.after(async()=>{
    globalThis.fetch=originalFetch;
    server.closeAllConnections();
    if(server.listening)await new Promise(resolve=>server.close(resolve));
    await db.close();
  });
  const result=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Webhook fixture','webhook-fixture','WEBHOOK-FIXTURE',1234,5,1]);
  const productId=result.lastInsertRowid;
  const create=token=>store.createOrderAtomic({userId:null,email:'webhook-buyer@example.invalid',customerPhone:'+32412345678',items:[{productId,quantity:1}],
    shipping:{name:'Fixture',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'mollie',
    paymentCredentialFingerprint:buildMollieCredentialFingerprint(process.env.MOLLIE_API_KEY),mollieCheckoutPlan:buildMollieCheckoutPlan({currency:'EUR',totalMinorUnits:1234,baseUrl:process.env.BASE_URL,bancontactEnabled:true}),clientToken:token,termsAcceptedAt:new Date().toISOString()});
  const firstToken='webhook-fixture-first-order-token',secondToken='webhook-fixture-second-order-token';
  const first=await create(firstToken),second=await create(secondToken);
  const payment=(id,order,token,status='paid')=>({id,mode:'test',status,method:'bancontact',metadata:{shopEasyOrderId:String(order.orderId),shopEasyCheckoutKey:buildMollieIdempotencyKey(token)},amount:{currency:'EUR',value:'12.34'},_links:{checkout:{href:'https://checkout.mollie.com/fixture'}}});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const endpoint='http://127.0.0.1:'+server.address().port+'/payments/mollie/webhook';
  const post=async body=>{
    const response=await originalFetch(endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body,redirect:'manual',signal:AbortSignal.timeout(10000)});
    await response.arrayBuffer();
    return response.status;
  };
  const event=id=>post(new URLSearchParams({id}));
  const stock=async()=>{const p=await store.getProductById(productId);return [Number(p.stock),Number(p.reserved_stock)];};
  for(const body of ['id=invalid','id=tr_valid&id=tr_other','id=tr_'+ 'a'.repeat(78)])assert.equal(await post(body),400);
  assert.equal(requests,0);
  assert.deepEqual(await stock(),[5,2]);
  const id='tr_webhookFirst',wrong='tr_webhookWrong',secondId='tr_webhookSecond';
  responses.set(wrong,{body:payment(wrong,first,secondToken)});
  assert.equal(await event(wrong),200);
  assert.equal((await store.getOrder(first.orderId)).status,'pending');
  assert.ok(!(await store.getOrder(first.orderId)).payment_reference);
  responses.set(wrong,{body:{...payment(wrong,first,firstToken),method:'paypal'}});
  assert.equal(await event(wrong),200);
  assert.ok(!(await store.getOrder(first.orderId)).payment_reference);
  responses.set(id,{body:payment(id,first,firstToken),status:503});
  assert.equal(await event(id),503);
  assert.equal((await store.getOrder(first.orderId)).status,'pending');
  responses.set(id,{body:payment(id,first,firstToken)});
  process.env.MOLLIE_API_KEY='test_rotatedWebhookFixture';
  assert.equal(await event(id),503);
  assert.equal((await store.getOrder(first.orderId)).status,'pending');
  assert.ok(!(await store.getOrder(first.orderId)).payment_reference);
  process.env.MOLLIE_API_KEY='test_webhookFixtureOnly';
  assert.equal(await event(id),200);
  assert.equal((await store.getOrder(first.orderId)).status,'paid');
  assert.equal((await store.getOrder(first.orderId)).payment_reference,id);
  assert.equal(await event(id),200);
  assert.equal((await store.listOrderStatusHistory(first.orderId)).filter(row=>row.to_status==='paid').length,1);
  assert.deepEqual(await stock(),[5,2]);
  responses.set(secondId,{body:{...payment(secondId,second,secondToken),amount:{currency:'USD',value:'12.34'}}});
  assert.equal(await event(secondId),200);
  assert.equal((await store.getOrder(second.orderId)).status,'pending');
  responses.set(secondId,{body:payment(secondId,second,secondToken,'failed')});
  assert.equal(await event(secondId),200);
  assert.equal((await store.getOrder(second.orderId)).status,'cancelled');
  assert.equal(await event(secondId),200);
  assert.deepEqual(await stock(),[5,1]);
});
