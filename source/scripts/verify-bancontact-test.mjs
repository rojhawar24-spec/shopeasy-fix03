// Read-only evidence for an EXISTING Mollie test payment.
// Optional existing local SQLite evidence is opened read-only. No checkout
// creation, refund, database write, or live credential is permitted.
import {resolve} from 'node:path';
import {realpathSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {getMolliePayment,parseProviderAmount,parseMollieCheckoutPlan,validateMolliePaymentForOrder,buildMollieCredentialFingerprint,assertMolliePaymentCredentialMatchesOrder} from '../src/services/payment-providers.js';

// One SELECT observes the order and its transition counts in the same SQLite
// snapshot. Never import the application DB module (it can perform migrations).
// The caller must use an existing, isolated test store; no database URL or
// implicit production/fallback database is accepted.
async function readLocalOrder(sqlitePath,orderId){
  if(typeof sqlitePath!=='string'||!sqlitePath||/^\w+:\/\//i.test(sqlitePath)||/^file:/i.test(sqlitePath)||sqlitePath===':memory:')throw new Error('BANCONTACT_LOCAL_DATABASE_REQUIRED');
  const filename=realpathSync(resolve(sqlitePath));
  if(!statSync(filename).isFile())throw new Error('BANCONTACT_LOCAL_DATABASE_REQUIRED');
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(filename,{readOnly:true,enableLoadExtension:false});
  try{
    db.exec('PRAGMA query_only=ON');
    return db.prepare(`SELECT o.id,o.status,o.payment_provider,o.payment_reference,o.payment_credential_fingerprint,
      o.client_token,o.currency,o.total_cents,o.payment_instructions_snapshot,o.reservation_expires_at,
      (SELECT COUNT(*) FROM order_status_history h WHERE h.order_id=o.id AND h.to_status='paid') AS paid_count,
      (SELECT COUNT(*) FROM order_status_history h WHERE h.order_id=o.id AND h.from_status='pending' AND h.to_status='paid' AND h.actor_type='system' AND h.note='Payment confirmed by Mollie API') AS provider_paid_count,
      (SELECT COUNT(*) FROM order_status_history h WHERE h.order_id=o.id AND h.to_status='cancelled') AS cancelled_count,
      (SELECT COUNT(*) FROM order_status_history h WHERE h.order_id=o.id AND h.from_status='pending' AND h.to_status='cancelled' AND h.actor_type='system' AND h.note LIKE 'Provider payment not completed:%') AS provider_cancelled_count
      FROM orders o WHERE o.id=?`).get(Number(orderId));
  }finally{db.close();}
}

function verifyLocalOrder(order,{apiKey,orderId,paymentId,expectedCents,status}){
  if(!order||String(order.id)!==orderId||order.payment_provider!=='mollie'||
    order.payment_reference!==paymentId||order.currency!=='EUR'||order.total_cents!==expectedCents||
    order.payment_credential_fingerprint!==buildMollieCredentialFingerprint(apiKey)||
    typeof order.client_token!=='string'||order.reservation_expires_at!==null||
    parseMollieCheckoutPlan(order.payment_instructions_snapshot,'EUR',expectedCents)?.method!=='creditcard_bancontact')throw new Error('BANCONTACT_LOCAL_ORDER_MISMATCH');
  if(status==='paid'){
    if(!['paid','processing','shipped','completed'].includes(order.status)||order.paid_count!==1||order.provider_paid_count!==1||order.cancelled_count!==0)throw new Error('BANCONTACT_LOCAL_TRANSITION_MISMATCH');
  }else if(order.status!=='cancelled'||order.paid_count!==0||order.cancelled_count!==1||order.provider_cancelled_count!==1)throw new Error('BANCONTACT_LOCAL_TRANSITION_MISMATCH');
}


export async function verifyBancontactTestPayment({apiKey,orderId,paymentId,amount,status,sqlitePath}={}){
  if(typeof apiKey!=='string'||!/^test_[A-Za-z0-9]+$/.test(apiKey))throw new Error('BANCONTACT_TEST_KEY_REQUIRED');
  if(typeof orderId!=='string'||!/^[1-9]\d{0,14}$/.test(orderId)||
    typeof paymentId!=='string'||paymentId.length>80||!/^tr_[A-Za-z0-9]+$/.test(paymentId)||
    typeof amount!=='string'||!/^(0|[1-9]\d*)\.\d{2}$/.test(amount)||
    !['paid','failed','canceled','expired'].includes(status))throw new Error('BANCONTACT_EVIDENCE_INPUT_INVALID');
  const expectedCents=parseProviderAmount(amount,'EUR');
  if(expectedCents<1)throw new Error('BANCONTACT_EVIDENCE_INPUT_INVALID');
  // Fail before contacting the provider if the supplied local fixture cannot
  // prove the original test-key binding and expected financial transition.
  const localOptions={apiKey,orderId,paymentId,expectedCents,status};
  const localOrder=sqlitePath===undefined?null:await readLocalOrder(sqlitePath,orderId);
  if(sqlitePath!==undefined)verifyLocalOrder(localOrder,localOptions);
  const payment=await getMolliePayment(paymentId,{apiKey,nodeEnv:'test'});
  if(payment.resource!=='payment'||payment.mode!=='test'||payment.method!=='bancontact'||
    payment.status!==status||payment.amount?.currency!=='EUR'||typeof payment.amount?.value!=='string'||
    payment.metadata?.shopEasyOrderId!==orderId||
    typeof payment.metadata?.shopEasyCheckoutKey!=='string'||!/^[a-f0-9]{64}$/.test(payment.metadata.shopEasyCheckoutKey)||
    parseProviderAmount(payment.amount.value,'EUR')!==expectedCents)throw new Error('BANCONTACT_EVIDENCE_MISMATCH');
  if(localOrder){
    if(!validateMolliePaymentForOrder(payment,localOrder))throw new Error('BANCONTACT_LOCAL_ORDER_MISMATCH');
    assertMolliePaymentCredentialMatchesOrder(payment,localOrder);
  }
  // The local state check is not proof of actual webhook transport, stock
  // reconciliation, guest isolation, or a full production acceptance test.
  // Never print the local row, database path, secret, token or provider payload.
  return Object.freeze({mode:'test',method:'bancontact',status,currency:'EUR',amountCents:expectedCents,providerEvidence:'verified',
    storefrontEvidence:localOrder?'local-order-transition-verified':'requires-separate-verification'});
}

export async function main(args=process.argv.slice(2),env=process.env){
  if(args.length!==4&&(args.length!==6||args[4]!=='--sqlite'||!args[5])){
    console.error('Usage: node scripts/verify-bancontact-test.mjs ORDER_ID PAYMENT_ID AMOUNT_EUR STATUS [--sqlite EXISTING_TEST_DATABASE]');
    return 2;
  }
  try{
    const [orderId,paymentId,amount,status]=args;
    const evidence=await verifyBancontactTestPayment({apiKey:env.MOLLIE_API_KEY,orderId,paymentId,amount,status,...(args.length===6?{sqlitePath:args[5]}:{})});
    console.log(JSON.stringify(evidence));
    return 0;
  }catch{
    // Do not print arbitrary error messages, which could contain sensitive data.
    console.error('Bancontact test evidence not verified. Check the test credential, existing payment reference, expected amount and status. No payment was created or changed.');
    return 1;
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)process.exitCode=await main();
