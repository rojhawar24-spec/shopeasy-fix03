// Read-only evidence for an EXISTING Mollie test payment.
// No database access, checkout creation, refund, or live credential is permitted.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {getMolliePayment,parseProviderAmount} from '../src/services/payment-providers.js';

export async function verifyBancontactTestPayment({apiKey,orderId,paymentId,amount,status}={}){
  if(typeof apiKey!=='string'||!/^test_[A-Za-z0-9]+$/.test(apiKey))throw new Error('BANCONTACT_TEST_KEY_REQUIRED');
  if(typeof orderId!=='string'||!/^[1-9]\d{0,14}$/.test(orderId)||
    typeof paymentId!=='string'||paymentId.length>80||!/^tr_[A-Za-z0-9]+$/.test(paymentId)||
    typeof amount!=='string'||!/^(0|[1-9]\d*)\.\d{2}$/.test(amount)||
    !['paid','failed','canceled','expired'].includes(status))throw new Error('BANCONTACT_EVIDENCE_INPUT_INVALID');
  const expectedCents=parseProviderAmount(amount,'EUR');
  if(expectedCents<1)throw new Error('BANCONTACT_EVIDENCE_INPUT_INVALID');
  const payment=await getMolliePayment(paymentId,{apiKey,nodeEnv:'test'});
  if(payment.resource!=='payment'||payment.mode!=='test'||payment.method!=='bancontact'||
    payment.status!==status||payment.amount?.currency!=='EUR'||typeof payment.amount?.value!=='string'||
    payment.metadata?.shopEasyOrderId!==orderId||
    typeof payment.metadata?.shopEasyCheckoutKey!=='string'||!/^[a-f0-9]{64}$/.test(payment.metadata.shopEasyCheckoutKey)||
    parseProviderAmount(payment.amount.value,'EUR')!==expectedCents)throw new Error('BANCONTACT_EVIDENCE_MISMATCH');
  // Do not print secrets, raw provider payloads, checkout links, or customer data.
  // This is provider-side evidence, not proof of webhook delivery or DB settlement.
  return Object.freeze({mode:'test',method:'bancontact',status,currency:'EUR',amountCents:expectedCents,providerEvidence:'verified',storefrontEvidence:'requires-separate-verification'});
}

export async function main(args=process.argv.slice(2),env=process.env){
  if(args.length!==4){
    console.error('Usage: node scripts/verify-bancontact-test.mjs ORDER_ID PAYMENT_ID AMOUNT_EUR STATUS');
    return 2;
  }
  try{
    const [orderId,paymentId,amount,status]=args;
    const evidence=await verifyBancontactTestPayment({apiKey:env.MOLLIE_API_KEY,orderId,paymentId,amount,status});
    console.log(JSON.stringify(evidence));
    return 0;
  }catch{
    // Do not print arbitrary error messages, which could contain sensitive data.
    console.error('Bancontact test evidence not verified. Check the test credential, existing payment reference, expected amount and status. No payment was created or changed.');
    return 1;
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)process.exitCode=await main();
