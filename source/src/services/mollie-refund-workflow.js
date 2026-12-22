import {getOrder} from '../db.js';
import {buildMollieCredentialFingerprint,createMollieTestRefund,findMollieRefundForIntent,getMollieRefund} from './payment-providers.js';
import {beginMollieRefundSubmission,getMollieRefundIntent,markMollieRefundUncertain,recordMollieRefundObservation} from './mollie-refund-ledger.js';

// Test-only orchestration. The ledger independently checks the database/runtime
// and Manager role before either workflow can perform an external request.
function requireTestMode(apiKey,testRefundEnabled){
  if(testRefundEnabled!==true||process.env.NODE_ENV!=='test'||typeof apiKey!=='string'||!/^test_[A-Za-z0-9]+$/.test(apiKey))throw new Error('REFUND_TEST_MODE_REQUIRED');
}
function assertCredential(intent,apiKey){
  if(intent.credentialFingerprint!==buildMollieCredentialFingerprint(apiKey))throw new Error('REFUND_CREDENTIAL_CHANGED');
}
const terminal=new Set(['refunded','failed','canceled']);

export async function submitPreparedMollieTestRefund({intentId,managerId,apiKey,testRefundEnabled=false}={}){
  requireTestMode(apiKey,testRefundEnabled);
  // Only the winner of the durable prepared -> submitting transition can POST.
  // Never catch a rejected claim and accidentally reopen its submission.
  const intent=await beginMollieRefundSubmission({intentId,managerId,apiKey});
  try{
    const order=await getOrder(intent.orderId);
    const observation=await createMollieTestRefund({order,intent,apiKey,nodeEnv:'test',testRefundEnabled:true});
    return await recordMollieRefundObservation({intentId,managerId,observation});
  }catch(error){
    // If even this write fails, the already committed submitting state remains
    // locked. No retry, reset or release is performed based on an API error.
    try{await markMollieRefundUncertain({intentId,managerId});}catch{}
    throw error;
  }
}

export async function reconcileMollieTestRefund({intentId,managerId,apiKey,testRefundEnabled=false}={}){
  requireTestMode(apiKey,testRefundEnabled);
  let intent=await getMollieRefundIntent({intentId,managerId});
  if(!intent||intent.status==='prepared')throw new Error('REFUND_STATE_INVALID');
  assertCredential(intent,apiKey);
  if(terminal.has(intent.status))return {found:true,intent};
  // Submitting may also mean a process died after sending the original POST.
  // Mark it uncertain before reading the provider. This never grants a new claim.
  if(intent.status==='submitting'){
    try{intent=await markMollieRefundUncertain({intentId,managerId});}
    catch(error){
      if(error?.message!=='REFUND_STATE_INVALID')throw error;
      // Another authorized reconciliation may already have resolved the row.
      intent=await getMollieRefundIntent({intentId,managerId});
      if(!intent||intent.status==='prepared'||intent.status==='submitting')throw error;
      assertCredential(intent,apiKey);
      if(terminal.has(intent.status))return {found:true,intent};
    }
  }
  const order=await getOrder(intent.orderId);
  const options={order,intent,apiKey,nodeEnv:'test'};
  const observation=intent.refundId?await getMollieRefund({...options,refundId:intent.refundId}):await findMollieRefundForIntent(options);
  if(!observation){
    // No match is NOT proof that the original POST failed. Keep the financial
    // hold and check the current row in case a concurrent observation won.
    const current=await getMollieRefundIntent({intentId,managerId});
    if(!current)throw new Error('REFUND_STATE_INVALID');
    return {found:Boolean(current.refundId),intent:current};
  }
  return {found:true,intent:await recordMollieRefundObservation({intentId,managerId,observation})};
}
