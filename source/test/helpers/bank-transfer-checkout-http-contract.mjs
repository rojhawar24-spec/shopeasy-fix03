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
  await verifyGiftCardCheckoutHttp(store,run);
}

// Real HTTP requests against a disposable store, with no external provider.
// A fresh Express instance gives this fixture its own genuine rate-limit window;
// the previous bank/Mollie contracts and production limits are not weakened.
async function verifyGiftCardCheckoutHttp(store,run){
  assert.equal(process.env.NODE_ENV,'test');
  assert.ok(!process.env.VERCEL&&!process.env.MOLLIE_API_KEY);
  assert.ok(process.env.SHOP_DB_BACKEND==='postgres-staging'||(process.env.SHOPEASY_TEST_ROOT&&process.env.DATABASE_URL?.startsWith('file:')));
  const previous={...process.env},originalFetch=globalThis.fetch;
  const previousEnabled=await store.getSetting('feature_gift_cards_enabled','0');
  let server,externalCalls=0;
  try{
    Object.assign(process.env,{CLOUDFLARE_WORKER:'0',RATE_LIMIT_BACKEND:'memory-single-instance',TRUST_PROXY:'0',BASE_URL:'https://gift-checkout-fixture.example.invalid'});
    for(const key of ['RESEND_API_KEY','EMAIL_FROM','MANAGER_EMAIL','MANAGER_PASSWORD'])delete process.env[key];
    globalThis.fetch=async()=>{externalCalls++;throw Error('GIFT_CHECKOUT_EXTERNAL_NETWORK_FORBIDDEN');};
    await store.setSetting('feature_gift_cards_enabled','0');
    const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',
      ['Gift checkout HTTP fixture','gift-checkout-http-fixture','GIFT-CHECKOUT-HTTP-FIXTURE',1200,3,1]);
    const productId=product.lastInsertRowid;
    const managerId=await store.createUser('gift-checkout-http-manager@example.invalid','synthetic-hash','manager','Fixture Manager');
    const customerId=await store.createUser('gift-checkout-http-customer@example.invalid','synthetic-hash','customer','Fixture Customer');
    const unenrolledId=await store.createUser('gift-checkout-http-unenrolled@example.invalid','synthetic-hash','manager','Unenrolled Fixture Manager');
    await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[managerId]);
    async function actor(userId=null,cart=false){
      const sid=await store.createSession(userId),csrf=crypto.randomBytes(24).toString('base64url');
      await store.setSessionCsrf(sid,csrf);
      if(cart)await store.saveSessionCart(sid,[{productId,quantity:1}]);
      return {sid,csrf,keys:await store.getSessionCheckoutCredentials(sid),cookie:'sid='+sid};
    }
    const manager=await actor(managerId),customer=await actor(customerId),unenrolled=await actor(unenrolledId),buyer=await actor(null,true),stranger=await actor();
    const {default:app}=await import('../../src/server.js?gift-card-http-contract');
    server=app.listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    async function request(route,who,{fields=null,extraCookie=''}={}){
      const headers={cookie:who.cookie+(extraCookie?'; '+extraCookie:'')};
      if(fields)headers['content-type']='application/x-www-form-urlencoded';
      const response=await originalFetch(base+route,{method:fields?'POST':'GET',headers,body:fields?new URLSearchParams({_csrf:who.csrf,...fields}):undefined,redirect:'manual',signal:AbortSignal.timeout(15000)});
      return {status:response.status,html:await response.text(),location:response.headers.get('location'),cache:response.headers.get('cache-control')||''};
    }
    const route='/admin/gift-cards';
    const post=(path,who,fields)=>request(route+path,who,{fields});
    const stock=async()=>{const p=await store.getProductById(productId);return [Number(p.stock),Number(p.reserved_stock)];};
    const cardsBefore=(await store.listGiftCards()).length;
    assert.equal((await request(route,customer)).status,403);
    assert.equal((await request(route,unenrolled)).status,303);
    assert.equal((await post('/toggle',customer,{enabled:'on'})).status,403);
    assert.equal((await post('/toggle',manager,{enabled:'on',_csrf:'wrong'})).status,403);
    assert.equal((await post('/toggle',manager,{enabled:'yes'})).status,400);
    assert.equal(await store.getSetting('feature_gift_cards_enabled','0'),'0');
    assert.equal((await post('/issue',manager,{amount:'24.00',confirmPayment:'yes'})).status,400);
    assert.doesNotMatch((await request('/checkout',buyer)).html,/name="paymentMethod" value="gift_card"/);
    assert.equal((await post('/toggle',manager,{enabled:'on'})).location,route);
    assert.equal((await request('/checkout',buyer)).status,200);
    assert.match((await request('/checkout',buyer)).html,/name="paymentMethod" value="gift_card"/);
    for(const fields of [{amount:'24.00'},{amount:'0.99',confirmPayment:'yes'},{amount:'-24.00',confirmPayment:'yes'}]){
      assert.equal((await post('/issue',manager,fields)).status,400);
    }
    assert.equal((await post('/issue',customer,{amount:'24.00',confirmPayment:'yes'})).status,403);
    assert.equal((await store.listGiftCards()).length,cardsBefore);
    // This confirmation represents fictional funds in an isolated test database.
    const issued=await post('/issue',manager,{amount:'24.00',confirmPayment:'yes'});
    assert.equal(issued.status,200);
    assert.match(issued.cache,/no-store/);
    const code=issued.html.match(/SEGC-[A-F0-9]{48}/)?.[0];assert.ok(code,'one-time issuance code');
    const cards=await store.listGiftCards(),card=cards[0];
    assert.equal(cards.length,cardsBefore+1);
    assert.equal(Number(card.balance_cents),2400);
    assert.equal(card.currency,'EUR');
    assert.ok(!JSON.stringify(cards).includes(code));
    assert.ok(!(await request(route,manager)).html.includes(code));
    const ledger=await request(route+'?card='+card.id,manager);
    assert.equal(ledger.status,200);assert.match(ledger.cache,/no-store/);
    assert.ok(!ledger.html.includes(code));
    const fields={idempotencyKey:buyer.keys.checkout_idempotency_key,guestAccessToken:buyer.keys.checkout_guest_token,
      paymentMethod:'gift_card',giftCardCode:code,customerEmail:'gift-checkout-http-buyer@example.invalid',customerPhone:'+32412345678',
      shippingName:'Fixture Buyer',shippingAddress:'Fixture street 1',shippingCity:'Brussels',shippingPostalCode:'1000',shippingCountry:'Belgium',termsAccepted:'on'};
    const balance=async()=>Number((await store.listGiftCards()).find(row=>Number(row.id)===Number(card.id)).balance_cents);
    const checkout=changes=>request('/checkout',buyer,{fields:{...fields,...changes}});
    for(const invalid of ['invalid','SEGC-'+'0'.repeat(48)]){
      const refused=await checkout({giftCardCode:invalid});
      assert.equal(refused.status,400);
      assert.ok(!refused.html.includes(invalid)||invalid==='invalid');
      assert.equal(await store.getOrderByClientToken(fields.idempotencyKey),undefined);
      assert.equal(await balance(),2400);
      assert.deepEqual(await stock(),[3,0]);
      assert.equal(JSON.parse((await store.getSession(buyer.sid)).cart_json).length,1);
    }
    const paid=await checkout({});
    assert.equal(paid.status,303);
    assert.match(paid.location,/^\/checkout\/success\?order=\d+$/);
    const order=await store.getOrderByClientToken(fields.idempotencyKey),id=Number(order.id);
    assert.equal(order.status,'paid');
    assert.equal(order.payment_provider,'gift_card');
    assert.equal(order.payment_reference,'gift_card:'+id);
    assert.equal(Number(order.total_cents),1200);
    assert.equal(await balance(),1200);
    assert.deepEqual(await stock(),[3,1]);
    assert.deepEqual(JSON.parse((await store.getSession(buyer.sid)).cart_json),[]);
    assert.equal((await request(paid.location,stranger)).status,404);
    const success=await request(paid.location,buyer,{extraCookie:'guest_order_'+id+'='+buyer.keys.checkout_guest_token});
    assert.equal(success.status,200);assert.ok(!success.html.includes(code));
    const refundFields={orderId:String(id),reason:'Synthetic customer refund entitlement',confirmRefund:'yes'};
    assert.equal((await post('/refund',manager,refundFields)).status,400);
    assert.equal(await balance(),1200);
    for(const status of ['processing','shipped','completed']){
      const response=await request('/admin/orders/status',manager,{fields:{id:String(id),status}});
      assert.equal(response.location,'/admin/orders/'+id);
      assert.equal((await store.getOrder(id)).status,status);
    }
    assert.deepEqual(await stock(),[2,0]);
    assert.equal((await post('/refund',customer,refundFields)).status,403);
    assert.equal((await post('/refund',manager,{...refundFields,_csrf:'wrong'})).status,403);
    assert.equal((await post('/refund',manager,{...refundFields,confirmRefund:''})).status,400);
    assert.equal(await balance(),1200);
    assert.equal((await post('/refund',manager,refundFields)).location,route+'?refunded=1');
    assert.equal(await balance(),2400);
    assert.equal((await post('/refund',manager,refundFields)).location,route+'?refunded=already');
    assert.equal(await balance(),2400);
    const history=await store.getGiftCardLedger(card.id);
    assert.equal(history.filter(row=>row.event==='issue').length,1);
    assert.equal(history.filter(row=>row.event==='redeem').length,1);
    assert.equal(history.filter(row=>row.event==='refund').length,1);
    assert.deepEqual(await stock(),[2,0]);
    assert.equal(externalCalls,0);
  }finally{
    if(server){server.closeAllConnections();if(server.listening)await new Promise(resolve=>server.close(resolve));}
    await store.setSetting('feature_gift_cards_enabled',previousEnabled);
    globalThis.fetch=originalFetch;
    for(const key of Object.keys(process.env))if(!Object.hasOwn(previous,key))delete process.env[key];
    Object.assign(process.env,previous);
  }
}
