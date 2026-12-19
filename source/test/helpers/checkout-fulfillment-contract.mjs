import assert from 'node:assert/strict';
import {isTestOrder,testOrderNote} from '../../src/services/checkout-access.js';
export async function verifyCheckoutFulfillmentContract(store,run){
  const created=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Fulfillment fixture','fulfillment-ci-fixture','FULFILL-CI-001',1500,3,1]);
  const productId=created.lastInsertRowid;
  const managerId=await store.createUser('fulfillment-manager@example.invalid','fixture-hash','manager','Fixture Manager');
  await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[managerId]);
  const sessionId=await store.createSession(managerId);
  await store.saveSessionCart(sessionId,[{productId,quantity:1}]);
  const session=await store.getSession(sessionId);
  const base={userId:null,email:'fulfillment-buyer@example.invalid',customerPhone:'+32412345678',items:[{productId,quantity:1}],shipping:{name:'Fixture buyer',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'cash_on_delivery',termsAcceptedAt:new Date().toISOString()};
  const test={...base,userId:managerId,clientToken:session.checkout_idempotency_key,expectedCheckoutSession:{id:sessionId,revision:Number(session.cart_revision)},customerNote:testOrderNote('Fixture'),testOrder:true};
  await assert.rejects(()=>store.createOrderAtomic({...test,testOrder:false}),/INVALID_TEST_ORDER/);
  await assert.rejects(()=>store.createOrderAtomic({...test,expectedCheckoutSession:null}),/INVALID_TEST_ORDER/);
  await run('UPDATE users SET mfa_enabled=0 WHERE id=?',[managerId]);
  await assert.rejects(()=>store.createOrderAtomic(test),/INVALID_TEST_ORDER/);
  await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[managerId]);
  const before=await store.getDashboardStats();
  const testResult=await store.createOrderAtomic(test);
  const afterTest=await store.getDashboardStats();
  assert.equal(Number(afterTest.orders.total),Number(before.orders.total));
  assert.equal(Number(afterTest.orders.pending||0),Number(before.orders.pending||0));
  assert.equal(Number(afterTest.testOrders.total),Number(before.testOrders.total)+1);
  assert.equal(Number(afterTest.testOrders.pending),Number(before.testOrders.pending)+1);
  assert.equal(isTestOrder(await store.getOrder(testResult.orderId)),true);
  // Direct database calls must reject test mail even if a future route omits its guard.
  const recipient='fulfillment-buyer@example.invalid';
  const emailPayload=JSON.stringify({from:'fixture@example.invalid',to:[recipient],subject:'Fixture',html:'Fixture',text:'Fixture'});
  const claim=await store.claimOrderEmailDelivery(testResult.orderId,'confirmation','confirmation',recipient,10,{payload:emailPayload,providerFingerprint:'a'.repeat(64)});
  assert.deepEqual(claim,{claimed:false,reason:'test-order'});
  assert.deepEqual(await store.getOrderEmailDeliveries(testResult.orderId),[]);
  // Simulate an old inconsistent test-order record; recovery must not turn it into a live sale.
  await run("UPDATE orders SET payment_provider='mollie' WHERE id=?",[testResult.orderId]);
  assert.deepEqual(await store.confirmLegacyPendingOrderAsCod(testResult.orderId,'mollie',managerId),{changed:false,reason:'LEGACY_ORDER_NOT_CONFIRMABLE'});
  await run("UPDATE orders SET payment_provider='mollie',payment_reference=? WHERE id=?",['tr_fixture',testResult.orderId]);
  assert.equal(await store.markProviderOrderPaid(testResult.orderId,'mollie','tr_fixture',1500,'EUR'),false);
  await run("UPDATE orders SET payment_provider='cash_on_delivery',payment_reference=NULL WHERE id=?",[testResult.orderId]);
  assert.equal((await store.getOrder(testResult.orderId)).status,'pending');
  // An old incorrectly fulfilled fixture must not distort actual revenue or product profit.
  await run("UPDATE orders SET status='completed',payment_reference=? WHERE id=?",['cash_received:fixture',testResult.orderId]);
  const legacy=await store.getDashboardStats();
  assert.equal(Number(legacy.orders.revenue),Number(before.orders.revenue));
  assert.deepEqual(legacy.accounting,before.accounting);
  await run("UPDATE orders SET status='pending',payment_reference=NULL WHERE id=?",[testResult.orderId]);
  assert.equal(Number((await store.getProductById(productId)).reserved_stock),1);
  for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(testResult.orderId,status,managerId),false);
  const containsTestOrder=rows=>rows.some(row=>Number(row.id)===Number(testResult.orderId));
  assert.ok(containsTestOrder(await store.listOrders({status:'pending'})));
  const priorCount=await store.countOrders();
  const priorAccountCount=await store.countUserOrders(managerId);
  assert.equal(await store.setOrderStatus(testResult.orderId,'cancelled',managerId),true);
  assert.equal(await store.countOrders(),priorCount-1);
  assert.equal(containsTestOrder(await store.listOrders()),false);
  assert.equal(containsTestOrder(await store.listOrders({status:'cancelled'})),false);
  assert.equal(containsTestOrder(await store.listOrders({search:'Fixture buyer'})),false);
  assert.equal(containsTestOrder(await store.listOrders({search:String(testResult.orderId)})),true);
  assert.equal(await store.countUserOrders(managerId),priorAccountCount-1);
  assert.equal(containsTestOrder(await store.listUserOrders(managerId)),false);
  assert.equal(isTestOrder(await store.getOrder(testResult.orderId)),true);
  // A cancelled customer purchase remains part of the order history.
  await run('UPDATE orders SET customer_note=? WHERE id=?',['Normal order',testResult.orderId]);
  assert.ok(containsTestOrder(await store.listOrders({status:'cancelled'})));
  assert.ok(containsTestOrder(await store.listUserOrders(managerId)));
  await run('UPDATE orders SET customer_note=? WHERE id=?',[testOrderNote('Archived'),testResult.orderId]);
  let p=await store.getProductById(productId);assert.equal(Number(p.stock),3);assert.equal(Number(p.reserved_stock),0);
  const previousIntake=await store.getSetting('store_order_status','open');
  await store.setSetting('store_order_status','closed');
  const pausedToken='fulfillment-ci-token-paused-0001';
  try {
    await assert.rejects(store.createOrderAtomic({...base,clientToken:pausedToken}),/STORE_ORDERS_CLOSED/);
    assert.ok(!await store.getOrderByClientToken(pausedToken));
    assert.equal(Number((await store.getProductById(productId)).reserved_stock),0);
  } finally {await store.setSetting('store_order_status',previousIntake);}
  const ordinary=await store.createOrderAtomic({...base,clientToken:'fulfillment-ci-token-ordinary-001',customerNote:'Normal order'});
  assert.equal(isTestOrder(await store.getOrder(ordinary.orderId)),false);
  assert.equal(await store.setOrderStatus(ordinary.orderId,'processing',managerId),true);
  assert.equal(await store.requestOrderCancellation(ordinary.orderId,'Fixture cancellation request'),true);
  assert.equal(await store.setOrderStatus(ordinary.orderId,'shipped',managerId),false,'a pending cancellation must block shipment even on a stale Manager page');
  assert.equal((await store.getOrder(ordinary.orderId)).status,'processing');
  assert.equal(await store.decideOrderCancellationRequest(ordinary.orderId,'rejected',managerId),true);
  assert.equal(await store.setOrderStatus(ordinary.orderId,'shipped',managerId),true);
  assert.equal(await store.setOrderStatus(ordinary.orderId,'completed',managerId),true);
  assert.equal(await store.setOrderStatus(ordinary.orderId,'completed',managerId),false,'repeated completion cannot deduct stock twice');
  assert.ok((await store.listOrders({search:'Fixture buyer'})).some(order=>Number(order.id)===Number(ordinary.orderId)));
  assert.equal(await store.countOrders({search:'Fixture buyer'}),(await store.listOrders({search:'Fixture buyer'})).length);
  p=await store.getProductById(productId);assert.equal(Number(p.stock),2);assert.equal(Number(p.reserved_stock),0);
  assert.equal((await store.getOrder(ordinary.orderId)).status,'completed');
  const final=await store.getDashboardStats();
  assert.equal(Number(final.orders.total),Number(before.orders.total)+1);
  assert.equal(Number(final.orders.revenue),Number(before.orders.revenue)+Number(ordinary.total));
  assert.equal(Number(final.testOrders.pending),Number(before.testOrders.pending));
  await verifyGiftCardTenderContract(store,run,managerId);
}

// Shared SQLite/PostgreSQL contract; all credit and orders are disposable.
async function verifyGiftCardTenderContract(store,run,managerId){
  const previous=await store.getSetting('feature_gift_cards_enabled','0');
  try{
    await store.setSetting('feature_gift_cards_enabled','1');
    const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',
      ['Gift tender fixture','gift-tender-ci-fixture','GIFT-TENDER-CI',1200,5,1]);
    const productId=product.lastInsertRowid;
    const issue=(amountCents,extra={})=>store.issueGiftCard({amountCents,currency:'EUR',managerId,...extra});
    const exact=await issue(1200),low=await issue(1199),expired=await issue(1200,{expiresAt:'2000-01-01T00:00:00.000Z'}),
      inactive=await issue(1200),foreign=await issue(1200,{currency:'USD'}),reusable=await issue(2400);
    await run('UPDATE gift_cards SET active=0 WHERE id=?',[inactive.id]);
    const base={userId:null,email:'gift-tender-ci@example.invalid',customerPhone:'+32412345678',
      items:[{productId,quantity:1}],shipping:{name:'Fixture buyer',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},
      currency:'EUR',paymentProvider:'gift_card',termsAcceptedAt:new Date().toISOString()};
    const token=n=>'gift-tender-contract-order-'+n;
    const create=(code,n,extra={})=>store.createOrderAtomic({...base,giftCardCode:code,clientToken:token(n),...extra});
    const stock=async()=>{const p=await store.getProductById(productId);return [Number(p.stock),Number(p.reserved_stock)];};
    const balance=async card=>Number((await store.listGiftCards()).find(row=>Number(row.id)===Number(card.id)).balance_cents);
    const redeem=async card=>(await store.getGiftCardLedger(card.id)).filter(row=>row.event==='redeem');
    const rejected=async(code,n,pattern,extra={})=>{
      const before=await stock();
      await assert.rejects(()=>create(code,n,extra),pattern);
      assert.equal(await store.getOrderByClientToken(token(n)),undefined);
      assert.deepEqual(await stock(),before);
    };
    await store.setSetting('feature_gift_cards_enabled','0');
    await rejected(exact.code,'disabled',/GIFT_CARD_DISABLED/);
    await store.setSetting('feature_gift_cards_enabled','1');
    await rejected('invalid','invalid',/GIFT_CARD_INVALID/);
    await rejected('SEGC-'+'0'.repeat(48),'unknown',/GIFT_CARD_BALANCE/);
    await rejected(low.code,'insufficient',/GIFT_CARD_BALANCE/);
    await rejected(expired.code,'expired',/GIFT_CARD_BALANCE/);
    await rejected(inactive.code,'inactive',/GIFT_CARD_BALANCE/);
    await rejected(foreign.code,'currency',/GIFT_CARD_BALANCE/);
    await rejected(exact.code,'mixed',/GIFT_CARD_UNEXPECTED/,{paymentProvider:'cash_on_delivery'});
    for(const [card,expected] of [[exact,1200],[low,1199],[expired,1200],[inactive,1200],[foreign,1200],[reusable,2400]]){
      assert.equal(await balance(card),expected);
      assert.equal((await redeem(card)).length,0);
    }
    assert.deepEqual(await stock(),[5,0]);
    // Two distinct checkouts compete for exactly one payment's worth of credit.
    const race=await Promise.allSettled([create(exact.code,'race-a'),create(exact.code,'race-b')]);
    assert.equal(race.filter(outcome=>outcome.status==='fulfilled').length,1);
    const winner=race.find(outcome=>outcome.status==='fulfilled').value;
    const winnerToken=race[0].status==='fulfilled'?'race-a':'race-b';
    const loserToken=winnerToken==='race-a'?'race-b':'race-a';
    assert.equal(await store.getOrderByClientToken(token(loserToken)),undefined);
    assert.equal(await balance(exact),0);
    assert.equal((await redeem(exact)).length,1);
    const paid=await store.getOrder(winner.orderId);
    assert.equal(paid.status,'paid');
    assert.equal(paid.payment_reference,'gift_card:'+winner.orderId);
    assert.equal(Number(paid.total_cents),1200);
    assert.equal(Number(paid.discount_cents),0,'stored credit is tender, not a price discount');
    assert.deepEqual(await stock(),[5,1]);
    await assert.rejects(()=>create(exact.code,winnerToken),/IDEMPOTENCY_EXISTS/);
    await rejected(exact.code,'exhausted',/GIFT_CARD_BALANCE/);
    assert.equal((await redeem(exact)).length,1);
    // Remaining card credit can pay another order without a negative balance.
    const first=await create(reusable.code,'partial-a');
    assert.equal(await balance(reusable),1200);
    const second=await create(reusable.code,'partial-b');
    assert.equal(await balance(reusable),0);
    assert.equal((await redeem(reusable)).length,2);
    await rejected(reusable.code,'partial-exhausted',/GIFT_CARD_BALANCE/);
    assert.deepEqual(await stock(),[5,3]);
    for(const created of [winner,first,second]){
      for(const status of ['processing','shipped','completed'])assert.equal(await store.setOrderStatus(created.orderId,status,managerId),true);
      assert.equal(await store.setOrderStatus(created.orderId,'completed',managerId),false);
    }
    assert.deepEqual(await stock(),[2,0]);
    const refunded=await store.refundGiftCardOrderCredit({orderId:first.orderId,managerId,reason:'Synthetic full gift tender refund'});
    assert.equal(refunded.refunded,true);
    assert.equal(refunded.amountCents,1200);
    assert.equal(await balance(reusable),1200);
    assert.equal((await store.refundGiftCardOrderCredit({orderId:first.orderId,managerId,reason:'Repeated synthetic gift refund'})).alreadyRefunded,true);
    assert.equal(await balance(reusable),1200);
    assert.equal((await store.getGiftCardLedger(reusable.id)).filter(row=>row.event==='refund').length,1);
    assert.deepEqual(await stock(),[2,0],'credit refund is not a physical return');
  }finally{await store.setSetting('feature_gift_cards_enabled',previous);}
}
