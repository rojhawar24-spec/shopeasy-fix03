import {db,getRow,getRows,run,isLocalSqliteDatabase,isPostgresStaging,isPostgresPreview} from '../database.js';
import {buildMollieCredentialFingerprint,buildMollieRefundIdempotencyKey,formatProviderAmount} from './payment-providers.js';

// Foundation only: no HTTP endpoint, scheduled worker or real-money submission.
// Only disposable local SQLite or explicitly isolated PostgreSQL CI may use it.
const providerStates=new Set(['queued','pending','processing','refunded','failed','canceled']);
const terminalStates=new Set(['refunded','failed','canceled']);
const activeSql="status NOT IN ('refunded','failed','canceled')";
const validId=(id,prefix)=>typeof id==='string'&&id.length<=80&&new RegExp('^'+prefix+'_[A-Za-z0-9]+$').test(id);
function testOnly(){
  if(process.env.NODE_ENV!=='test'||process.env.VERCEL==='1'||isPostgresPreview||!(isLocalSqliteDatabase||isPostgresStaging))throw new Error('REFUND_LEDGER_TEST_MODE_REQUIRED');
}
function testFingerprint(apiKey){
  if(typeof apiKey!=='string'||!/^test_[A-Za-z0-9]+$/.test(apiKey))throw new Error('REFUND_TEST_MODE_REQUIRED');
  return buildMollieCredentialFingerprint(apiKey);
}
function publicIntent(row){
  return Object.freeze({id:row.id,orderId:Number(row.order_id),paymentId:row.payment_id,currency:row.currency,amountCents:Number(row.amount_cents),
    credentialFingerprint:row.credential_fingerprint,status:row.status,refundId:row.provider_refund_id,firstAttemptAtMs:row.first_attempt_at_ms===null?null:Number(row.first_attempt_at_ms)});
}
async function transaction(managerId,work){
  testOnly();
  if(!Number.isSafeInteger(managerId)||managerId<1)throw new Error('MANAGER_REQUIRED');
  const tx=await db.transaction('write');
  try{
    if(!await getRow("SELECT id FROM users WHERE id=? AND role='manager'",[managerId],tx))throw new Error('MANAGER_REQUIRED');
    const result=await work(tx);
    await tx.commit();
    return result;
  }catch(error){try{await tx.rollback();}catch{}throw error;}
}
async function orderAndBalance(orderId,amountCents,fingerprint,tx){
  const order=await getRow("SELECT id,status,payment_provider,payment_reference,payment_credential_fingerprint,currency,total_cents,provider_amount_refunded_cents,provider_amount_charged_back_cents FROM orders WHERE id=?",[orderId],tx);
  if(!order||order.payment_provider!=='mollie'||!validId(order.payment_reference,'tr')||!['paid','processing','shipped','completed'].includes(order.status))throw new Error('REFUND_ORDER_NOT_PAID');
  if(order.payment_credential_fingerprint!==fingerprint)throw new Error('REFUND_CREDENTIAL_CHANGED');
  formatProviderAmount(amountCents,order.currency);
  const total=Number(order.total_cents),providerRefunded=Number(order.provider_amount_refunded_cents),chargeback=Number(order.provider_amount_charged_back_cents);
  const recorded=Number((await getRow("SELECT COALESCE(SUM(refund_amount_cents),0) AS amount FROM order_returns WHERE order_id=? AND refund_recorded_at IS NOT NULL",[orderId],tx))?.amount);
  const completed=Number((await getRow("SELECT COALESCE(SUM(amount_cents),0) AS amount FROM mollie_refund_intents WHERE order_id=? AND status='refunded'",[orderId],tx))?.amount);
  if([total,providerRefunded,chargeback,recorded,completed].some(n=>!Number.isSafeInteger(n)||n<0)||chargeback!==0)throw new Error('REFUND_PROVIDER_BALANCE_UNVERIFIED');
  // Manual receipts cannot be reliably matched to provider refunds yet.
  if(recorded!==0)throw new Error('REFUND_MANUAL_RECONCILIATION_REQUIRED');
  if(amountCents>Math.max(0,total-Math.max(providerRefunded,completed)))throw new Error('REFUND_EXCEEDS_REMAINING');
  return order;
}
export async function prepareMollieRefundIntent({intentId,orderId,managerId,amountCents,apiKey}={}){
  buildMollieRefundIdempotencyKey(intentId);
  if(!Number.isSafeInteger(orderId)||orderId<1||!Number.isSafeInteger(amountCents)||amountCents<1)throw new Error('REFUND_INTENT_INVALID');
  const fingerprint=testFingerprint(apiKey);
  return transaction(managerId,async tx=>{
    const existing=await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx);
    if(existing){
      if(Number(existing.order_id)!==orderId||Number(existing.amount_cents)!==amountCents||existing.credential_fingerprint!==fingerprint||Number(existing.created_by_user_id)!==managerId)throw new Error('REFUND_INTENT_CONFLICT');
      return {created:false,intent:publicIntent(existing)};
    }
    if(await getRow("SELECT id FROM mollie_refund_intents WHERE order_id=? AND "+activeSql,[orderId],tx))throw new Error('REFUND_RECONCILIATION_REQUIRED');
    const order=await orderAndBalance(orderId,amountCents,fingerprint,tx);
    const insert=await run("INSERT INTO mollie_refund_intents(id,order_id,payment_id,currency,amount_cents,credential_fingerprint,status,created_by_user_id) VALUES(?,?,?,?,?,?,'prepared',?)",[intentId,orderId,order.payment_reference,order.currency,amountCents,fingerprint,managerId],tx);
    if(insert.changes!==1)throw new Error('REFUND_INTENT_NOT_SAVED');
    return {created:true,intent:publicIntent(await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx))};
  });
}
export async function beginMollieRefundSubmission({intentId,managerId,apiKey}={}){
  buildMollieRefundIdempotencyKey(intentId);
  const fingerprint=testFingerprint(apiKey);
  return transaction(managerId,async tx=>{
    const row=await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx);
    if(!row||row.status!=='prepared')throw new Error('REFUND_NOT_PREPARED');
    if(row.credential_fingerprint!==fingerprint)throw new Error('REFUND_CREDENTIAL_CHANGED');
    const order=await orderAndBalance(Number(row.order_id),Number(row.amount_cents),fingerprint,tx);
    if(order.payment_reference!==row.payment_id||order.currency!==row.currency)throw new Error('REFUND_INTENT_CONFLICT');
    const changed=await run("UPDATE mollie_refund_intents SET status='submitting',first_attempt_at_ms=?,updated_at=datetime('now') WHERE id=? AND status='prepared'",[Date.now(),intentId],tx);
    if(changed.changes!==1)throw new Error('REFUND_NOT_PREPARED');
    // A caller can send exactly one POST after this durable transition. A crash
    // leaves a submitting row, never an automatically retryable prepared row.
    return publicIntent(await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx));
  });
}
export async function markMollieRefundUncertain({intentId,managerId}={}){
  buildMollieRefundIdempotencyKey(intentId);
  return transaction(managerId,async tx=>{
    const row=await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx);
    if(!row||!['submitting','reconciliation_required'].includes(row.status))throw new Error('REFUND_STATE_INVALID');
    if(row.status==='submitting')await run("UPDATE mollie_refund_intents SET status='reconciliation_required',updated_at=datetime('now') WHERE id=? AND status='submitting'",[intentId],tx);
    return publicIntent(await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx));
  });
}
// Internal-only: observation must originate in the validated provider adapter.
// No browser request body may ever be passed here.
export async function recordMollieRefundObservation({intentId,managerId,observation}={}){
  buildMollieRefundIdempotencyKey(intentId);
  return transaction(managerId,async tx=>{
    const row=await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx);
    if(!row||row.status==='prepared')throw new Error('REFUND_STATE_INVALID');
    if(!observation||observation.intentId!==row.id||observation.credentialFingerprint!==row.credential_fingerprint||
      observation.paymentId!==row.payment_id||observation.currency!==row.currency||observation.amountCents!==Number(row.amount_cents)||
      !validId(observation.id,'re')||!providerStates.has(observation.status)||(row.provider_refund_id&&row.provider_refund_id!==observation.id))throw new Error('REFUND_OBSERVATION_MISMATCH');
    if(terminalStates.has(row.status)){
      if(row.status!==observation.status||row.provider_refund_id!==observation.id)throw new Error('REFUND_TERMINAL_STATE');
      return publicIntent(row);
    }
    const existing=await getRow('SELECT id FROM mollie_refund_intents WHERE provider_refund_id=? AND id<>?',[observation.id,intentId],tx);
    if(existing)throw new Error('REFUND_OBSERVATION_MISMATCH');
    const changed=await run("UPDATE mollie_refund_intents SET provider_refund_id=?,status=?,updated_at=datetime('now') WHERE id=? AND "+activeSql,[observation.id,observation.status,intentId],tx);
    if(changed.changes!==1)throw new Error('REFUND_STATE_INVALID');
    // Keep stock, order status and return records unchanged. Reconcile those
    // separately after provider success; a queued response is not a refund.
    return publicIntent(await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx));
  });
}
export async function getMollieRefundIntent({intentId,managerId}={}){
  buildMollieRefundIdempotencyKey(intentId);
  return transaction(managerId,async tx=>{
    const row=await getRow('SELECT * FROM mollie_refund_intents WHERE id=?',[intentId],tx);
    return row?publicIntent(row):null;
  });
}

export async function listMollieRefundIntentsForOrder({orderId,managerId}={}){
  if(!Number.isSafeInteger(orderId)||orderId<1)throw new Error('REFUND_ORDER_INVALID');
  return transaction(managerId,async tx=>{
    const order=await getRow("SELECT id,payment_provider,total_cents,provider_amount_refunded_cents,provider_amount_charged_back_cents FROM orders WHERE id=?",[orderId],tx);
    if(!order||order.payment_provider!=='mollie')throw new Error('REFUND_ORDER_INVALID');
    // Keep an active intent visible even if the order has many historical refunds.
    const rows=await getRows("SELECT * FROM mollie_refund_intents WHERE order_id=? ORDER BY CASE WHEN "+activeSql+" THEN 0 ELSE 1 END,created_at DESC,id DESC LIMIT 50",[orderId],tx);
    const totals=await getRow("SELECT COUNT(*) AS count,COALESCE(SUM(CASE WHEN status='refunded' THEN amount_cents ELSE 0 END),0) AS completed FROM mollie_refund_intents WHERE order_id=?",[orderId],tx);
    const recorded=Number((await getRow("SELECT COALESCE(SUM(refund_amount_cents),0) AS amount FROM order_returns WHERE order_id=? AND refund_recorded_at IS NOT NULL",[orderId],tx))?.amount);
    const total=Number(order.total_cents),reported=Number(order.provider_amount_refunded_cents),chargeback=Number(order.provider_amount_charged_back_cents),completed=Number(totals.completed);
    const valid=[total,reported,chargeback,completed,recorded].every(value=>Number.isSafeInteger(value)&&value>=0);
    const active=rows.some(row=>!terminalStates.has(row.status));
    const remaining=valid&&chargeback===0&&recorded===0&&!active?Math.max(0,total-Math.max(reported,completed)):0;
    // Do not hand credential fingerprints to a view or browser.
    const intents=rows.map(({id,amount_cents,currency,status,provider_refund_id,created_at,updated_at})=>({id,amountCents:Number(amount_cents),currency,status,refundId:provider_refund_id,createdAt:created_at,updatedAt:updated_at}));
    return {intents,count:Number(totals.count),completedCents:completed,localRemainingCents:remaining,hasActive:active};
  });
}
