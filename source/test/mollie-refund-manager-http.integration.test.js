import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {once} from 'node:events';
import {buildMollieCredentialFingerprint,buildMollieRefundIdempotencyKey} from '../src/services/payment-providers.js';

test('Manager refund interface is isolated, authorized, CSRF protected, order scoped and requires confirmation; recovery cannot POST',async t=>{
  assert.equal(process.env.NODE_ENV,'test');
  assert.ok(process.env.SHOPEASY_TEST_ROOT&&process.env.DATABASE_URL?.startsWith('file:'));
  assert.ok(!process.env.VERCEL&&!process.env.SHOP_DB_BACKEND);
  Object.assign(process.env,{CLOUDFLARE_WORKER:'0',RATE_LIMIT_BACKEND:'memory-single-instance',TRUST_PROXY:'0',BASE_URL:'https://refund-ui-fixture.example.test',MOLLIE_API_KEY:'test_refundUiFixture',MOLLIE_REFUND_TEST_UI_ENABLED:'true'});
  const apiKey=process.env.MOLLIE_API_KEY,fingerprint=buildMollieCredentialFingerprint(apiKey);
  const store=await import('../src/db.js');
  const {run,db}=await import('../src/database.js');
  const {getMollieRefundIntent}=await import('../src/services/mollie-refund-ledger.js');
  const original=globalThis.fetch;
  let server;
  t.after(async()=>{
    globalThis.fetch=original;
    if(server){server.closeAllConnections();if(server.listening)await new Promise(resolve=>server.close(resolve));}
    await db.close();
  });
  const actor=async(role,enrolled=false)=>{
    const id=await store.createUser(role+'-'+crypto.randomUUID()+'@example.invalid','fixture-hash',role,'Synthetic Refund UI');
    if(enrolled)await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[id]);
    const sid=await store.createSession(id),csrf=crypto.randomBytes(24).toString('base64url');
    await store.setSessionCsrf(sid,csrf);return {id,sid,csrf};
  };
  const manager=await actor('manager',true),customer=await actor('customer'),admin=await actor('admin'),unenrolled=await actor('manager');
  const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Refund UI fixture','refund-ui-fixture','REFUND-UI-FIXTURE',1200,5,1]);
  async function create(n,provider='mollie'){
    const result=await store.createOrderAtomic({userId:null,email:'refund-ui-buyer-'+n+'@example.invalid',customerPhone:'+32412345678',items:[{productId:product.lastInsertRowid,quantity:1}],
      shipping:{name:'Fixture',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:provider,paymentCredentialFingerprint:provider==='mollie'?fingerprint:'',
      clientToken:'refund-ui-checkout-fixture-token-'+n,termsAcceptedAt:new Date().toISOString()});
    const id=result.orderId;
    if(provider==='mollie'){
      const paymentId='tr_refundUi'+n;
      assert.equal(await store.attachReconciledMolliePaymentReference(id,paymentId,null),true);
      assert.equal(await store.markProviderOrderPaid(id,'mollie',paymentId,1200,'EUR'),true);
      for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(id,status,manager.id),true);
    }
    return id;
  }
  const id=await create(1),otherId=await create(2),cod=await create(3,'cash_on_delivery');
  const calls=[],refunds=new Map();
  let outage=true;
  const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
  globalThis.fetch=async(url,init)=>{
    const u=new URL(String(url));assert.equal(u.origin,'https://api.mollie.com');assert.equal(init.headers.Authorization,'Bearer '+apiKey);
    calls.push({method:init.method,path:u.pathname});
    assert.ok(u.pathname.startsWith('/v2/payments/tr_refundUi1'));
    if(init.method==='GET'&&u.pathname==='/v2/payments/tr_refundUi1')return json({resource:'payment',id:'tr_refundUi1',mode:'test',status:'paid',metadata:{shopEasyOrderId:String(id)},amount:{currency:'EUR',value:'12.00'},amountRefunded:{currency:'EUR',value:'0.00'},amountRemaining:{currency:'EUR',value:'12.00'}});
    if(init.method==='POST'&&u.pathname.endsWith('/refunds')){
      const body=JSON.parse(init.body);
      const ref='re_refundUi'+(refunds.size+1);
      const refund={resource:'refund',id:ref,mode:'test',paymentId:'tr_refundUi1',amount:body.amount,status:'pending',metadata:body.metadata};
      refunds.set(ref,refund);
      if(outage)throw Error('fixture accepted refund then lost response');
      return json(refund,201);
    }
    if(init.method==='GET'&&u.pathname.endsWith('/refunds'))return json({count:refunds.size,_embedded:{refunds:[...refunds.values()]},_links:{next:null}});
    if(init.method==='GET'&&u.pathname.includes('/refunds/')){const refund=refunds.get(u.pathname.split('/').pop());assert.ok(refund);return json(refund);}
    throw Error('unexpected network request');
  };
  const {default:app}=await import('../src/server.js');
  server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const route=orderId=>'/admin/orders/'+orderId;
  async function request(orderId,who,fields=null){
    const headers=who?{cookie:'sid='+who.sid}:{};
    if(fields)headers['content-type']='application/x-www-form-urlencoded';
    const response=await original(base+route(orderId)+(fields?'/test-refund':''),{method:fields?'POST':'GET',headers,body:fields?new URLSearchParams({_csrf:who?.csrf||'',...fields}):undefined,redirect:'manual',signal:AbortSignal.timeout(10000)});
    return {status:response.status,html:await response.text(),location:response.headers.get('location')};
  }
  const initial=await request(id,manager);
  assert.equal(initial.status,200);
  assert.match(initial.html,/Mollie test refunds/);
  assert.match(initial.html,/name="amount" value="12\.00"/);
  assert.doesNotMatch(initial.html,new RegExp(apiKey+'|'+fingerprint));
  const intentId=initial.html.match(/name="intentId" value="([a-f0-9-]{36})"/)?.[1];assert.ok(intentId);
  const read=()=>getMollieRefundIntent({intentId,managerId:manager.id});
  const fields={action:'prepare',intentId,amount:'4.00'};
  assert.equal((await request(id,customer,fields)).status,403);
  assert.equal((await request(id,admin,fields)).status,403);
  assert.equal((await request(id,unenrolled,fields)).status,303);
  assert.equal((await request(id,manager,{...fields,_csrf:'wrong'})).status,403);
  process.env.MOLLIE_REFUND_TEST_UI_ENABLED='false';
  assert.doesNotMatch((await request(id,manager)).html,/id="manager-test-refund"/);
  assert.equal((await request(id,manager,fields)).status,404);
  process.env.MOLLIE_REFUND_TEST_UI_ENABLED='true';
  assert.doesNotMatch((await request(cod,manager)).html,/id="manager-test-refund"/);
  assert.equal((await request(cod,manager,fields)).status,404);
  assert.match((await request(id,manager,{...fields,amount:'12.01'})).location,/refundTest=error/);
  assert.equal(await read(),null);
  assert.equal(calls.length,0);
  assert.match((await request(id,manager,fields)).location,/refundTest=prepared/);
  assert.match((await request(id,manager,fields)).location,/refundTest=prepared/);
  assert.equal((await read()).status,'prepared');
  assert.equal((await read()).amountCents,400);
  const review=await request(id,manager);
  assert.match(review.html,/Submit test refund once/);
  assert.match(review.html,/name="confirmRefund" value="yes" required/);
  assert.doesNotMatch(review.html,/Prepare test refund<\/button>/);
  assert.match((await request(otherId,manager,{action:'submit',intentId,confirmRefund:'yes'})).location,/refundTest=error/);
  assert.match((await request(id,manager,{action:'submit',intentId})).location,/refundTest=error/);
  assert.match((await request(id,manager,{action:'recover',intentId})).location,/refundTest=error/);
  assert.equal(calls.length,0);
  assert.match((await request(id,manager,{action:'submit',intentId,confirmRefund:'yes',amount:'1200.00'})).location,/refundTest=error/);
  assert.equal((await read()).status,'reconciliation_required');
  assert.equal(refunds.get('re_refundUi1').amount.value,'4.00');
  assert.equal(refunds.get('re_refundUi1').metadata.shopEasyRefundKey,buildMollieRefundIdempotencyKey(intentId));
  assert.equal(calls.filter(c=>c.method==='POST').length,1);
  assert.match((await request(id,manager,{action:'submit',intentId,confirmRefund:'yes'})).location,/refundTest=error/);
  const uncertain=await request(id,manager);
  assert.match(uncertain.html,/Check existing refund status/);
  assert.doesNotMatch(uncertain.html,/Submit test refund once<\/button>/);
  refunds.get('re_refundUi1').status='refunded';
  assert.match((await request(id,manager,{action:'recover',intentId})).location,/refundTest=reconciled/);
  assert.equal((await read()).status,'refunded');
  assert.equal(calls.filter(c=>c.method==='POST').length,1);
  const remaining=await request(id,manager);
  assert.match(remaining.html,/name="amount" value="8\.00"/);
  const fullRemainingId=remaining.html.match(/name="intentId" value="([a-f0-9-]{36})"/)?.[1];assert.ok(fullRemainingId);
  assert.match((await request(id,manager,{action:'prepare',intentId:fullRemainingId,amount:'8.00'})).location,/refundTest=prepared/);
  outage=false;
  assert.match((await request(id,manager,{action:'submit',intentId:fullRemainingId,confirmRefund:'yes'})).location,/refundTest=submitted/);
  assert.equal(refunds.get('re_refundUi2').amount.value,'8.00');
  refunds.get('re_refundUi2').status='refunded';
  assert.match((await request(id,manager,{action:'recover',intentId:fullRemainingId})).location,/refundTest=reconciled/);
  assert.equal(calls.filter(c=>c.method==='POST').length,2);
  assert.doesNotMatch((await request(id,manager)).html,/Prepare test refund<\/button>/);
  assert.equal((await store.getOrder(id)).status,'completed');
  assert.equal(Number((await store.getProductById(product.lastInsertRowid)).stock),3);
});
