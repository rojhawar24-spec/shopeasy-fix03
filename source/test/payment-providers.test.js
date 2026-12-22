import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PAYMENT_MODES, PAYMENT_PROVIDER_DIRECTORY, MOLLIE_MERCHANT_COUNTRIES,
  getPaymentProviderStatus, isPublicHttpsBaseUrl, normalizePaymentMode,
  normalizePaymentProvider, formatProviderAmount, parseProviderAmount,
  createMollieCardPayment, getMolliePayment, validateMolliePaymentForOrder, buildMollieIdempotencyKey, buildMollieCredentialFingerprint, resolveMollieNodeEnvironment, validateMollieRecoveryForOrder, buildMollieCheckoutPlan, parseMollieCheckoutPlan, assertMolliePaymentCredentialMatchesOrder, verifyMollieBancontactAvailability
} from '../src/services/payment-providers.js';

const valid = {
  mode: PAYMENT_MODES.CASH_AND_CARD,
  provider: 'mollie',
  merchantCountry: 'BE',
  currency: 'EUR',
  apiKey: 'live_example123',
  baseUrl: 'https://shop.example.com',
  nodeEnv: 'production',
  liveMerchantApproved: true
};

test('COD is the default and unknown settings fail back to a safe value', () => {
  assert.equal(normalizePaymentMode('unexpected'), PAYMENT_MODES.CASH_ON_DELIVERY);
  assert.equal(normalizePaymentProvider('unexpected'), 'none');
  const status = getPaymentProviderStatus({ mode: 'cash_on_delivery', provider: 'none' });
  assert.equal(status.checkoutCardEnabled, false);
  assert.equal(status.status, 'cod_only');
});

test('Mollie card checkout requires a supported legal merchant country, currency, public HTTPS and production live key', () => {
  assert.equal(MOLLIE_MERCHANT_COUNTRIES.has('BE'), true);
  assert.equal(MOLLIE_MERCHANT_COUNTRIES.has('SY'), false);
  assert.equal(getPaymentProviderStatus(valid).checkoutCardEnabled, true);
  const withoutLiveApproval = getPaymentProviderStatus({ ...valid, liveMerchantApproved: false });
  assert.equal(withoutLiveApproval.checkoutCardEnabled, false);
  assert.equal(withoutLiveApproval.status, 'live_merchant_approval_required');
  assert.equal(withoutLiveApproval.checks.liveMerchantApproved, false);
  assert.equal(getPaymentProviderStatus({ ...valid, merchantCountry: 'SY' }).checkoutCardEnabled, false);
  assert.equal(getPaymentProviderStatus({ ...valid, currency: 'IQD' }).checkoutCardEnabled, false);
  assert.equal(getPaymentProviderStatus({ ...valid, baseUrl: 'http://shop.example.com' }).checkoutCardEnabled, false);
  assert.equal(getPaymentProviderStatus({ ...valid, apiKey: 'test_example123' }).checkoutCardEnabled, false);
  assert.equal(getPaymentProviderStatus({ ...valid, nodeEnv: 'development' }).checkoutCardEnabled, false);
});

test('test credentials are allowed only when staging explicitly opts in and never in production', () => {
  const testConfig = { ...valid, apiKey: 'test_example123', nodeEnv: 'development' };
  assert.equal(getPaymentProviderStatus(testConfig).checkoutCardEnabled, false);
  assert.equal(getPaymentProviderStatus({ ...testConfig, testCheckoutEnabled: true }).checkoutCardEnabled, true);
  assert.equal(getPaymentProviderStatus({ ...testConfig, nodeEnv: 'production', testCheckoutEnabled: true }).checkoutCardEnabled, false);
  assert.equal(getPaymentProviderStatus({ ...valid, liveMerchantApproved: false, apiKey: 'live_example123' }).checkoutCardEnabled, false);
});

test('public URL policy rejects localhost, IP addresses, credential URLs and non-HTTPS', () => {
  assert.equal(isPublicHttpsBaseUrl('https://shop.example.com'), true);
  assert.equal(isPublicHttpsBaseUrl('http://shop.example.com'), false);
  assert.equal(isPublicHttpsBaseUrl('https://localhost:3000'), false);
  assert.equal(isPublicHttpsBaseUrl('https://127.0.0.1'), false);
  assert.equal(isPublicHttpsBaseUrl('https://user:pass@shop.example.com'), false);
  assert.equal(isPublicHttpsBaseUrl('https://shop.example.com/path'), false);
});

test('provider directory gives official onboarding URLs but marks non-Mollie providers as not integrated', () => {
  const byId = new Map(PAYMENT_PROVIDER_DIRECTORY.map(item => [item.id, item]));
  for (const id of ['paytabs', 'fib', 'iyzico', 'zaincash', 'stripe']) {
    assert.equal(byId.get(id)?.integrated, false);
    assert.match(byId.get(id)?.onboardingUrl || '', /^https:\/\//);
    assert.match(byId.get(id)?.supportUrl || '', /^https:\/\//);
  }
  assert.match(byId.get('fib')?.contactInfo || '', /customer_care@fib\.iq/);
  assert.equal(byId.get('fib')?.contactEmail, 'customer_care@fib.iq');
  assert.equal(byId.get('fib')?.contactPhone, '6977');
  assert.equal(byId.get('iyzico')?.contactPhone, '+90 216 599 01 00');
});

test('Mollie amount formatting respects supported zero- and two-decimal currencies and rejects unsupported IQD', () => {
  assert.equal(formatProviderAmount(1234, 'EUR'), '12.34');
  assert.equal(parseProviderAmount('12.34', 'EUR'), 1234);
  assert.equal(formatProviderAmount(1200, 'JPY'), '1200');
  assert.equal(parseProviderAmount('1200', 'JPY'), 1200);
  assert.equal(formatProviderAmount(1234, 'USD'), '12.34');
  assert.equal(parseProviderAmount('12.34', 'USD'), 1234);
  assert.equal(formatProviderAmount(1234, 'RUB'), '12.34');
  assert.equal(parseProviderAmount('12.34', 'RUB'), 1234);
  assert.throws(() => formatProviderAmount(1234, 'UAH'), /PAYMENT_CURRENCY_UNSUPPORTED/);
  assert.throws(() => formatProviderAmount(1234, 'BGN'), /PAYMENT_CURRENCY_UNSUPPORTED/);
  assert.throws(() => formatProviderAmount(12000, 'IQD'), /PAYMENT_CURRENCY_UNSUPPORTED/);
  assert.throws(() => parseProviderAmount('12.123', 'IQD'), /PAYMENT_CURRENCY_UNSUPPORTED/);
  assert.throws(() => parseProviderAmount('12.345', 'EUR'), /PAYMENT_AMOUNT_INVALID/);
  assert.throws(() => formatProviderAmount(0, 'EUR'), /PAYMENT_AMOUNT_INVALID/);
});

test('payment verification refuses mismatched order, reference, provider, metadata, amount or currency', () => {
  const order = { id: 41, payment_provider: 'mollie', payment_reference: 'tr_abcd1234', currency: 'EUR', total_cents: 1234 };
  const payment = { id: 'tr_abcd1234', metadata: { shopEasyOrderId: '41' }, amount: { currency: 'EUR', value: '12.34' } };
  assert.equal(validateMolliePaymentForOrder(payment, order), true);
  assert.equal(validateMolliePaymentForOrder({ ...payment, amount: { currency: 'EUR', value: '99.00' } }, order), false);
  assert.equal(validateMolliePaymentForOrder({ ...payment, amount: { currency: 'USD', value: '12.34' } }, order), false);
  assert.equal(validateMolliePaymentForOrder({ ...payment, metadata: { shopEasyOrderId: '42' } }, order), false);
  assert.equal(validateMolliePaymentForOrder(payment, { ...order, payment_provider: 'cash_on_delivery' }), false);
});

test('production Mollie payment creation independently fails closed without live merchant approval', async () => {
  await assert.rejects(() => createMollieCardPayment({
    orderId: 41, totalMinorUnits: 1234, currency: 'EUR', baseUrl: 'https://shop.example.com',
    apiKey: 'live_example123', nodeEnv: 'production', liveMerchantApproved: false
  }), /PAYMENT_LIVE_MERCHANT_APPROVAL_REQUIRED/);
});

test('manager settings persist private bank contacts and hosted checkout never asks ShopEasy for card details', () => {
  const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  const settings = fs.readFileSync(new URL('../views/admin/settings.ejs', import.meta.url), 'utf8');
  const checkout = fs.readFileSync(new URL('../views/checkout.ejs', import.meta.url), 'utf8');
  assert.match(server, /payment_mode:paymentMode/);
  assert.match(server, /payment_provider:paymentProvider/);
  assert.match(server, /bank_contact_name:bankContactName/);
  assert.match(server, /bank_contact_email:bankContactEmail/);
  assert.match(server, /bank_contact_phone:bankContactPhone/);
  assert.match(server, /bank_contact_reference:bankContactReference/);
  assert.match(server, /app\.get\('\/admin\/settings',requireManager/);
  assert.match(settings, /PRIVATE MANAGER NOTES/);
  assert.match(settings, /mailto:<%= provider\.contactEmail %>/);
  assert.match(settings, /href=\"tel:<%= String\(provider\.contactPhone\)\.replace/);
  assert.match(settings, /provider-direct-contacts/);
  assert.doesNotMatch(settings, /name="MOLLIE_API_KEY"|name="apiSecret"/i);
  assert.doesNotMatch(checkout, /name="(?:cardNumber|card_number|cvv|cvc|expiry)"/i);
});


test('Mollie hosted checkout request uses exact server amount, supported locale, safe return URLs and server webhook', async () => {
  const originalFetch = globalThis.fetch;
  let recorded = null;
  globalThis.fetch = async (url, init) => {
    recorded = { url: String(url), init };
    return new Response(JSON.stringify({
      id: 'tr_AbC123xyz',
      mode: 'test',
      status: 'open',
      amount: { currency: 'EUR', value: '12.34' },
      metadata: { shopEasyOrderId: '41', shopEasyCheckoutKey: buildMollieIdempotencyKey('abcdefgh12345678_abcdefgh12345678') },
      _links: { checkout: { href: 'https://www.mollie.com/checkout/select-method/example' } }
    }), { status: 201, headers: { 'content-type': 'application/json' } });
  };
  try {
    const payment = await createMollieCardPayment({
      orderId: 41, totalMinorUnits: 1234, currency: 'EUR', baseUrl: 'https://shop.example.com',
      apiKey: 'test_example123', nodeEnv: 'development', locale: 'ckb', clientToken: 'abcdefgh12345678_abcdefgh12345678'
    });
    assert.equal(payment.id, 'tr_AbC123xyz');
    assert.equal(payment.checkoutUrl, 'https://www.mollie.com/checkout/select-method/example');
    assert.equal(recorded.url, 'https://api.mollie.com/v2/payments');
    assert.equal(recorded.init.method, 'POST');
    assert.equal(recorded.init.redirect, 'error', 'Mollie API requests must not follow redirects with credentials');
    assert.equal(recorded.init.headers.Authorization, 'Bearer test_example123');
    assert.equal(recorded.init.headers['Idempotency-Key'], buildMollieIdempotencyKey('abcdefgh12345678_abcdefgh12345678'));
    assert.equal(recorded.init.headers['Idempotency-Key'].length, 64);
    const body = JSON.parse(recorded.init.body);
    assert.deepEqual(body.amount, { currency: 'EUR', value: '12.34' });
    assert.equal(body.method, 'creditcard');
    assert.equal(body.locale, 'en_GB');
    assert.equal(body.redirectUrl, 'https://shop.example.com/checkout/success?order=41&payment=return');
    assert.equal(body.cancelUrl, 'https://shop.example.com/checkout/success?order=41&payment=cancelled');
    assert.equal(body.webhookUrl, 'https://shop.example.com/payments/mollie/webhook');
    assert.deepEqual(body.metadata, { shopEasyOrderId: '41', shopEasyCheckoutKey:buildMollieIdempotencyKey('abcdefgh12345678_abcdefgh12345678') });
    assert.notEqual(body.metadata.shopEasyCheckoutKey,'abcdefgh12345678_abcdefgh12345678');

    // The Dutch UI is specifically nl-BE in ShopEasy. Mollie explicitly supports
    // nl_BE, so never silently send Belgian Dutch customers to an English page.
    await createMollieCardPayment({
      orderId: 41, totalMinorUnits: 1234, currency: 'EUR', baseUrl: 'https://shop.example.com',
      apiKey: 'test_example123', nodeEnv: 'development', locale: 'nl', clientToken: 'abcdefgh12345678_abcdefgh12345678'
    });
    assert.equal(JSON.parse(recorded.init.body).locale, 'nl_BE');
    // The French locale is supported by Mollie. Check that the French customer
    // is not silently sent to an English hosted payment page.
    await createMollieCardPayment({
      orderId: 41, totalMinorUnits: 1234, currency: 'EUR', baseUrl: 'https://shop.example.com',
      apiKey: 'test_example123', nodeEnv: 'development', locale: 'fr', clientToken: 'abcdefgh12345678_abcdefgh12345678'
    });
    assert.equal(JSON.parse(recorded.init.body).locale, 'fr_BE');
    assert.equal(Object.keys(body).some(key => /card.?number|cvv|cvc|expiry/i.test(key)), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Mollie hosted checkout rejects a lookalike domain returned as the checkout URL', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    id: 'tr_AbC123xyz', mode: 'test', status: 'open', amount: { currency: 'EUR', value: '12.34' },
    metadata: { shopEasyOrderId: '41' },
    _links: { checkout: { href: 'https://www.mollie.com.attacker.example/checkout' } }
  }), { status: 201, headers: { 'content-type': 'application/json' } });
  try {
    await assert.rejects(() => createMollieCardPayment({
      orderId: 41, totalMinorUnits: 1234, currency: 'EUR', baseUrl: 'https://shop.example.com',
      apiKey: 'test_example123', nodeEnv: 'development', clientToken: 'abcdefgh12345678_abcdefgh12345678'
    }), /PAYMENT_PROVIDER_INVALID_RESPONSE/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Mollie checkout URL rejects non-default ports even on a trusted hostname', async () => {
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({
    id:'tr_AbC123xyz',mode:'test',status:'open',amount:{currency:'EUR',value:'12.34'},
    metadata:{shopEasyOrderId:'41'},_links:{checkout:{href:'https://www.mollie.com:8443/checkout/example'}}
  }),{status:201,headers:{'content-type':'application/json'}});
  try {
    await assert.rejects(()=>createMollieCardPayment({orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:'abcdefgh12345678_abcdefgh12345678'}),/PAYMENT_PROVIDER_INVALID_RESPONSE/);
  } finally { globalThis.fetch=originalFetch; }
});

test('Mollie status lookup validates the payment ID and reads status from the official API', async () => {
  const originalFetch = globalThis.fetch;
  let recorded = null;
  globalThis.fetch = async (url, init) => {
    recorded = { url: String(url), init };
    return new Response(JSON.stringify({ id: 'tr_AbC123xyz', mode: 'test', status: 'paid' }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  try {
    const payment = await getMolliePayment('tr_AbC123xyz', { apiKey: 'test_example123', nodeEnv: 'development' });
    assert.equal(payment.status, 'paid');
    assert.equal(recorded.url, 'https://api.mollie.com/v2/payments/tr_AbC123xyz');
    assert.equal(recorded.init.method, 'GET');
    assert.equal(recorded.init.redirect, 'error', 'Mollie API requests must not follow redirects with credentials');
    await assert.rejects(() => getMolliePayment('https://attacker.example/tr_AbC123xyz', {
      apiKey: 'test_example123', nodeEnv: 'development'
    }), /PAYMENT_REFERENCE_INVALID/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('Mollie credential fingerprint is stable, secret-free and changes on key rotation', () => {
  const first=buildMollieCredentialFingerprint('test_example123');
  assert.equal(first,buildMollieCredentialFingerprint('test_example123'));
  assert.match(first,/^[a-f0-9]{64}$/);
  assert.notEqual(first,'test_example123');
  assert.notEqual(first,buildMollieCredentialFingerprint('test_rotated456'));
  assert.notEqual(first,buildMollieCredentialFingerprint('live_example123'));
  assert.throws(()=>buildMollieCredentialFingerprint(''),/PAYMENT_PROVIDER_NOT_CONFIGURED/);
});

test('Mollie idempotency key is stable, opaque, and rejects malformed client tokens', () => {
  const token='abcdefgh12345678_abcdefgh12345678';
  const first=buildMollieIdempotencyKey(token);
  assert.equal(first,buildMollieIdempotencyKey(token));
  assert.equal(first.length,64);
  assert.match(first,/^[a-f0-9]{64}$/);
  assert.notEqual(first,token);
  assert.notEqual(first,buildMollieIdempotencyKey(token+'x'));
  assert.throws(()=>buildMollieIdempotencyKey('short'),/PAYMENT_IDEMPOTENCY_KEY_INVALID/);
});

test('Mollie create validates response mode against the API key and rejects uncertain statuses', async () => {
  const originalFetch=globalThis.fetch;
  const base={id:'tr_AbC123xyz',mode:'live',status:'open',amount:{currency:'EUR',value:'12.34'},metadata:{shopEasyOrderId:'41'},_links:{checkout:{href:'https://www.mollie.com/checkout/example'}}};
  try {
    globalThis.fetch=async()=>new Response(JSON.stringify(base),{status:201,headers:{'content-type':'application/json'}});
    await assert.rejects(()=>createMollieCardPayment({orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:'abcdefgh12345678_abcdefgh12345678'}),/PAYMENT_PROVIDER_MODE_MISMATCH/);
    globalThis.fetch=async()=>new Response(JSON.stringify({...base,mode:'test',status:'paid'}),{status:201,headers:{'content-type':'application/json'}});
    await assert.rejects(()=>createMollieCardPayment({orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:'abcdefgh12345678_abcdefgh12345678'}),/PAYMENT_PROVIDER_INVALID_RESPONSE/);
  } finally { globalThis.fetch=originalFetch; }
});

test('Mollie transient API failures are classified safely and conflicts remain retryable', async () => {
  const originalFetch=globalThis.fetch;
  try {
    globalThis.fetch=async()=>new Response(JSON.stringify({error:'conflict'}),{status:409,headers:{'content-type':'application/json'}});
    await assert.rejects(()=>createMollieCardPayment({orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:'abcdefgh12345678_abcdefgh12345678'}),/PAYMENT_PROVIDER_CONFLICT/);
    globalThis.fetch=async()=>new Response(JSON.stringify({error:'rate-limited'}),{status:429,headers:{'content-type':'application/json'}});
    await assert.rejects(()=>createMollieCardPayment({orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:'abcdefgh12345678_abcdefgh12345678'}),/PAYMENT_PROVIDER_UNAVAILABLE/);
  } finally { globalThis.fetch=originalFetch; }
});

test('Mollie payment status lookups reject mode mismatch', async () => {
  const originalFetch=globalThis.fetch;
  try {
    globalThis.fetch=async()=>new Response(JSON.stringify({id:'tr_AbC123xyz',mode:'live',status:'paid'}),{status:200,headers:{'content-type':'application/json'}});
    await assert.rejects(()=>getMolliePayment('tr_AbC123xyz',{apiKey:'test_example123',nodeEnv:'development'}),/PAYMENT_PROVIDER_MODE_MISMATCH/);
  } finally { globalThis.fetch=originalFetch; }
});


test('Mollie API response parsing is bounded to 64 KiB', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('x'.repeat(70 * 1024), { status: 200 });
  try {
    await assert.rejects(
      () => getMolliePayment('tr_AbC123xyz', { apiKey: 'test_example123', nodeEnv: 'development' }),
      /PAYMENT_PROVIDER_RESPONSE_TOO_LARGE/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('deployment restriction overrides otherwise valid live card configuration', () => {
  const valid={mode:'cash_and_card',provider:'mollie',merchantCountry:'BE',currency:'EUR',apiKey:'live_fixture123',baseUrl:'https://shop.example.com',nodeEnv:'production',liveMerchantApproved:true};
  assert.equal(getPaymentProviderStatus(valid).checkoutCardEnabled,true);
  const blocked=getPaymentProviderStatus({...valid,deploymentAllowsCardCheckout:false});
  assert.equal(blocked.checkoutCardEnabled,false);
  assert.equal(blocked.status,'deployment_card_checkout_disabled');
  assert.equal(blocked.checks.deploymentAllowsCardCheckout,false);
  assert.match(blocked.message,/cash on delivery only/);
  assert.equal(getPaymentProviderStatus({...valid,mode:'cash_on_delivery',deploymentAllowsCardCheckout:false}).status,'cod_only');
});

test('optimized Vercel preview and development builds never inherit the live payment environment',()=>{
  assert.equal(resolveMollieNodeEnvironment({nodeEnv:'production',vercelEnv:'preview'}),'development');
  assert.equal(resolveMollieNodeEnvironment({nodeEnv:'production',vercelEnv:'development'}),'development');
  assert.equal(resolveMollieNodeEnvironment({nodeEnv:'production',vercelEnv:'production'}),'production');
  assert.equal(resolveMollieNodeEnvironment({cloudflareWorker:true}),'production');
  assert.equal(resolveMollieNodeEnvironment({}),'development');
  assert.equal(getPaymentProviderStatus({...valid,nodeEnv:'development',testCheckoutEnabled:true}).checks.apiKeyConfigured,false);
});
test('Mollie adapter rejects wrong-environment credentials before performing ANY HTTP request',async()=>{
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw Error('Network must never be reached');};
  try{
    const options={orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',clientToken:'abcdefgh12345678_abcdefgh12345678',liveMerchantApproved:true};
    for(const [apiKey,nodeEnv] of [['live_example123','development'],['live_example123','test'],['test_example123','production']]){
      await assert.rejects(()=>createMollieCardPayment({...options,apiKey,nodeEnv}),/PAYMENT_PROVIDER_NOT_CONFIGURED/);
      await assert.rejects(()=>getMolliePayment('tr_AbC123xyz',{apiKey,nodeEnv}),/PAYMENT_PROVIDER_NOT_CONFIGURED/);
    }
    assert.equal(calls,0);
  }finally{globalThis.fetch=originalFetch;}
});
test('provider lookup never coerces arrays or truncates overlong payment references',async()=>{
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw Error('Network must never be reached');};
  try{
    for(const id of [['tr_AbC123xyz'],{id:'tr_AbC123xyz'},'tr_'+'a'.repeat(78)]){
      await assert.rejects(()=>getMolliePayment(id,{apiKey:'test_example123'}),/PAYMENT_REFERENCE_INVALID/);
    }
    assert.equal(calls,0);
  }finally{globalThis.fetch=originalFetch;}
});
test('Mollie response identifiers must be strings and key whitespace is normalized consistently',async()=>{
  const originalFetch=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response(JSON.stringify({id:['tr_AbC123xyz'],mode:'test',status:'paid'}),{status:200});
    await assert.rejects(()=>getMolliePayment('tr_AbC123xyz',{apiKey:'test_example123'}),/PAYMENT_PROVIDER_INVALID_RESPONSE/);
    globalThis.fetch=async()=>new Response(JSON.stringify({id:'tr_AbC123xyz',mode:'test',status:'paid'}),{status:200});
    assert.equal((await getMolliePayment('tr_AbC123xyz',{apiKey:' test_example123 '})).status,'paid');
  }finally{globalThis.fetch=originalFetch;}
});

test('unbound payment recovery needs checkout proof, but bound legacy payments remain verifiable',()=>{
  const token='recovery-fixture-checkout-token-01';
  const order={id:41,status:'pending',client_token:token,payment_provider:'mollie',payment_reference:null,currency:'EUR',total_cents:1234};
  const payment={id:'tr_recoveryFixture',metadata:{shopEasyOrderId:'41',shopEasyCheckoutKey:buildMollieIdempotencyKey(token)},amount:{currency:'EUR',value:'12.34'}};
  const legacy={...payment,metadata:{shopEasyOrderId:'41'}};
  assert.equal(validateMollieRecoveryForOrder(payment,order),true);
  assert.equal(validateMollieRecoveryForOrder(legacy,order),false);
  assert.equal(validateMollieRecoveryForOrder({...payment,metadata:{...payment.metadata,shopEasyCheckoutKey:buildMollieIdempotencyKey('another-fixture-checkout-token-01')}},order),false);
  assert.equal(validateMollieRecoveryForOrder(payment,{...order,status:'cancelled'}),false);
  assert.equal(validateMollieRecoveryForOrder(payment,{...order,payment_reference:'tr_other'}),false);
  assert.equal(validateMollieRecoveryForOrder(legacy,{...order,payment_reference:payment.id}),true);
  assert.equal(validateMollieRecoveryForOrder({...payment,amount:{currency:'EUR',value:'12.35'}},order),false);
});
test('new payment creation refuses a response that omits or changes checkout proof',async()=>{
  const originalFetch=globalThis.fetch;
  try {
    const base={id:'tr_AbC123xyz',mode:'test',status:'open',amount:{currency:'EUR',value:'12.34'},_links:{checkout:{href:'https://www.mollie.com/checkout/example'}}};
    const options={orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:'abcdefgh12345678_abcdefgh12345678'};
    for(const metadata of [{shopEasyOrderId:'41'},{shopEasyOrderId:'41',shopEasyCheckoutKey:'0'.repeat(64)}]){
      globalThis.fetch=async()=>new Response(JSON.stringify({...base,metadata}),{status:201});
      await assert.rejects(()=>createMollieCardPayment(options),/PAYMENT_PROVIDER_INVALID_RESPONSE/);
    }
  }finally{globalThis.fetch=originalFetch;}
});

test('Bancontact selection is explicit, EUR-only, bounded and immutable in the persisted plan',()=>{
  const base={currency:'EUR',totalMinorUnits:1234,baseUrl:'https://shop.example.com',locale:'nl',bancontactEnabled:true};
  const plan=buildMollieCheckoutPlan(base);
  assert.equal(plan.method,'creditcard_bancontact');
  assert.deepEqual(parseMollieCheckoutPlan(JSON.stringify(plan),'EUR',1234),plan);
  assert.equal(buildMollieCheckoutPlan({...base,currency:'USD'}).method,'creditcard');
  assert.equal(buildMollieCheckoutPlan({...base,totalMinorUnits:1}).method,'creditcard');
  assert.equal(buildMollieCheckoutPlan({...base,bancontactEnabled:false}).method,'creditcard');
  assert.equal(parseMollieCheckoutPlan('', 'EUR',1234),null);
  assert.equal(parseMollieCheckoutPlan({...plan,method:'paypal'},'EUR',1234),null);
  assert.equal(parseMollieCheckoutPlan(plan,'EUR',1235),null);
  assert.equal(parseMollieCheckoutPlan({...plan,baseUrl:'https://shop.example.com/other'},'EUR',1234),null);
});
test('Mollie hosted payment sends only the configured method allowlist and rejects unapproved methods',async()=>{
  const originalFetch=globalThis.fetch;
  const token='abcdefgh12345678_abcdefgh12345678';
  let calls=0;
  let actualMethod='bancontact';
  const options={orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:token,paymentMethodSet:'creditcard_bancontact'};
  try{
    globalThis.fetch=async(url,init)=>{
      calls++;
      const body=JSON.parse(init.body);
      assert.deepEqual(body.method,['creditcard','bancontact']);
      return new Response(JSON.stringify({id:'tr_bancontactFixture',mode:'test',status:'open',method:actualMethod,amount:body.amount,metadata:body.metadata,_links:{checkout:{href:'https://www.mollie.com/checkout/example'}}}),{status:201});
    };
    assert.equal((await createMollieCardPayment(options)).id,'tr_bancontactFixture');
    actualMethod='paypal';
    await assert.rejects(()=>createMollieCardPayment(options),/PAYMENT_PROVIDER_INVALID_RESPONSE/);
    await assert.rejects(()=>createMollieCardPayment({...options,currency:'USD'}),/PAYMENT_METHOD_SET_INVALID/);
    await assert.rejects(()=>createMollieCardPayment({...options,totalMinorUnits:1}),/PAYMENT_METHOD_SET_INVALID/);
    assert.equal(calls,2);
  }finally{globalThis.fetch=originalFetch;}
});
test('a paid Mollie response must use a method allowed by the stored checkout plan',()=>{
  const token='abcdefgh12345678_abcdefgh12345678';
  const plan=buildMollieCheckoutPlan({currency:'EUR',totalMinorUnits:1234,baseUrl:'https://shop.example.com',bancontactEnabled:true});
  const order={id:41,client_token:token,payment_provider:'mollie',payment_reference:'tr_bancontactFixture',currency:'EUR',total_cents:1234,payment_instructions_snapshot:JSON.stringify(plan)};
  const payment={id:order.payment_reference,status:'paid',method:'bancontact',amount:{currency:'EUR',value:'12.34'},metadata:{shopEasyOrderId:'41',shopEasyCheckoutKey:buildMollieIdempotencyKey(token)}};
  assert.equal(validateMolliePaymentForOrder(payment,order),true);
  assert.equal(validateMolliePaymentForOrder({...payment,method:'creditcard'},order),true);
  for(const method of [null,undefined,'paypal'])assert.equal(validateMolliePaymentForOrder({...payment,method},order),false);
  assert.equal(validateMolliePaymentForOrder({...payment,status:'open',method:null},order),true);
  assert.equal(validateMolliePaymentForOrder(payment,{...order,payment_instructions_snapshot:JSON.stringify({...plan,method:'creditcard'})}),false);
});

test('provider JSON cannot coerce an array or number into a paid order, and a persisted plan always requires its checkout proof',()=>{
  const token='abcdefgh12345678_abcdefgh12345678';
  const plan=buildMollieCheckoutPlan({currency:'EUR',totalMinorUnits:1234,baseUrl:'https://shop.example.com',bancontactEnabled:true});
  const order={id:41,client_token:token,payment_provider:'mollie',payment_reference:'tr_strictFixture',currency:'EUR',total_cents:1234,payment_instructions_snapshot:JSON.stringify(plan)};
  const payment={id:order.payment_reference,status:'paid',method:'bancontact',amount:{currency:'EUR',value:'12.34'},metadata:{shopEasyOrderId:'41',shopEasyCheckoutKey:buildMollieIdempotencyKey(token)}};
  assert.equal(validateMolliePaymentForOrder(payment,order),true);
  for(const bad of [
    {id:[payment.id]},{status:['paid']},{status:'unknown'},{metadata:{shopEasyOrderId:'41'}},
    {metadata:{...payment.metadata,shopEasyOrderId:41}},{metadata:{...payment.metadata,shopEasyOrderId:['41']}},
    {amount:{currency:['EUR'],value:'12.34'}},{amount:{currency:'EUR',value:12.34}},{amount:{currency:'EUR',value:['12.34']}}
  ])assert.equal(validateMolliePaymentForOrder({...payment,...bad},order),false);
  assert.equal(validateMolliePaymentForOrder({...payment,metadata:{shopEasyOrderId:'41'}},{...order,payment_instructions_snapshot:''}),true,'already-bound legacy payments remain readable');
});
test('Mollie create and lookup reject malformed response status, mode, amount, order metadata and checkout links',async()=>{
  const original=globalThis.fetch;
  const token='abcdefgh12345678_abcdefgh12345678';
  const options={orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:token};
  const base={id:'tr_strictFixture',status:'open',mode:'test',amount:{currency:'EUR',value:'12.34'},metadata:{shopEasyOrderId:'41',shopEasyCheckoutKey:buildMollieIdempotencyKey(token)},_links:{checkout:{href:'https://checkout.mollie.com/fixture'}}};
  try{
    for(const bad of [{status:['open']},{amount:{currency:'EUR',value:12.34}},{amount:{currency:['EUR'],value:'12.34'}},{metadata:{...base.metadata,shopEasyOrderId:['41']}},{_links:{checkout:{href:['https://checkout.mollie.com/fixture']}}}]){
      globalThis.fetch=async()=>new Response(JSON.stringify({...base,...bad}),{status:201});
      await assert.rejects(()=>createMollieCardPayment(options),/PAYMENT_PROVIDER_INVALID_RESPONSE/);
    }
    for(const bad of [{status:['paid']},{status:'unknown'},{status:null}]){
      globalThis.fetch=async()=>new Response(JSON.stringify({...base,...bad}),{status:200});
      await assert.rejects(()=>getMolliePayment(base.id,{apiKey:options.apiKey}),/PAYMENT_PROVIDER_INVALID_RESPONSE/);
    }
    globalThis.fetch=async()=>new Response(JSON.stringify({...base,mode:['test']}),{status:200});
    await assert.rejects(()=>getMolliePayment(base.id,{apiKey:options.apiKey}),/PAYMENT_PROVIDER_MODE_MISMATCH/);
  }finally{globalThis.fetch=original;}
});

test('provider lookup provenance binds the actual response to the original order credential without exposing the secret',async()=>{
  const original=globalThis.fetch;
  const key='test_originalCredentialFixture',rotated='test_rotatedCredentialFixture';
  const fingerprint=buildMollieCredentialFingerprint(key);
  const payload={id:'tr_credentialFixture',mode:'test',status:'paid',payment_credential_fingerprint:fingerprint};
  const order={payment_provider:'mollie',payment_credential_fingerprint:fingerprint};
  try{
    globalThis.fetch=async(url,init)=>{
      assert.ok([key,rotated].some(k=>init.headers.Authorization==='Bearer '+k));
      return new Response(JSON.stringify(payload),{status:200});
    };
    const verified=await getMolliePayment(payload.id,{apiKey:key});
    assert.doesNotThrow(()=>assertMolliePaymentCredentialMatchesOrder(verified,order));
    assert.deepEqual(verified,payload);
    assert.ok(!JSON.stringify(verified).includes(key));
    assert.throws(()=>assertMolliePaymentCredentialMatchesOrder({...verified},order),/PAYMENT_CREDENTIAL_CHANGED/);
    const other=await getMolliePayment(payload.id,{apiKey:rotated});
    assert.throws(()=>assertMolliePaymentCredentialMatchesOrder(other,order),/PAYMENT_CREDENTIAL_CHANGED/);
    assert.throws(()=>assertMolliePaymentCredentialMatchesOrder(verified,{...order,payment_credential_fingerprint:''}),/PAYMENT_CREDENTIAL_CHANGED/);
    assert.throws(()=>assertMolliePaymentCredentialMatchesOrder(verified,{...order,payment_provider:'cash_on_delivery'}),/PAYMENT_CREDENTIAL_CHANGED/);
  }finally{globalThis.fetch=original;}
});

const availabilityOptions={apiKey:'test_availabilityFixture',nodeEnv:'test',currency:'EUR',totalMinorUnits:1234};
const availabilityMethod=(id,status='activated',overrides={})=>({resource:'method',id,status,minimumAmount:{currency:'EUR',value:'0.02'},maximumAmount:null,...overrides});
const availabilityList=(methods,overrides={})=>({count:methods.length,_embedded:{methods},...overrides});
const availabilityResponse=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
test('Bancontact preflight uses one amount-filtered GET, accepts test availability and never creates a payment',async()=>{
  const original=globalThis.fetch;
  let calls=0;
  try{
    globalThis.fetch=async(url,init)=>{
      calls++;
      const u=new URL(String(url));
      assert.equal(u.origin,'https://api.mollie.com');
      assert.equal(u.pathname,'/v2/methods');
      assert.deepEqual(Object.fromEntries(u.searchParams),{resource:'payments',sequenceType:'oneoff','amount[value]':'12.34','amount[currency]':'EUR'});
      assert.equal(init.method,'GET');assert.equal(init.body,undefined);
      assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer '+availabilityOptions.apiKey);
      return availabilityResponse(availabilityList([availabilityMethod('creditcard','pending-review'),availabilityMethod('bancontact',null),availabilityMethod('ideal')]));
    };
    assert.deepEqual(await verifyMollieBancontactAvailability(availabilityOptions),{currency:'EUR',amountCents:1234,mode:'test',methods:['creditcard','bancontact']});
    assert.equal(calls,1);
    for(const bad of [{currency:'USD'},{totalMinorUnits:1},{totalMinorUnits:1.5}])await assert.rejects(()=>verifyMollieBancontactAvailability({...availabilityOptions,...bad}),/PAYMENT_METHOD_SET_INVALID/);
    await assert.rejects(()=>verifyMollieBancontactAvailability({...availabilityOptions,apiKey:'live_fixture'}),/PAYMENT_PROVIDER_NOT_CONFIGURED/);
    assert.equal(calls,1);
  }finally{globalThis.fetch=original;}
});

test('Bancontact preflight rejects absent or rejected methods, invalid limits, duplicates and malformed responses',async()=>{
  const original=globalThis.fetch;
  const card=availabilityMethod('creditcard'),ban=availabilityMethod('bancontact');
  try{
    const cases=[
      [availabilityList([card]),/PAYMENT_METHODS_UNAVAILABLE/],
      [availabilityList([ban]),/PAYMENT_METHODS_UNAVAILABLE/],
      [availabilityList([card,availabilityMethod('bancontact','rejected')]),/PAYMENT_METHODS_UNAVAILABLE/],
      [availabilityList([card,availabilityMethod('bancontact','activated',{minimumAmount:{currency:'EUR',value:'12.35'}})]),/PAYMENT_METHODS_UNAVAILABLE/],
      [availabilityList([card,availabilityMethod('bancontact','activated',{maximumAmount:{currency:'EUR',value:'12.33'}})]),/PAYMENT_METHODS_UNAVAILABLE/],
      [availabilityList([card,ban,ban]),/PAYMENT_PROVIDER_INVALID_RESPONSE/],
      [availabilityList([card,ban],{count:1}),/PAYMENT_PROVIDER_INVALID_RESPONSE/],
      [availabilityList([card,availabilityMethod('bancontact','unknown')]),/PAYMENT_PROVIDER_INVALID_RESPONSE/],
      [availabilityList([card,availabilityMethod('bancontact','activated',{minimumAmount:{currency:'USD',value:'0.02'}})]),/PAYMENT_PROVIDER_INVALID_RESPONSE/],
      [availabilityList([card,availabilityMethod('bancontact','activated',{minimumAmount:{currency:'EUR',value:0.02}})]),/PAYMENT_PROVIDER_INVALID_RESPONSE/],
      [availabilityList([card,availabilityMethod('bancontact','activated',{maximumAmount:{currency:'EUR',value:'0.01'}})]),/PAYMENT_PROVIDER_INVALID_RESPONSE/]
    ];
    for(const [fixture,error] of cases){
      globalThis.fetch=async(url,init)=>{assert.equal(init.method,'GET');return availabilityResponse(fixture);};
      await assert.rejects(()=>verifyMollieBancontactAvailability(availabilityOptions),error);
    }
    globalThis.fetch=async()=>availabilityResponse({},503);
    await assert.rejects(()=>verifyMollieBancontactAvailability(availabilityOptions),/PAYMENT_PROVIDER_UNAVAILABLE/);
  }finally{globalThis.fetch=original;}
});

test('live capability evidence requires both methods activated, not a pending or default test-mode method',async()=>{
  const original=globalThis.fetch;
  try{
    const opts={...availabilityOptions,nodeEnv:'production',apiKey:'live_availabilityFixture'};
    for(const status of [null,'pending-boarding','pending-review','pending-external','rejected']){
      globalThis.fetch=async()=>availabilityResponse(availabilityList([availabilityMethod('creditcard'),availabilityMethod('bancontact',status)]));
      await assert.rejects(()=>verifyMollieBancontactAvailability(opts),/PAYMENT_METHODS_UNAVAILABLE/);
    }
    globalThis.fetch=async()=>availabilityResponse(availabilityList([availabilityMethod('creditcard'),availabilityMethod('bancontact','activated',{minimumAmount:{currency:'EUR',value:'12.34'},maximumAmount:{currency:'EUR',value:'12.34'}})]));
    assert.equal((await verifyMollieBancontactAvailability(opts)).mode,'live');
  }finally{globalThis.fetch=original;}
});

test('step 13: payment amounts reject coercion and round-trip exact safe integers', () => {
  for (const value of [true, false, [1234], { valueOf: () => 1234 }, '1e3', ' 1234 ', '1234\n', '01234', null, undefined, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => formatProviderAmount(value, 'EUR'), /PAYMENT_AMOUNT_INVALID/);
  }
  for (const value of [12.34, ['12.34'], { toString: () => '12.34' }, true, null, '12.34\n', '12.34\r', '1e3', ' 12.34', '90071992547409.92', '9'.repeat(500)]) {
    assert.throws(() => parseProviderAmount(value, 'EUR'), /PAYMENT_AMOUNT_INVALID/);
  }
  assert.equal(formatProviderAmount('1234', 'EUR'), '12.34');
  assert.equal(formatProviderAmount(Number.MAX_SAFE_INTEGER, 'EUR'), '90071992547409.91');
  assert.equal(parseProviderAmount('90071992547409.91', 'EUR'), Number.MAX_SAFE_INTEGER);
  assert.equal(parseProviderAmount('9007199254740991', 'JPY'), Number.MAX_SAFE_INTEGER);
  assert.equal(parseProviderAmount('0.00', 'EUR'), 0);
  assert.throws(() => parseProviderAmount('9007199254740992', 'JPY'), /PAYMENT_AMOUNT_INVALID/);
  assert.throws(() => formatProviderAmount(1234, ['EUR']), /PAYMENT_CURRENCY_UNSUPPORTED/);
  assert.throws(() => parseProviderAmount('12.34', ['EUR']), /PAYMENT_CURRENCY_UNSUPPORTED/);
});

test('step 13: malformed payment configuration never enables hosted checkout', () => {
  for (const patch of [{provider:['mollie']}, {merchantCountry:['BE']}, {currency:['EUR']}, {apiKey:['live_example123']}, {baseUrl:['https://shop.example.com']}]) {
    assert.equal(getPaymentProviderStatus({...valid,...patch}).checkoutCardEnabled,false);
  }
  assert.throws(() => buildMollieCredentialFingerprint(['test_example123']), /PAYMENT_PROVIDER_NOT_CONFIGURED/);
  const token='abcdefgh12345678_abcdefgh12345678';
  for(const value of [[token], {toString:()=>token}, token+'\n']) {
    assert.throws(() => buildMollieIdempotencyKey(value), /PAYMENT_IDEMPOTENCY_KEY_INVALID/);
  }
});

test('step 13: malformed payment creation inputs fail before any provider request', async () => {
  const original=globalThis.fetch;
  let requests=0;
  try {
    globalThis.fetch=async()=>{requests++;throw new Error('unexpected provider call');};
    const options={orderId:41,totalMinorUnits:1234,currency:'EUR',baseUrl:'https://shop.example.com',apiKey:'test_example123',clientToken:'abcdefgh12345678_abcdefgh12345678'};
    for(const [patch,error] of [
      [{orderId:true},/PAYMENT_ORDER_INVALID/],
      [{orderId:[41]},/PAYMENT_ORDER_INVALID/],
      [{orderId:'4.1e1'},/PAYMENT_ORDER_INVALID/],
      [{totalMinorUnits:true},/PAYMENT_AMOUNT_INVALID/],
      [{totalMinorUnits:[1234]},/PAYMENT_AMOUNT_INVALID/],
      [{currency:['EUR']},/PAYMENT_CURRENCY_UNSUPPORTED/],
      [{baseUrl:['https://shop.example.com']},/PAYMENT_PUBLIC_HTTPS_URL_REQUIRED/],
      [{clientToken:[options.clientToken]},/PAYMENT_IDEMPOTENCY_KEY_INVALID/],
      [{apiKey:['test_example123']},/PAYMENT_PROVIDER_NOT_CONFIGURED/]
    ]) {
      await assert.rejects(()=>createMollieCardPayment({...options,...patch}),error);
    }
    assert.equal(requests,0);
  } finally {globalThis.fetch=original;}
});
