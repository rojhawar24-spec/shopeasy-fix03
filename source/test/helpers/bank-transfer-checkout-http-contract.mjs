import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {once} from 'node:events';

export async function verifyBankTransferCheckoutHttp(store,run){
  // The actual Express app uses either local SQLite or the disposable
  // PostgreSQL staging adapter. Never target a hosted deployment or bank.
  assert.equal(process.env.NODE_ENV,'test');
  assert.ok(!process.env.VERCEL&&!process.env.MOLLIE_API_KEY);
  assert.ok(process.env.SHOP_DB_BACKEND==='postgres-staging'||(process.env.SHOPEASY_TEST_ROOT&&process.env.DATABASE_URL?.startsWith('file:')));
  const originalFetch=globalThis.fetch;
  const previous={...process.env};
  let server;
  try{
    Object.assign(process.env,{CLOUDFLARE_WORKER:'0',RATE_LIMIT_BACKEND:'memory-single-instance',TRUST_PROXY:'0',BASE_URL:'https://bank-checkout-fixture.example.invalid'});
    for(const key of ['RESEND_API_KEY','EMAIL_FROM','MANAGER_EMAIL','MANAGER_PASSWORD'])delete process.env[key];
    globalThis.fetch=async()=>{throw new Error('BANK_CHECKOUT_EXTERNAL_NETWORK_FORBIDDEN');};
    const policy='Fictional checkout contract policy for disposable integration tests only.';
    await store.setSettings(Object.entries({
      store_name:'Bank Checkout Fixture',support_email:'bank-checkout@example.invalid',business_phone:'+32412345678',enterprise_number:'0123456789',legal_name:'Bank Checkout Fixture',
      business_address:'Fixture street 1, Brussels',privacy_policy:policy,terms_policy:policy,shipping_policy:policy,returns_policy:policy,prices_include_tax:'1',
      currency:'EUR',delivery_countries:'Belgium',market_setup_mode:'standard',currency_price_review_required:'0',shipping_fee_cents:'0',shipping_zone_rules:'',tax_rules:'',
      payment_mode:'cash_on_delivery',payment_provider:'none',bank_transfer_enabled:'0',bank_transfer_bank_name:'Fixture Bank',bank_transfer_account_holder:'Original Fixture Beneficiary',
      bank_transfer_account:'BE68539007547034',bank_transfer_bic:'GEBABEBB',bank_transfer_instructions:'Use the order reference.'
    }));
    const item=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Bank checkout HTTP fixture','bank-checkout-http-fixture','BANK-CHECKOUT-HTTP-FIXTURE',1200,5,1]);
    const productId=item.lastInsertRowid;
    const managerId=await store.createUser('bank-checkout-manager@example.invalid','synthetic-hash','manager','Fixture Manager');
    const customerId=await store.createUser('bank-checkout-customer@example.invalid','synthetic-hash','customer','Fixture Customer');
    await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[managerId]);
    const actor=async(userId=null,cart=false)=>{
      const sid=await store.createSession(userId),csrf=crypto.randomBytes(24).toString('base64url');
      await store.setSessionCsrf(sid,csrf);
      if(cart)await store.saveSessionCart(sid,[{productId,quantity:1}]);
      const keys=await store.getSessionCheckoutCredentials(sid);
      return {sid,csrf,keys,cookie:'sid='+sid};
    };
    const guest=await actor(null,true),manager=await actor(managerId),customer=await actor(customerId),otherGuest=await actor();
    const {default:app}=await import('../../src/server.js');
    server=app.listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    async function request(route,who,{fields=null,extraCookie='',duplicateReference=null}={}){
      const headers={cookie:who.cookie+(extraCookie?'; '+extraCookie:'')};
      let body;
      if(fields){
        headers['content-type']='application/x-www-form-urlencoded';
        body=new URLSearchParams({_csrf:who.csrf,...fields});
        if(duplicateReference!==null)body.append('bankReference',duplicateReference);
      }
      const response=await originalFetch(base+route,{method:fields?'POST':'GET',headers,body,redirect:'manual',signal:AbortSignal.timeout(15000)});
      return {status:response.status,html:await response.text(),location:response.headers.get('location')};
    }
    const checkoutFields=(who,email)=>({idempotencyKey:who.keys.checkout_idempotency_key,guestAccessToken:who.keys.checkout_guest_token,
      paymentMethod:'bank_transfer',customerEmail:email,customerPhone:'+32412345678',shippingName:'Fixture Buyer',shippingAddress:'Fixture street 1',shippingCity:'Brussels',
      shippingPostalCode:'1000',shippingCountry:'Belgium',termsAccepted:'on'});
    const stock=async()=>{const p=await store.getProductById(productId);return [Number(p.stock),Number(p.reserved_stock)];};
    const firstFields=checkoutFields(guest,'bank-checkout-buyer@example.invalid');
    const disabled=await request('/checkout',guest);
    assert.equal(disabled.status,200);
    assert.doesNotMatch(disabled.html,/name="paymentMethod" value="bank_transfer"/);
    assert.equal((await request('/checkout',guest,{fields:firstFields})).status,400);
    assert.equal(await store.getOrderByClientToken(firstFields.idempotencyKey),undefined);
    assert.deepEqual(await stock(),[5,0]);
    await store.setSetting('bank_transfer_enabled','1');
    const enabled=await request('/checkout',guest);
    assert.equal(enabled.status,200);
    assert.match(enabled.html,/name="paymentMethod" value="bank_transfer"/);
    const checkedOut=await request('/checkout',guest,{fields:firstFields});
    assert.equal(checkedOut.status,303);
    assert.match(checkedOut.location,/^\/checkout\/success\?order=\d+$/);
    const id=Number(checkedOut.location.split('=').pop());
    const originalOrder=await store.getOrder(id);
    assert.equal(originalOrder.status,'pending');
    assert.equal(originalOrder.payment_provider,'bank_transfer');
    assert.equal(Number(originalOrder.total_cents),1200);
    assert.deepEqual(await stock(),[5,1]);
    assert.deepEqual(JSON.parse((await store.getSession(guest.sid)).cart_json),[]);
    const proof='guest_order_'+id+'='+guest.keys.checkout_guest_token;
    assert.equal((await request(checkedOut.location,otherGuest)).status,404);
    const own=await request(checkedOut.location,guest,{extraCookie:proof});
    assert.equal(own.status,200);
    assert.match(own.html,/Original Fixture Beneficiary/);
    assert.match(own.html,new RegExp('SHOP-'+id));
    // Changing settings must not rewrite the payment instructions on an order.
    await store.setSettings([['bank_transfer_account_holder','Updated Fixture Beneficiary'],['bank_transfer_account','GB82WEST12345698765432'],['bank_transfer_bic','NWBKGB2L']]);
    const historic=await request(checkedOut.location,guest,{extraCookie:proof});
    assert.match(historic.html,/Original Fixture Beneficiary/);
    assert.doesNotMatch(historic.html,/Updated Fixture Beneficiary/);
    assert.equal((await store.getOrder(id)).payment_instructions_snapshot,originalOrder.payment_instructions_snapshot);
    const post=(who,fields,extra={})=>request('/admin/orders/confirm-bank-transfer',who,{fields:{id:String(id),receivedAmount:'12.00',bankReference:'BANK-HTTP-01',confirmReceived:'on',...fields},...extra});
    assert.equal((await post(customer,{})).status,403);
    assert.equal((await post(manager,{_csrf:'wrong'})).status,403);
    for(const fields of [{receivedAmount:'11.99'},{receivedAmount:'12.01'},{confirmReceived:''},{bankReference:'A'.repeat(101)},{bankReference:'BANK\tHTTP-01'}]){
      assert.match((await post(manager,fields)).location,/statusError=bank-transfer/);
    }
    assert.match((await post(manager,{}, {duplicateReference:'BANK-HTTP-02'})).location,/statusError=bank-transfer/);
    assert.equal((await store.getOrder(id)).status,'pending');
    assert.deepEqual(await stock(),[5,1]);
    assert.match((await request('/admin/orders/status',manager,{fields:{id:String(id),status:'processing'}})).location,/statusError=order/);
    assert.equal((await post(manager,{bankReference:' bank http-01 '})).location,'/admin/orders/'+id);
    assert.equal((await store.getOrder(id)).payment_reference,'bank_transfer:BANKHTTP-01');
    assert.equal((await store.getOrder(id)).status,'paid');
    assert.match((await post(manager,{})).location,/statusError=bank-transfer/);
    assert.equal((await store.listOrderStatusHistory(id)).filter(event=>event.to_status==='paid').length,1);
    const second=await actor(null,true),secondFields=checkoutFields(second,'bank-checkout-second@example.invalid');
    const secondCheckout=await request('/checkout',second,{fields:secondFields});
    assert.equal(secondCheckout.status,303);
    const secondId=Number(secondCheckout.location.split('=').pop());
    assert.ok(secondId>0&&secondId!==id);
    const secondOrder=await store.getOrder(secondId);
    assert.equal(JSON.parse(secondOrder.payment_instructions_snapshot).accountHolder,'Updated Fixture Beneficiary');
    assert.match((await post(manager,{id:String(secondId),bankReference:'BANKHTTP-01'})).location,/statusError=bank-transfer/);
    assert.equal((await store.getOrder(secondId)).status,'pending');
    assert.deepEqual(await stock(),[5,2]);
    for(const status of ['processing','shipped','completed']){
      const response=await request('/admin/orders/status',manager,{fields:{id:String(id),status}});
      assert.equal(response.location,'/admin/orders/'+id);
      assert.equal((await store.getOrder(id)).status,status);
    }
    assert.deepEqual(await stock(),[4,1]);
    assert.equal((await request('/admin/orders/status',manager,{fields:{id:String(secondId),status:'cancelled'}})).location,'/admin/orders/'+secondId);
    assert.equal((await store.getOrder(secondId)).status,'cancelled');
    assert.deepEqual(await stock(),[4,0]);
  }finally{
    if(server){server.closeAllConnections();if(server.listening)await new Promise(resolve=>server.close(resolve));}
    globalThis.fetch=originalFetch;
    for(const key of Object.keys(process.env))if(!Object.hasOwn(previous,key))delete process.env[key];
    Object.assign(process.env,previous);
  }
}
