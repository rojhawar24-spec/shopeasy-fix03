import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {once as eventOnce} from 'node:events';
import {buildMollieCredentialFingerprint,buildMollieIdempotencyKey,parseMollieCheckoutPlan} from '../../src/services/payment-providers.js';

// Real Express routes + real disposable database, with every Mollie network
// call intercepted. The hosted deployment/payment feature gates are unchanged.
export async function verifyMollieCheckoutHttp(store,run){
  assert.equal(process.env.NODE_ENV,'test');
  assert.ok(!process.env.VERCEL&&!process.env.MOLLIE_API_KEY);
  assert.ok(process.env.SHOP_DB_BACKEND==='postgres-staging'||(process.env.SHOPEASY_TEST_ROOT&&process.env.DATABASE_URL?.startsWith('file:')));
  const previous={...process.env},originalFetch=globalThis.fetch;
  let server;
  try{
    const apiKey='test_mollieCheckoutHttpFixture',origin='https://mollie-checkout-fixture.example.invalid';
    Object.assign(process.env,{CLOUDFLARE_WORKER:'0',RATE_LIMIT_BACKEND:'memory-single-instance',TRUST_PROXY:'0',BASE_URL:origin,MOLLIE_API_KEY:apiKey,
      MOLLIE_TEST_CHECKOUT_ENABLED:'false',MOLLIE_BANCONTACT_ENABLED:'true',MOLLIE_LIVE_CHECKOUT_APPROVED:'false'});
    for(const key of ['RESEND_API_KEY','EMAIL_FROM','MANAGER_EMAIL','MANAGER_PASSWORD'])delete process.env[key];
    const policy='Fictional checkout contract policy for disposable integration tests only.';
    await store.setSettings(Object.entries({
      store_name:'Mollie Checkout Fixture',support_email:'mollie-checkout@example.invalid',business_phone:'+32412345678',enterprise_number:'0123456789',legal_name:'Mollie Checkout Fixture',
      business_address:'Fixture street 1, Brussels',privacy_policy:policy,terms_policy:policy,shipping_policy:policy,returns_policy:policy,prices_include_tax:'1',
      currency:'EUR',delivery_countries:'Belgium',market_setup_mode:'standard',currency_price_review_required:'0',shipping_fee_cents:'0',shipping_zone_rules:'',tax_rules:'',
      payment_mode:'cash_and_card',payment_provider:'mollie',payment_merchant_country:'BE',bank_transfer_enabled:'0',feature_gift_cards_enabled:'0'
    }));
    const item=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Mollie checkout HTTP fixture','mollie-checkout-http-fixture','MOLLIE-CHECKOUT-HTTP-FIXTURE',1200,5,1]);
    const productId=item.lastInsertRowid;
    const managerId=await store.createUser('mollie-checkout-http-manager@example.invalid','synthetic-hash','manager','Fixture Manager');
    await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[managerId]);
    const actor=async(userId=null,cart=false)=>{
      const sid=await store.createSession(userId),csrf=crypto.randomBytes(24).toString('base64url');
      await store.setSessionCsrf(sid,csrf);
      if(cart)await store.saveSessionCart(sid,[{productId,quantity:1}]);
      return {sid,csrf,keys:await store.getSessionCheckoutCredentials(sid),cookie:'sid='+sid};
    };
    const first=await actor(null,true),manager=await actor(managerId),stranger=await actor();
    const calls=[],payments=new Map();
    let methodAvailability='both',preflightToken=first.keys.checkout_idempotency_key;
    const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
    globalThis.fetch=async(url,init)=>{
      const u=new URL(String(url));
      assert.equal(u.origin,'https://api.mollie.com');
      assert.equal(init.headers.Authorization,'Bearer '+process.env.MOLLIE_API_KEY);
      assert.equal(init.redirect,'error');
      calls.push({method:init.method,path:u.pathname});
      if(init.method==='GET'&&u.pathname==='/v2/methods'){
        assert.deepEqual(Object.fromEntries(u.searchParams),{resource:'payments',sequenceType:'oneoff','amount[value]':'12.00','amount[currency]':'EUR'});
        assert.equal(await store.getOrderByClientToken(preflightToken),undefined,'preflight must precede order reservation');
        if(methodAvailability==='outage')return json({},503);
        const methodIds=methodAvailability==='missing-card'?['bancontact']:['creditcard',...(methodAvailability==='both'?['bancontact']:[])];
        const methods=methodIds.map(id=>({resource:'method',id,status:'activated',minimumAmount:{currency:'EUR',value:'0.02'},maximumAmount:null}));
        return json({count:methods.length,_embedded:{methods}});
      }
      if(init.method==='POST'&&u.pathname==='/v2/payments'){
        const body=JSON.parse(init.body),orderId=Number(body.metadata.shopEasyOrderId);
        const order=await store.getOrder(orderId);
        assert.equal(order.status,'pending');
        assert.equal(order.payment_provider,'mollie');
        assert.equal(order.payment_credential_fingerprint,buildMollieCredentialFingerprint(apiKey));
        assert.equal(body.metadata.shopEasyCheckoutKey,buildMollieIdempotencyKey(order.client_token));
        assert.equal(init.headers['Idempotency-Key'],body.metadata.shopEasyCheckoutKey);
        const plan=parseMollieCheckoutPlan(order.payment_instructions_snapshot,'EUR',1200);
        assert.ok(plan,'the immutable plan must be persisted before the provider POST');
        assert.equal(plan.baseUrl,origin);
        assert.deepEqual(body.amount,{currency:'EUR',value:'12.00'});
        assert.deepEqual(Object.keys(body).sort(),['amount','cancelUrl','description','locale','metadata','method','redirectUrl','webhookUrl'].sort(),'the hosted provider request must not contain browser-supplied card details');
        assert.deepEqual(body.method,plan.method==='creditcard_bancontact'?['creditcard','bancontact']:'creditcard');
        assert.equal(body.redirectUrl,origin+'/checkout/success?order='+orderId+'&payment=return');
        assert.equal(body.webhookUrl,origin+'/payments/mollie/webhook');
        const id='tr_httpCheckout'+orderId;
        assert.ok(!payments.has(id),'a checkout must not create another payment for the same order');
        const payment={resource:'payment',id,mode:'test',status:'open',method:null,metadata:body.metadata,amount:body.amount,
          _links:{checkout:{href:'https://checkout.mollie.com/fixture-'+orderId}}};
        payments.set(id,payment);
        return json(payment,201);
      }
      if(init.method==='GET'&&u.pathname.startsWith('/v2/payments/')){
        const payment=payments.get(u.pathname.split('/').pop());assert.ok(payment);
        return json(payment);
      }
      throw Error('unexpected provider call');
    };
    const {default:app}=await import('../../src/server.js');
    server=app.listen(0,'127.0.0.1');await eventOnce(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    async function request(route,who,{fields=null,extraCookie=''}={}){
      const headers=who?{cookie:who.cookie+(extraCookie?'; '+extraCookie:'')}:{};
      if(fields)headers['content-type']='application/x-www-form-urlencoded';
      const response=await originalFetch(base+route,{method:fields?'POST':'GET',headers,body:fields?new URLSearchParams({_csrf:who?.csrf||'',...fields}):undefined,redirect:'manual',signal:AbortSignal.timeout(15000)});
      return {status:response.status,html:await response.text(),location:response.headers.get('location')};
    }
    const fields=(who,n)=>({idempotencyKey:who.keys.checkout_idempotency_key,guestAccessToken:who.keys.checkout_guest_token,
      paymentMethod:'card',customerEmail:'mollie-checkout-buyer-'+n+'@example.invalid',customerPhone:'+32412345678',shippingName:'Fixture Buyer',
      shippingAddress:'Fixture street 1',shippingCity:'Brussels',shippingPostalCode:'1000',shippingCountry:'Belgium',termsAccepted:'on'});
    const stock=async()=>{const p=await store.getProductById(productId);return [Number(p.stock),Number(p.reserved_stock)];};
    const webhook=id=>request('/payments/mollie/webhook',null,{fields:{id}});
    const manage=(id,status)=>request('/admin/orders/status',manager,{fields:{id:String(id),status}});
    const firstFields=fields(first,1);
    assert.doesNotMatch((await request('/checkout',first)).html,/name="paymentMethod" value="card"/);
    assert.equal((await request('/checkout',first,{fields:firstFields})).status,400);
    assert.equal(calls.length,0);
    assert.deepEqual(await stock(),[5,0]);
    assert.equal(await store.getOrderByClientToken(firstFields.idempotencyKey),undefined);
    process.env.MOLLIE_TEST_CHECKOUT_ENABLED='true';
    const checkout=await request('/checkout',first);
    assert.equal(checkout.status,200);assert.match(checkout.html,/name="paymentMethod" value="card"/);
    assert.match(checkout.html,/Bancontact/);
    for(const scenario of ['missing','missing-card','outage']){
      methodAvailability=scenario;
      const blocked=await request('/checkout',first,{fields:firstFields});
      assert.equal(blocked.status,503);
      assert.match(blocked.html,/No new order or payment was started/);
      assert.equal(await store.getOrderByClientToken(firstFields.idempotencyKey),undefined);
      assert.deepEqual(await stock(),[5,0]);
      const retained=JSON.parse((await store.getSession(first.sid)).cart_json);
      assert.equal(retained.length,1);assert.equal(Number(retained[0].productId),productId);
      assert.equal(calls.filter(call=>call.method==='POST').length,0);
    }
    methodAvailability='both';
    const start=await request('/checkout',first,{fields:firstFields});
    assert.equal(start.status,303);
    const order=await store.getOrderByClientToken(firstFields.idempotencyKey);
    const id=Number(order.id),reference='tr_httpCheckout'+id,payment=payments.get(reference);
    assert.ok(payment);
    assert.equal(start.location,payment._links.checkout.href);
    const pending=await store.getOrder(id);
    assert.equal(pending.payment_reference,reference);
    assert.equal(pending.status,'pending');
    assert.equal(parseMollieCheckoutPlan(pending.payment_instructions_snapshot,'EUR',1200).method,'creditcard_bancontact');
    assert.deepEqual(await stock(),[5,1]);
    assert.deepEqual(JSON.parse((await store.getSession(first.sid)).cart_json),[]);
    const success='/checkout/success?order='+id+'&payment=paid',proof='guest_order_'+id+'='+first.keys.checkout_guest_token;
    const priorCalls=calls.length;
    assert.equal((await request(success,stranger)).status,404);
    assert.equal(calls.length,priorCalls);
    assert.equal((await request(success,first,{extraCookie:proof})).status,200);
    assert.equal((await store.getOrder(id)).status,'pending','customer query string is not proof of payment');
    const metadata=payment.metadata;
    payment.status='paid';payment.method='bancontact';
    payment.metadata={shopEasyOrderId:String(id)};
    assert.equal((await webhook(reference)).status,200);
    assert.equal((await store.getOrder(id)).status,'pending','a bound current payment still needs its checkout proof');
    payment.metadata=metadata;payment.amount={currency:'EUR',value:['12.00']};
    assert.equal((await webhook(reference)).status,200);
    assert.equal((await store.getOrder(id)).status,'pending','an array amount must not settle an order');
    payment.amount={currency:'EUR',value:'12.00'};payment.status=['paid'];
    assert.equal((await webhook(reference)).status,503);
    assert.equal((await store.getOrder(id)).status,'pending');
    payment.status='paid';
    payment.amountRefunded={currency:'EUR',value:'0.00'};
    // Even a well-formed paid response under a different credential is not
    // sufficient to settle or reconcile this original payment.
    process.env.MOLLIE_API_KEY='test_rotatedCheckoutFixture';
    assert.equal((await webhook(reference)).status,503);
    assert.equal((await store.getOrder(id)).status,'pending');
    assert.equal((await request(success,first,{extraCookie:proof})).status,200);
    assert.equal((await store.getOrder(id)).status,'pending');
    const reconcile=await request('/admin/orders/reconcile-mollie-payment',manager,{fields:{id:String(id),paymentId:reference}});
    assert.match(reconcile.location,/statusError=mollie-reconcile/);
    assert.equal((await store.getOrder(id)).status,'pending');
    process.env.MOLLIE_API_KEY=apiKey;
    assert.equal((await webhook(reference)).status,200);
    assert.equal((await webhook(reference)).status,200);
    assert.equal((await store.getOrder(id)).status,'paid');
    process.env.MOLLIE_API_KEY='test_rotatedCheckoutFixture';
    assert.match((await manage(id,'processing')).location,/statusError=mollie-financials/);
    const refreshed=await request('/admin/orders/refresh-mollie-financials',manager,{fields:{id:String(id)}});
    assert.match(refreshed.location,/statusError=mollie-financials/);
    assert.equal((await store.getOrder(id)).status,'paid');
    process.env.MOLLIE_API_KEY=apiKey;
    assert.equal((await store.listOrderStatusHistory(id)).filter(event=>event.to_status==='paid').length,1);
    assert.deepEqual(await stock(),[5,1]);
    for(const status of ['processing','shipped','completed']){
      assert.equal((await manage(id,status)).location,'/admin/orders/'+id);
      assert.equal((await store.getOrder(id)).status,status);
    }
    assert.deepEqual(await stock(),[4,0]);

    // Exercise each terminal unsuccessful Bancontact state through real HTTP
    // routes and the same isolated SQLite/PostgreSQL contract, not just the
    // provider adapter or a direct database transition.
    for(const [index,terminalStatus] of ['failed','canceled','expired'].entries()){
      const buyer=await actor(null,true),buyerFields=fields(buyer,4+index);
      preflightToken=buyerFields.idempotencyKey;
      const before=calls.length;
      const started=await request('/checkout',buyer,{fields:buyerFields});
      assert.equal(started.status,303);
      assert.deepEqual(calls.slice(before),[
        {method:'GET',path:'/v2/methods'},{method:'POST',path:'/v2/payments'}
      ],'each new Bancontact checkout must verify availability before creating its payment');
      const order=await store.getOrderByClientToken(buyerFields.idempotencyKey);
      assert.equal(order.status,'pending');
      assert.equal(parseMollieCheckoutPlan(order.payment_instructions_snapshot,'EUR',1200).method,'creditcard_bancontact');
      const payment=payments.get(order.payment_reference);
      assert.ok(payment);
      assert.equal(started.location,payment._links.checkout.href);
      assert.deepEqual(await stock(),[4,1]);
      // An unfinished payment may never release stock or be marked paid.
      payment.method='bancontact';
      payment.status='pending';
      assert.equal((await webhook(payment.id)).status,200);
      assert.equal((await store.getOrder(order.id)).status,'pending');
      assert.deepEqual(await stock(),[4,1]);
      payment.status=terminalStatus;
      assert.equal((await webhook(payment.id)).status,200);
      assert.equal((await webhook(payment.id)).status,200);
      const cancelled=await store.getOrder(order.id);
      assert.equal(cancelled.status,'cancelled');
      assert.equal(cancelled.payment_reference,payment.id);
      assert.equal(cancelled.reservation_expires_at,null);
      const history=await store.listOrderStatusHistory(order.id);
      assert.equal(history.filter(event=>event.to_status==='paid').length,0);
      const cancellations=history.filter(event=>event.to_status==='cancelled');
      assert.equal(cancellations.length,1,'duplicate terminal callbacks must not cancel twice');
      assert.equal(cancellations[0].from_status,'pending');
      assert.equal(cancellations[0].actor_type,'system');
      assert.match(cancellations[0].note,new RegExp('^Provider payment not completed: .*'+terminalStatus+'$'));
      assert.deepEqual(await stock(),[4,0],'terminal callbacks must release only their own reservation');
    }
    process.env.MOLLIE_BANCONTACT_ENABLED='false';
    const second=await actor(null,true),secondFields=fields(second,2);
    preflightToken=secondFields.idempotencyKey;
    assert.equal((await request('/checkout',second,{fields:secondFields})).status,303);
    const secondId=Number((await store.getOrderByClientToken(secondFields.idempotencyKey)).id);
    const secondOrder=await store.getOrder(secondId),secondPayment=payments.get(secondOrder.payment_reference);
    assert.equal(parseMollieCheckoutPlan(secondOrder.payment_instructions_snapshot,'EUR',1200).method,'creditcard');
    secondPayment.status='failed';secondPayment.method='creditcard';secondPayment.details={cardLabel:'Visa',failureReason:'authentication_failed'};
    assert.equal((await webhook(secondPayment.id)).status,200);
    assert.equal((await store.getOrder(secondId)).status,'cancelled');
    assert.equal((await webhook(secondPayment.id)).status,200);
    assert.equal((await store.listOrderStatusHistory(secondId)).filter(event=>event.to_status==='cancelled').length,1);
    assert.deepEqual(await stock(),[4,0]);
    const third=await actor(null,true),thirdFields=fields(third,3);
    preflightToken=thirdFields.idempotencyKey;
    assert.equal((await request('/checkout',third,{fields:thirdFields})).status,303);
    const thirdId=Number((await store.getOrderByClientToken(thirdFields.idempotencyKey)).id);
    const thirdOrder=await store.getOrder(thirdId),thirdPayment=payments.get(thirdOrder.payment_reference);
    // Visa is a card brand, never a separate Mollie Payments API method.
    thirdPayment.details={cardLabel:'Visa',cardSecurity:'3dsecure'};
    thirdPayment.status='paid';thirdPayment.method='visa';
    assert.equal((await webhook(thirdPayment.id)).status,200);
    assert.equal((await store.getOrder(thirdId)).status,'pending','brand names cannot replace the verified creditcard method');
    thirdPayment.status='authorized';thirdPayment.method='creditcard';
    assert.equal((await webhook(thirdPayment.id)).status,200);
    assert.equal((await store.getOrder(thirdId)).status,'pending','authorization is not a captured/paid transaction');
    assert.deepEqual(await stock(),[4,1]);
    thirdPayment.status='paid';
    assert.equal((await webhook(thirdPayment.id)).status,200);
    assert.equal((await store.getOrder(thirdId)).status,'paid');
    thirdPayment.amountChargedBack={currency:'EUR',value:'12.00'};
    assert.match((await manage(thirdId,'processing')).location,/statusError=mollie-fulfilment/);
    assert.equal((await store.getOrder(thirdId)).status,'paid');
    assert.equal(Number((await store.getOrder(thirdId)).provider_amount_charged_back_cents),1200);
    assert.deepEqual(await stock(),[4,1]);
    // Separate Visa cancellation/expiry and successful fulfilment fixtures.
    // These are synthetic provider observations, not real issuer authentication.
    for(const [index,finalStatus] of ['canceled','expired','paid'].entries()){
      const buyer=await actor(null,true),buyerFields=fields(buyer,7+index);
      preflightToken=buyerFields.idempotencyKey;
      const before=calls.length;
      const started=await request('/checkout',buyer,{fields:buyerFields});
      assert.equal(started.status,303);
      assert.deepEqual(calls.slice(before),[{method:'GET',path:'/v2/methods'},{method:'POST',path:'/v2/payments'}]);
      const order=await store.getOrderByClientToken(buyerFields.idempotencyKey);
      assert.equal(order.status,'pending');
      assert.equal(parseMollieCheckoutPlan(order.payment_instructions_snapshot,'EUR',1200).method,'creditcard');
      const payment=payments.get(order.payment_reference);assert.ok(payment);
      assert.equal(started.location,payment._links.checkout.href);
      assert.deepEqual(await stock(),[4,2]);
      payment.method='creditcard';payment.details={cardLabel:'Visa',cardSecurity:'3dsecure'};
      payment.status='pending';
      assert.equal((await webhook(payment.id)).status,200);
      assert.equal((await store.getOrder(order.id)).status,'pending');
      assert.deepEqual(await stock(),[4,2]);
      payment.status=finalStatus;
      assert.equal((await webhook(payment.id)).status,200);
      assert.equal((await webhook(payment.id)).status,200);
      const expected=finalStatus==='paid'?'paid':'cancelled';
      assert.equal((await store.getOrder(order.id)).status,expected);
      const history=await store.listOrderStatusHistory(order.id);
      assert.equal(history.filter(event=>event.to_status===expected).length,1);
      assert.equal(history.filter(event=>event.to_status===(expected==='paid'?'cancelled':'paid')).length,0);
      if(finalStatus==='paid'){
        assert.deepEqual(await stock(),[4,2]);
        for(const status of ['processing','shipped','completed']){
          assert.equal((await manage(order.id,status)).location,'/admin/orders/'+order.id);
          assert.equal((await store.getOrder(order.id)).status,status);
        }
        assert.deepEqual(await stock(),[3,1]);
      }else{
        assert.equal((await store.getOrder(order.id)).reservation_expires_at,null);
        assert.deepEqual(await stock(),[4,1]);
      }
    }
    // Mastercard uses the same hosted creditcard method as Visa. Exercise
    // separate synthetic payment observations without handling card numbers.
    for(const [index,finalStatus] of ['failed','canceled','expired','paid'].entries()){
      const buyer=await actor(null,true),buyerFields=fields(buyer,10+index);
      preflightToken=buyerFields.idempotencyKey;
      const before=calls.length;
      const started=await request('/checkout',buyer,{fields:buyerFields});
      assert.equal(started.status,303);
      assert.deepEqual(calls.slice(before),[{method:'GET',path:'/v2/methods'},{method:'POST',path:'/v2/payments'}]);
      const order=await store.getOrderByClientToken(buyerFields.idempotencyKey);
      assert.equal(order.status,'pending');
      assert.equal(parseMollieCheckoutPlan(order.payment_instructions_snapshot,'EUR',1200).method,'creditcard');
      const payment=payments.get(order.payment_reference);assert.ok(payment);
      assert.equal(started.location,payment._links.checkout.href);
      assert.deepEqual(await stock(),[3,2]);
      payment.method='creditcard';payment.details={cardLabel:'Mastercard',cardSecurity:'3dsecure'};
      payment.status='pending';
      assert.equal((await webhook(payment.id)).status,200);
      assert.equal((await store.getOrder(order.id)).status,'pending');
      payment.status='authorized';
      assert.equal((await webhook(payment.id)).status,200);
      assert.equal((await store.getOrder(order.id)).status,'pending');
      assert.deepEqual(await stock(),[3,2]);
      if(finalStatus==='paid'){
        // A brand name, incorrect currency, or altered amount is not proof.
        payment.status='paid';payment.method='mastercard';
        assert.equal((await webhook(payment.id)).status,200);
        assert.equal((await store.getOrder(order.id)).status,'pending');
        payment.method='creditcard';
        const exactAmount=payment.amount;
        payment.amount={currency:'EUR',value:'11.99'};
        assert.equal((await webhook(payment.id)).status,200);
        assert.equal((await store.getOrder(order.id)).status,'pending');
        payment.amount={currency:'USD',value:'12.00'};
        assert.equal((await webhook(payment.id)).status,200);
        assert.equal((await store.getOrder(order.id)).status,'pending');
        payment.amount=exactAmount;
        assert.deepEqual(await stock(),[3,2]);
      }
      payment.status=finalStatus;
      assert.equal((await webhook(payment.id)).status,200);
      assert.equal((await webhook(payment.id)).status,200);
      const expected=finalStatus==='paid'?'paid':'cancelled';
      assert.equal((await store.getOrder(order.id)).status,expected);
      const history=await store.listOrderStatusHistory(order.id);
      assert.equal(history.filter(event=>event.to_status===expected).length,1);
      assert.equal(history.filter(event=>event.to_status===(expected==='paid'?'cancelled':'paid')).length,0);
      if(finalStatus==='paid'){
        assert.deepEqual(await stock(),[3,2]);
        for(const status of ['processing','shipped','completed']){
          assert.equal((await manage(order.id,status)).location,'/admin/orders/'+order.id);
          assert.equal((await store.getOrder(order.id)).status,status);
        }
        assert.deepEqual(await stock(),[2,1]);
      }else{
        assert.equal((await store.getOrder(order.id)).reservation_expires_at,null);
        assert.deepEqual(await stock(),[3,1]);
      }
    }
    assert.equal(calls.filter(call=>call.method==='POST').length,13);
    assert.equal(calls.filter(call=>call.path==='/v2/methods').length,17,'display, three refused submissions and all thirteen new card orders check availability');
  }finally{
    if(server){server.closeAllConnections();if(server.listening)await new Promise(resolve=>server.close(resolve));}
    globalThis.fetch=originalFetch;
    for(const key of Object.keys(process.env))if(!Object.hasOwn(previous,key))delete process.env[key];
    Object.assign(process.env,previous);
  }
}
