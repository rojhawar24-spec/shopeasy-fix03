import {test} from 'node:test';
import assert from 'node:assert/strict';
import {db as connection, run} from '../src/database.js';
import {verifyCheckoutSessionContract} from '../test/helpers/checkout-session-contract.mjs';
import {verifyMolliePaymentLifecycleContract} from '../test/helpers/mollie-payment-lifecycle-contract.mjs';
import {verifyMollieRefundLedgerContract} from '../test/helpers/mollie-refund-ledger-contract.mjs';
import {verifyMollieRefundRecoveryContract} from '../test/helpers/mollie-refund-recovery-contract.mjs';
import {verifyBankTransferCheckoutHttp} from '../test/helpers/bank-transfer-checkout-http-contract.mjs';
import {verifyMollieCheckoutHttp} from '../test/helpers/mollie-checkout-http-contract.mjs';
import {verifyCheckoutFulfillmentContract} from '../test/helpers/checkout-fulfillment-contract.mjs';
import {verifyCartProductReadContract} from '../test/helpers/cart-product-read-contract.mjs';
import {measureCartReads} from '../test/helpers/cart-read-benchmark.mjs';
import {verifyHomepageReadContract,verifyStorefrontCategoryReadContract} from '../test/helpers/homepage-read-contract.mjs';
import {verifyDatabaseIntegrityContract} from '../test/helpers/database-integrity-contract.mjs';
const core = await import('../src/db.js');
test('real PostgreSQL: integrity audit detects synthetic corruption and rolls back all fixture writes',()=>verifyDatabaseIntegrityContract(connection));
test('real PostgreSQL: failed statement cannot produce false transaction success',async()=>{
  const key='backend_audit_12_rollback_marker';
  const tx=await connection.transaction('write');
  try{
    await tx.execute({sql:'INSERT INTO settings(key,value) VALUES(?,?)',args:[key,'synthetic-only']});
    await assert.rejects(tx.execute('SELECT 1 / 0 AS bad'),/division by zero/i);
    await assert.rejects(tx.commit(),/POSTGRES_COMMIT_NOT_CONFIRMED/);
  }finally{await tx.close();}
  const result=await connection.executeRead({sql:'SELECT COUNT(*) AS n FROM settings WHERE key=?',args:[key]});
  assert.equal(Number(result.rows[0].n),0,'aborted write did not persist');
  assert.equal(Number((await connection.executeRead('SELECT 1 AS n')).rows[0].n),1,'pool remains usable');
});
test('real PostgreSQL: settings, account, session, category, catalog', async () => {
  assert.equal(await core.getSetting('currency'), 'EUR');
  await core.setSettings([['integration_marker','ok'],['integration_marker2','ok']]);
  assert.equal(await core.getSetting('integration_marker'),'ok');
  const userId=await core.createUser('integration@example.invalid','fixture-not-a-real-password-hash','customer','Integration User');
  assert.ok(Number.isSafeInteger(userId)&&userId>0);
  const sessionId=await core.createSession(userId);
  const session=await core.getSession(sessionId);
  assert.equal(session.user_id,userId);
  const categoryId=await core.createCategory('Integration category','integration-category');
  assert.ok(categoryId>0);
  assert.ok((await core.listCategories()).some(c=>c.id===categoryId));
  const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,category_id,active) VALUES(?,?,?,?,?,?,?)',['Integration product','integration-product','INTEGRATION-001',1599,8,categoryId,1]);
  assert.ok(product.lastInsertRowid>0);
  assert.equal((await core.getProductById(product.lastInsertRowid)).name,'Integration product');
  assert.equal(await core.countProducts({search:'integration'}),1);
  assert.ok((await core.listProducts({search:'integration',category:'integration-category'})).some(p=>p.id===product.lastInsertRowid));
});
test('real PostgreSQL: password-only hosted customers do not assert mailbox ownership, and pending activation requires original credentials',async()=>{
  const {hashPassword}=await import('../src/password-hashing.js');
  const {authenticate}=await import('../src/auth.js');
  const password='P7m5T9qV', hash=await hashPassword(password);
  const freshEmail='hosted-new-pg@example.invalid',pendingEmail='hosted-pending-pg@example.invalid';
  const freshId=await core.createUser(freshEmail,hash,'customer','Hosted CI fixture',new Date().toISOString(),false,{requireEmailVerification:false});
  let row=await core.getUserAuthByEmail(freshEmail);
  assert.equal(row.email_verified_at,null);
  assert.equal(Number(row.email_verification_required),0);
  assert.equal(await authenticate(freshEmail,'wrong-password'),null);
  const fresh=await authenticate(freshEmail,password);
  assert.equal(Number(fresh.id),Number(freshId));
  const sid=await core.createAuthenticatedSession(fresh.id,fresh.credentialProof);
  assert.equal(Number((await core.getSession(sid)).user_id),Number(freshId));
  assert.deepEqual(await core.listUserOrders(freshId),[]);
  await core.destroySession(sid);
  const pendingId=await core.createUser(pendingEmail,hash,'customer','Hosted pending fixture',new Date().toISOString(),false);
  assert.equal(await authenticate(pendingEmail,password),null);
  assert.equal(await authenticate(pendingEmail,'wrong-password',{allowPendingCustomer:true}),null);
  assert.equal(await core.activatePendingCustomerForPasswordLogin(pendingId,{email:pendingEmail,passwordHash:'stale-proof'}),false);
  assert.equal(Number((await core.getUserAuthByEmail(pendingEmail)).email_verification_required),1);
  const tokenHash='a'.repeat(64);
  assert.equal((await core.createEmailVerificationToken(pendingId,tokenHash,Date.now()+60000)).created,true);
  const activated=await authenticate(pendingEmail,password,{allowPendingCustomer:true});
  assert.equal(Number(activated.id),Number(pendingId));
  row=await core.getUserAuthByEmail(pendingEmail);
  assert.equal(row.email_verified_at,null);
  assert.equal(Number(row.email_verification_required),0);
  assert.ok(!(await core.getEmailVerificationChallenge(tokenHash)));
  const tokens=await connection.executeRead({sql:'SELECT count(*) AS n FROM email_verification_tokens WHERE user_id=?',args:[pendingId]});
  assert.equal(Number(tokens.rows[0].n),0);
  const activatedSid=await core.createAuthenticatedSession(pendingId,activated.credentialProof);
  assert.equal(Number((await core.getSession(activatedSid)).user_id),Number(pendingId));
  await core.destroySession(activatedSid);
  const staffEmail='hosted-staff-pg@example.invalid';
  const staffId=await core.createUser(staffEmail,hash,'admin','Hosted staff fixture',null,false,{requireEmailVerification:false});
  assert.equal(Number((await core.getUserAuthByEmail(staffEmail)).email_verification_required),1);
  assert.equal(await core.activatePendingCustomerForPasswordLogin(staffId,{email:staffEmail,passwordHash:hash}),false);
});
test('real PostgreSQL: manager MFA enrollment, exact credential proof, challenge, attempt limit and replay protection',async()=>{
  const proof={email:'mfa-fixture@example.invalid',passwordHash:'not-a-real-password-hash',role:'manager'};
  const id=await core.createUser(proof.email,proof.passwordHash,proof.role,'CI Manager');
  const seed='fixture-encrypted-secret';
  assert.equal(await core.setManagerMfaSecret(id,seed,{...proof,email:proof.email.toUpperCase()}),false);
  assert.equal(await core.setManagerMfaSecret(id,seed,proof),true);
  const sid=await core.createSession(null,300000);
  await core.setSessionCsrf(sid,'fixture-csrf');
  await core.saveSessionCart(sid,[]);
  await core.saveSessionWishlist(sid,[]);
  await core.saveSessionCoupon(sid,null);
  const expiry=Date.now()+300000;
  assert.equal(await core.setSessionExpiresAt(sid,expiry),true);
  await assert.rejects(()=>core.createMfaLoginChallenge(sid,{userId:id,mode:'setup',expiresAtMs:Date.now()-1000,credentialProof:proof}));
  await core.createMfaLoginChallenge(sid,{userId:id,mode:'setup',expiresAtMs:expiry,credentialProof:proof});
  assert.equal((await core.getMfaLoginChallenge(sid)).mode,'setup');
  for(let i=1;i<=6;i++)assert.equal((await core.consumeMfaAttempt(id,'fixture',Date.now(),900000,5)).allowed,i<=5);
  assert.equal(await core.activateManagerMfa(id,{lastTotpStep:100,recoveryHashes:'[]',expectedSecret:seed,credentialProof:proof}),true);
  assert.equal(await core.getMfaLoginChallenge(sid),undefined);
  assert.equal(await core.updateManagerTotpStep(id,100),false);
  assert.equal(await core.updateManagerTotpStep(id,101),true);
  const authenticated=await core.createAuthenticatedSession(id,proof);
  assert.equal((await core.getSession(authenticated)).user_id,id);
});
test('real PostgreSQL: category search, wishlist persistence and inactive product rejection',async()=>{
  const categoryId=await core.createCategory('Wishlist fixtures','wishlist-fixtures');
  const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,category_id,active) VALUES(?,?,?,?,?,?,?)',['Wishlist fixture item','wishlist-fixture-item','WISH-CI-001',1200,3,categoryId,1]);
  const id=product.lastInsertRowid;
  assert.ok(id>0);
  assert.equal(await core.countProducts({search:'Wishlist fixture item',category:'wishlist-fixtures'}),1);
  assert.ok((await core.listProducts({search:'Wishlist fixture item',category:'wishlist-fixtures'})).some(p=>p.id===id));
  const sid=await core.createSession(null,300000);
  assert.deepEqual((await core.toggleWishlist(sid,id)).wishlist,[id]);
  const stored=await core.getSession(sid);
  assert.deepEqual(JSON.parse(stored.wishlist_json),[id]);
  assert.deepEqual((await core.toggleWishlist(sid,id)).wishlist,[]);
  await run('UPDATE products SET active=0 WHERE id=?',[id]);
  assert.equal((await core.toggleWishlist(sid,id)).reason,'product-unavailable');
  assert.equal(await core.countProducts({search:'Wishlist fixture item',category:'wishlist-fixtures'}),0);
});
test('real PostgreSQL: product edit cannot bypass reserved-stock visibility guard',async()=>{
  const data={name:'Visibility guard fixture',slug:'visibility-guard-fixture',sku:'VIS-GUARD-CI-001',shortDescription:'CI fixture',description:'CI fixture',imageUrl:'',galleryImages:[],priceCents:1200,costPriceCents:500,salePriceCents:null,saleStart:null,saleEnd:null,automaticDiscountPercent:0,stock:5,reorderLevel:0,categoryId:null,tags:'ci',featured:false,active:true,variants:[],variantOptionName:'Size',variantOptionName2:''};
  const id=await core.adminCreateOrUpdateProduct(data);
  await run('UPDATE products SET reserved_stock=2 WHERE id=?',[id]);
  assert.equal(await core.archiveProduct(id),false);
  await assert.rejects(()=>core.adminCreateOrUpdateProduct({...data,id,active:false}),{message:'RESERVED_PRODUCT_VISIBILITY'});
  assert.equal(Number((await core.getProductById(id)).active),1);
  await core.adminCreateOrUpdateProduct({...data,id,name:'Visibility guard updated'});
  assert.equal((await core.getProductById(id)).name,'Visibility guard updated');
  await run('UPDATE products SET reserved_stock=0 WHERE id=?',[id]);
  await core.adminCreateOrUpdateProduct({...data,id,active:false});
  assert.equal(Number((await core.getProductById(id)).active),0);
});
test('real PostgreSQL: atomic COD checkout, duplicate token, last-unit contention and cancellation',async()=>{
  const product=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Checkout CI item','checkout-ci-item','CHECKOUT-CI-001',1500,1,1]);
  const id=product.lastInsertRowid;
  const data={userId:null,email:'checkout@example.invalid',customerPhone:'+32412345678',items:[{productId:id,quantity:1}],shipping:{name:'CI Buyer',address:'1 Fixture Street',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'cash_on_delivery',termsAcceptedAt:new Date().toISOString()};
  const tokens=['checkout-ci-token-aaaaaaaaaaaa','checkout-ci-token-bbbbbbbbbbbb'];
  const results=await Promise.allSettled(tokens.map(clientToken=>core.createOrderAtomic({...data,clientToken})));
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(results.find(x=>x.status==='rejected').reason.message,'INSUFFICIENT_STOCK');
  const winner=results.findIndex(x=>x.status==='fulfilled'),order=results[winner].value;
  assert.equal(order.total,1500);
  assert.equal(Number((await core.getProductById(id)).reserved_stock),1);
  await assert.rejects(()=>core.createOrderAtomic({...data,clientToken:tokens[winner]}),/IDEMPOTENCY_EXISTS/);
  assert.equal((await core.getOrder(order.orderId)).items.length,1);
  assert.equal(await core.cancelPendingOrder(order.orderId,'CI cancellation'),true);
  assert.equal(await core.cancelPendingOrder(order.orderId,'CI duplicate cancellation'),false);
  assert.equal(Number((await core.getProductById(id)).reserved_stock),0);
  await assert.rejects(()=>core.createOrderAtomic({...data,clientToken:'checkout-ci-token-cccccccccccc',paymentProvider:'unknown'}),/INVALID_PAYMENT_PROVIDER/);
  await assert.rejects(()=>core.createOrderAtomic({...data,clientToken:['checkout-ci-token-dddddddddddd']}),/INVALID_IDEMPOTENCY/);
});
test('real PostgreSQL: stale cart and price quote cannot create an order',()=>verifyCheckoutSessionContract(core,run));
test('real PostgreSQL: COD fulfillment and test order boundaries',()=>verifyCheckoutFulfillmentContract(core,run));
test('real PostgreSQL: bounded batched cart reads preserve stock, variants and archived lines',()=>verifyCartProductReadContract(core,run));
test('real PostgreSQL: combined read transaction is read-only with local schema and UTC',async()=>{
  const tx=await connection.transaction('read');
  try{
    const result=await tx.execute("SELECT current_setting('transaction_read_only') AS readonly,current_setting('TimeZone') AS timezone,current_setting('search_path') AS searchpath");
    assert.equal(result.rows[0].readonly,'on');
    assert.equal(result.rows[0].timezone,'UTC');
    assert.equal(result.rows[0].searchpath,'pg_catalog, shopeasy, extensions');
    await tx.commit();
  }finally{await tx.close();}
});
test('real PostgreSQL: measured old and batched 20-line cart reads produce identical sale inputs',()=>measureCartReads(core,run,connection,'postgres'));
test('real PostgreSQL: Mollie pending recovery, exact paid transition, financial snapshots, and failed payment release',()=>verifyMolliePaymentLifecycleContract(core,run));
test('real PostgreSQL: bank transfer authorization, exact reconciliation, duplicate reference contention and stock lifecycle',async()=>{
  // Synthetic rows only; no bank or payment-provider calls.
  const created=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',
    ['Bank lifecycle fixture','bank-lifecycle-fixture','BANK-LIFECYCLE-CI',1200,3,1]);
  const productId=created.lastInsertRowid;
  const managerId=await core.createUser('bank-ci-manager@example.invalid','fixture-hash','manager','Fixture Manager');
  const customerId=await core.createUser('bank-ci-customer@example.invalid','fixture-hash','customer','Fixture Customer');
  const base={userId:null,email:'bank-ci-buyer@example.invalid',customerPhone:'+32412345678',
    items:[{productId,quantity:1}],shipping:{name:'Fixture buyer',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},
    currency:'EUR',paymentProvider:'bank_transfer',termsAcceptedAt:new Date().toISOString(),
    bankTransferDetails:{enabled:true,bankName:'Fixture Bank',accountHolder:'Fixture Shop',account:'BE68539007547034',bic:'GEBABEBB',instructions:'Synthetic data only'}};
  const stock=async()=>{const p=await core.getProductById(productId);return [Number(p.stock),Number(p.reserved_stock)];};
  await assert.rejects(()=>core.createOrderAtomic({...base,bankTransferDetails:null,clientToken:'bank-lifecycle-invalid-ci-order'}),/BANK_TRANSFER_NOT_CONFIGURED/);
  assert.deepEqual(await stock(),[3,0]);
  const first=await core.createOrderAtomic({...base,clientToken:'bank-lifecycle-first-ci-order'});
  const second=await core.createOrderAtomic({...base,clientToken:'bank-lifecycle-second-ci-order'});
  assert.equal(first.total,1200);
  assert.equal(second.total,1200);
  assert.deepEqual(await stock(),[3,2]);
  const id=first.orderId,otherId=second.orderId;
  assert.equal(JSON.parse((await core.getOrder(id)).payment_instructions_snapshot).reference,`SHOP-${id}`);
  assert.equal(await core.setOrderStatus(id,'processing',managerId),false);
  assert.equal(await core.confirmBankTransferOrderPaid(id,1200,'EUR','BANK-CI-REF',customerId),false);
  assert.equal(await core.confirmBankTransferOrderPaid(id,1199,'EUR','BANK-CI-REF',managerId),false);
  assert.equal(await core.confirmBankTransferOrderPaid(id,1200,'USD','BANK-CI-REF',managerId),false);
  assert.equal((await core.getOrder(id)).status,'pending');
  assert.deepEqual(await stock(),[3,2]);
  const results=await Promise.all([
    core.confirmBankTransferOrderPaid(id,1200,'EUR',' bank-ci-ref ',managerId),
    core.confirmBankTransferOrderPaid(otherId,1200,'EUR','BANK-CI-REF',managerId)
  ]);
  assert.equal(results.filter(Boolean).length,1,'one normalized statement reference can settle only one order');
  const winner=results[0]?id:otherId,loser=results[0]?otherId:id;
  assert.equal((await core.getOrder(winner)).payment_reference,'bank_transfer:BANK-CI-REF');
  assert.equal((await core.getOrder(winner)).status,'paid');
  assert.equal((await core.getOrder(loser)).status,'pending');
  assert.equal(await core.confirmBankTransferOrderPaid(winner,1200,'EUR','BANK-CI-REF',managerId),false);
  assert.equal((await core.listOrderStatusHistory(winner)).filter(event=>event.to_status==='paid').length,1);
  assert.equal(await core.cancelPendingOrder(loser,'Customer cancellation','customer'),false);
  assert.deepEqual(await stock(),[3,2]);
  assert.equal(await core.cancelPendingOrder(loser,'Fixture statement checked; no payment received','manager',managerId),true);
  assert.equal(await core.cancelPendingOrder(loser,'Duplicate cancellation','manager',managerId),false);
  assert.deepEqual(await stock(),[3,1]);
  assert.equal(await core.setOrderStatus(winner,'processing',managerId),true);
  assert.equal(await core.setOrderStatus(winner,'cancelled',managerId),false);
  assert.equal(await core.setOrderStatus(winner,'shipped',managerId),true);
  assert.equal(await core.setOrderStatus(winner,'completed',managerId),true);
  assert.equal(await core.setOrderStatus(winner,'completed',managerId),false);
  assert.deepEqual(await stock(),[2,0]);
});
test('real PostgreSQL: Manager-only gift credit, return workflow and cross-ledger refund limits',async()=>{
  const managerId=await core.createUser('refund-ci-manager@example.invalid','fixture-hash','manager','Fixture Manager');
  const customerId=await core.createUser('refund-ci-customer@example.invalid','fixture-hash','customer','Fixture Customer');
  await core.setSetting('feature_gift_cards_enabled','1');
  try{
    const before=await core.listGiftCards();
    await assert.rejects(()=>core.issueGiftCard({amountCents:5000,currency:'EUR',managerId:customerId}),/MANAGER_REQUIRED/);
    assert.deepEqual(await core.listGiftCards(),before);
    const card=await core.issueGiftCard({amountCents:5000,currency:'EUR',managerId});
    const p=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Refund lifecycle fixture','refund-lifecycle-fixture','REFUND-LIFECYCLE-CI',1200,3,1]);
    const created=await core.createOrderAtomic({userId:null,email:'refund-ci-buyer@example.invalid',customerPhone:'+32412345678',items:[{productId:p.lastInsertRowid,quantity:1}],
      shipping:{name:'Fixture buyer',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'gift_card',
      giftCardCode:card.code,clientToken:'refund-lifecycle-ci-order-0001',termsAcceptedAt:new Date().toISOString()});
    const id=created.orderId;
    assert.equal((await core.getOrder(id)).status,'paid');
    for(const status of ['processing','shipped','completed'])assert.equal(await core.setOrderStatus(id,status,managerId),true);
    const product=await core.getProductById(p.lastInsertRowid);
    assert.equal(Number(product.stock),2);
    assert.equal(Number(product.reserved_stock),0);
    const order=await core.getOrder(id);
    const returnId=await core.createOrderReturnRequest({orderId:id,userId:null,orderItemId:order.items[0].id,quantity:1,requestType:'refund',reason:'Synthetic refund request'});
    const act=(action,actor,extra={})=>core.processOrderReturn({returnId,action,managerUserId:actor,...extra});
    assert.deepEqual(await act('approve',customerId),{changed:false,reason:'manager-required'});
    assert.equal((await core.getOrderReturn(returnId)).status,'requested');
    assert.equal((await act('approve',managerId)).changed,true);
    assert.deepEqual(await act('record_refund',customerId,{refundAmountCents:100,refundMethod:'cash'}),{changed:false,reason:'manager-required'});
    await assert.rejects(()=>core.refundGiftCardOrderCredit({orderId:id,managerId:customerId,reason:'Unauthorized fixture refund'}),/MANAGER_REQUIRED/);
    assert.equal((await core.getGiftCardLedger(card.id)).filter(row=>row.event==='refund').length,0);
    const credited=await core.refundGiftCardOrderCredit({orderId:id,managerId,reason:'Fixture refund confirmed by Manager'});
    assert.equal(credited.refunded,true);
    assert.equal(credited.amountCents,1200);
    assert.equal((await core.refundGiftCardOrderCredit({orderId:id,managerId,reason:'Repeated fixture refund request'})).alreadyRefunded,true);
    assert.equal((await act('record_refund',managerId,{refundAmountCents:100,refundMethod:'cash'})).changed,false);
    const ledger=await core.getGiftCardLedger(card.id);
    assert.equal(ledger.filter(row=>row.event==='refund').length,1);
    assert.equal(Number((await core.listGiftCards()).find(row=>Number(row.id)===Number(card.id)).balance_cents),5000);
    assert.equal(Number((await core.listOrderReturnRequests({})).find(row=>Number(row.id)===returnId).refund_max_cents),0);
  }finally{await core.setSetting('feature_gift_cards_enabled','0');}
});
test('real PostgreSQL: lean homepage reads preserve visible categories and collection order',()=>verifyHomepageReadContract(core,run));
test('real PostgreSQL: lean storefront categories keep direct counts and live visibility data',()=>verifyStorefrontCategoryReadContract(core,run));
test('real PostgreSQL: durable refund claims, concurrency, reconciliation, caps and privacy',()=>verifyMollieRefundLedgerContract(core,run));
test('real PostgreSQL: one-shot refund submission and GET-only recovery after accepted POST loses response',()=>verifyMollieRefundRecoveryContract(core,run));
test('real PostgreSQL HTTP bank checkout: disabled method, guest ownership, immutable instructions, exact manual verification and stock lifecycle',()=>verifyBankTransferCheckoutHttp(core,run));
test('real PostgreSQL HTTP Mollie checkout: persisted Bancontact/card plan, provider validation, guest access, settlement, failure and chargeback',()=>verifyMollieCheckoutHttp(core,run));
test.after(async()=>{await connection.close();});

// The production cleanup marker must be shared, not process-local. Only this
// disposable CI database is changed; never touch customer or production rows.
test('real PostgreSQL: hosted cleanup cooldown is shared and expiry checks remain independent',async()=>{
  const key='__runtime_session_cleanup_at_ms';
  const sid=await core.createSession(null,1000);
  try{
    await run('DELETE FROM settings WHERE key=?',[key]);
    await Promise.all([core.cleanupSessions({sharedIntervalMs:300000}),core.cleanupSessions({sharedIntervalMs:300000})]);
    const marker=await core.getSetting(key,'');
    assert.ok(Number(marker)>0);
    await run('UPDATE sessions SET expires_at=? WHERE id=?',[Date.now()-1,sid]);
    await core.cleanupSessions({sharedIntervalMs:300000});
    assert.equal(await core.getSetting(key,''),marker);
    assert.equal(await core.getSession(sid),null,'expired session is not valid during cleanup cooldown');
  }finally{await core.destroySession(sid);await run('DELETE FROM settings WHERE key=?',[key]);}
});

test('real PostgreSQL: verified recovery releases only the correct account lock and revokes sessions',async()=>{
  const {verifyRecoveryLock}=await import('../test/helpers/recovery-lock-contract.mjs');
  await verifyRecoveryLock(core);
});
test('real PostgreSQL: immutable withdrawal receipt and no side effects on stock or payment',async()=>{
  const {verifyWithdrawal}=await import('../test/helpers/withdrawal-contract.mjs');
  await verifyWithdrawal(core,true);
});

test('real PostgreSQL: saved code is isolated, single-use under contention and rotates credentials',async()=>{
  const {savedRecoveryContract}=await import('../test/helpers/saved-recovery-contract.mjs');
  await savedRecoveryContract(core);
});

test('real PostgreSQL: newest pages retain old manual overrides and filter before pagination',async()=>{
  const now=new Date('2026-10-10T09:00:00Z');
  const ids=[];
  for(const [index,date] of ['2001-01-01 00:00:00','2001-01-02 00:00:00','2026-10-08 12:00:00','2026-10-09 00:00:00'].entries()){
    const item=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active,created_at) VALUES(?,?,?,?,?,?,?)',
      ['WindowTest '+index,'window-test-'+index,'WINDOW-TEST-'+index,100,3,1,date]);
    ids.push(item.lastInsertRowid);
  }
  await core.setSettings([['product_new_'+ids[0],'forever'],['product_new_'+ids[1],'2026-10-11T00:00:00.000Z'],['product_new_'+ids[3],'off']]);
  const query={search:'WindowTest',sort:'newest',newOnly:true,limit:2,now};
  assert.deepEqual((await core.listProducts(query)).map(row=>row.id),[ids[2],ids[1]]);
  assert.deepEqual((await core.listProducts({...query,offset:2})).map(row=>row.id),[ids[0]]);
  assert.deepEqual((await core.listProducts({...query,now:new Date('2028-01-01T00:00:00Z')})).map(row=>row.id),[ids[0]]);
});
