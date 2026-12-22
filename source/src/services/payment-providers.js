import crypto from 'node:crypto';
import { isValidCurrency, currencyMinorUnitDigits, currencyMinorUnitFactor } from '../security.js';

export const PAYMENT_MODES = Object.freeze({ CASH_ON_DELIVERY: 'cash_on_delivery', CASH_AND_CARD: 'cash_and_card' });
export const PAYMENT_PROVIDER_IDS = Object.freeze(['none', 'mollie', 'paytabs', 'fib', 'iyzico', 'zaincash', 'stripe']);

// Seller/merchant country is independent of customer delivery destinations. Keep
// the merchant country explicit because provider onboarding eligibility is a legal
// and settlement decision, not something the storefront should guess.
export const MERCHANT_COUNTRY_OPTIONS = Object.freeze([
  ['','Select the legal merchant country'],['SY','Syria'],['IQ','Iraq'],['TR','Türkiye'],
  ['BE','Belgium'],['NL','Netherlands'],['DE','Germany'],['FR','France'],['GB','United Kingdom'],
  ['AT','Austria'],['BG','Bulgaria'],['HR','Croatia'],['CY','Cyprus'],['CZ','Czechia'],['DK','Denmark'],
  ['EE','Estonia'],['FI','Finland'],['GR','Greece'],['HU','Hungary'],['IS','Iceland'],['IE','Ireland'],
  ['IT','Italy'],['LV','Latvia'],['LI','Liechtenstein'],['LT','Lithuania'],['LU','Luxembourg'],
  ['MT','Malta'],['NO','Norway'],['PL','Poland'],['PT','Portugal'],['RO','Romania'],['SK','Slovakia'],
  ['SI','Slovenia'],['ES','Spain'],['SE','Sweden'],['CH','Switzerland'],['AE','United Arab Emirates'],
  ['SA','Saudi Arabia'],['EG','Egypt'],['JO','Jordan'],['KW','Kuwait'],['OM','Oman'],['US','United States'],
  ['CA','Canada'],['AU','Australia']
].map(([code,label]) => Object.freeze({ code, label })));

export const MOLLIE_MERCHANT_COUNTRIES = new Set([
  'AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IS','IE','IT','LV','LI','LT','LU','MT','NL','NO','PL','PT','RO','SK','SI','ES','SE','CH','GB'
]);

// Mollie's published online card-currency list, checked against its current
// card-payment documentation on 2026-10-30. Keep this narrower than the store's
// general ISO currency list: a currency may be valid for pricing but unsupported
// for Mollie card settlement. BGN is deliberately excluded: Mollie states that
// BGN payment creation stopped on 2026-01-01 after Bulgaria adopted EUR.
// Sources: https://www.mollie.com/payments/credit-card
// https://help.mollie.com/hc/nl/articles/31737893124626-Overgang-van-Bulgaarse-Lev-BGN-naar-Euro-EUR-wat-je-moet-weten
export const MOLLIE_CARD_CURRENCIES = new Set([
  'AED','AUD','CAD','CHF','CZK','DKK','EUR','GBP','HKD','HUF','ILS','ISK','JPY','NOK','NZD','PHP','PLN','RON','RUB','SEK','SGD','USD','ZAR'
]);

export const PAYMENT_PROVIDER_DIRECTORY = Object.freeze([
  Object.freeze({
    id:'mollie', name:'Mollie', region:'EEA · Switzerland · United Kingdom', kind:'Card checkout',
    integrated:true, onboardingUrl:'https://www.mollie.com/signup', supportUrl:'https://help.mollie.com/',
    docsUrl:'https://docs.mollie.com/reference/create-payment',
    note:'Card checkout is enabled only after eligible merchant-country, supported-currency, public HTTPS URL and API-key checks pass.'
  }),
  Object.freeze({
    id:'paytabs', name:'PayTabs', region:'Supported Middle East markets, including Iraq subject to onboarding', kind:'Card gateway',
    integrated:false, onboardingUrl:'https://merchant.paytabs.com/merchant/register', supportUrl:'https://support.paytabs.com/en/support/solutions/articles/60000716345-merchant-s-onboarding-journey',
    docsUrl:'https://ai.paytabs.com/en/onboarding-documentation/', note:'Iraq is on PayTabs’ published supported-country list, subject to merchant onboarding and KYC. This build has no PayTabs transaction adapter.'
  }),
  Object.freeze({
    id:'fib', name:'First Iraqi Bank (FIB)', region:'Iraq', kind:'Bank payment gateway',
    integrated:false, onboardingUrl:'https://fib.iq/fib-payment-gateway/', supportUrl:'https://fib.iq/',
    docsUrl:'https://fib.iq/fib-payment-gateway/', contactInfo:'Official FIB contact: customer_care@fib.iq · phone 6977 within Iraq.',
    contactEmail:'customer_care@fib.iq', contactPhone:'6977', contactPhoneLabel:'6977 · call from within Iraq',
    note:'Official gateway information only; merchant API credentials and a tested adapter are required before activation.'
  }),
  Object.freeze({
    id:'iyzico', name:'iyzico', region:'Türkiye, subject to merchant approval', kind:'Card / Virtual POS',
    integrated:false, onboardingUrl:'https://www.iyzico.com/en/business/signup', supportUrl:'https://www.iyzico.com/en/support/contact-us',
    docsUrl:'https://docs.iyzico.com/en/payment-methods/checkoutform/cf-implementation',
    contactPhone:'+90 216 599 01 00', contactPhoneLabel:'+90 216 599 01 00 · Türkiye',
    note:'Contact/onboarding directory only; no iyzico transactions are enabled by this ShopEasy build.'
  }),
  Object.freeze({
    id:'zaincash', name:'ZainCash', region:'Iraq', kind:'Wallet / local payments',
    integrated:false, onboardingUrl:'https://docs.zaincash.iq/', supportUrl:'https://docs.zaincash.iq/',
    docsUrl:'https://docs.zaincash.iq/', note:'Local wallet rather than a general card gateway; onboarding and live credentials are required. This build does not initiate ZainCash payments.'
  }),
  Object.freeze({
    id:'stripe', name:'Stripe', region:'Supported merchant countries only', kind:'Card checkout',
    integrated:false, onboardingUrl:'https://stripe.com/global', supportUrl:'https://support.stripe.com/',
    docsUrl:'https://stripe.com/legal/restricted-businesses', note:'Not integrated in this build. Stripe prohibits direct or indirect dealings involving Syria; do not use another country to bypass eligibility.'
  })
]);

export function normalizePaymentMode(value) {
  return value === PAYMENT_MODES.CASH_AND_CARD ? PAYMENT_MODES.CASH_AND_CARD : PAYMENT_MODES.CASH_ON_DELIVERY;
}

export function normalizePaymentProvider(value) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return PAYMENT_PROVIDER_IDS.includes(normalized) ? normalized : 'none';
}

export function isPublicHttpsBaseUrl(value) {
  try {
    if (typeof value !== 'string') return false;
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname || url.port) return false;
    const hostname = url.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || !hostname.includes('.')) return false;
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':')) return false;
    if (url.pathname !== '/' || url.search || url.hash) return false;
    return true;
  } catch {
    return false;
  }
}

export function getPaymentProviderStatus({
  mode='cash_on_delivery', provider='none', merchantCountry='', currency='EUR', apiKey='', baseUrl='', nodeEnv='development', testCheckoutEnabled=false, liveMerchantApproved=false, deploymentAllowsCardCheckout=true
}={}) {
  const normalizedMode = normalizePaymentMode(mode);
  const normalizedProvider = normalizePaymentProvider(provider);
  const country = typeof merchantCountry === 'string' ? merchantCountry.trim().toUpperCase() : '';
  const currencyCode = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const production = nodeEnv === 'production';
  const keyLooksValid = /^(?:test|live)_[A-Za-z0-9]+$/.test(key);
  const liveKey = keyLooksValid && key.startsWith('live_');
  const testKey = keyLooksValid && key.startsWith('test_');
  const keyAllowedForEnvironment = production ? liveKey : testKey;
  const explicitlyAllowedTestCheckout = !production && testCheckoutEnabled === true && testKey;
  // A live API key alone is not enough. This extra server-side switch forces the
  // merchant to confirm onboarding, legal entity, settlement account and a controlled
  // provider-approved test before production card checkout can be exposed.
  const explicitlyApprovedLiveMerchant = production && liveKey && liveMerchantApproved === true;
  const liveCheckoutAllowed = explicitlyApprovedLiveMerchant;
  const checks = {
    modeEnabled: normalizedMode === PAYMENT_MODES.CASH_AND_CARD,
    deploymentAllowsCardCheckout: deploymentAllowsCardCheckout === true,
    supportedMerchantCountry: normalizedProvider === 'mollie' && MOLLIE_MERCHANT_COUNTRIES.has(country),
    supportedCurrency: normalizedProvider === 'mollie' && isValidCurrency(currencyCode) && MOLLIE_CARD_CURRENCIES.has(currencyCode),
    apiKeyConfigured: keyAllowedForEnvironment,
    publicHttpsUrlConfigured: isPublicHttpsBaseUrl(baseUrl),
    transactionModeAllowed: liveCheckoutAllowed || explicitlyAllowedTestCheckout,
    liveMerchantApproved: !production || explicitlyApprovedLiveMerchant
  };
  const providerKnown = normalizedProvider !== 'none' && PAYMENT_PROVIDER_IDS.includes(normalizedProvider);
  const integrated = normalizedProvider === 'mollie';
  const checkoutCardEnabled = Boolean(integrated && Object.values(checks).every(Boolean));
  let status;
  if (!checks.modeEnabled) status = 'cod_only';
  else if (!checks.deploymentAllowsCardCheckout) status = 'deployment_card_checkout_disabled';
  else if (normalizedProvider === 'none') status = 'provider_not_selected';
  else if (!integrated) status = 'onboarding_only';
  else if (!checks.supportedMerchantCountry) status = 'merchant_country_not_supported';
  else if (!checks.supportedCurrency) status = 'currency_not_supported';
  else if (!checks.apiKeyConfigured) status = 'api_key_missing_or_invalid';
  else if (!checks.publicHttpsUrlConfigured) status = 'public_https_url_required';
  else if (production && liveKey && !checks.liveMerchantApproved) status = 'live_merchant_approval_required';
  else if (!checks.transactionModeAllowed) status = 'live_mode_required';
  else status = 'ready';
  const directoryEntry = PAYMENT_PROVIDER_DIRECTORY.find(item => item.id === normalizedProvider) || null;
  return Object.freeze({
    mode:normalizedMode, provider:normalizedProvider, merchantCountry:country, currency:currencyCode,
    status, checkoutCardEnabled, providerKnown, integrated, checks, directoryEntry,
    message: status === 'ready' ? (production ? 'Live card-checkout configuration checks passed. Confirm your merchant account and card method are fully approved by Mollie; complete a controlled live transaction and verify settlement before opening checkout to all customers.' : 'Staging card checkout is enabled with a test API key. Use provider test cards only; test payments must not be treated as real receipts.')
      : status === 'cod_only' ? 'Cash on delivery is active. Card checkout is kept off.'
      : status === 'deployment_card_checkout_disabled' ? 'This database deployment currently accepts cash on delivery only. Selecting a card provider or adding credentials does not activate card checkout.'
      : status === 'provider_not_selected' ? 'Choose a payment provider. Checkout remains cash on delivery until a supported adapter is ready.'
      : status === 'onboarding_only' ? 'This provider is listed for onboarding/contact only. Its payment API is not integrated in this build; checkout remains cash on delivery.'
      : status === 'merchant_country_not_supported' ? 'The selected legal merchant country is not in Mollie’s published merchant-country list. Use a provider that explicitly onboards your real business country.'
      : status === 'currency_not_supported' ? 'The store currency is not in Mollie’s published card-currency list. Change to a supported currency only after reviewing every product, coupon and existing order.'
      : status === 'api_key_missing_or_invalid' ? (production ? 'A valid Mollie live API key is required in the server environment. Never paste it into this settings form.' : 'Use a valid Mollie test key for staging or a live key only in a deliberate production deployment. Never paste keys into this settings form.')
      : status === 'live_merchant_approval_required' ? 'Card checkout remains disabled. After Mollie approves the real merchant account and settlement account, a responsible operator must confirm a controlled payment/settlement test and set MOLLIE_LIVE_CHECKOUT_APPROVED=true in the private production environment. This switch is not a substitute for provider approval.'
      : status === 'live_mode_required' ? 'Card checkout is disabled in this environment. In production, set NODE_ENV=production with a Mollie live key and the separate merchant-approval switch. A test key can be enabled only in a non-production staging environment with MOLLIE_TEST_CHECKOUT_ENABLED=true.'
      : 'Set BASE_URL to the public HTTPS origin of this store so the hosted checkout and provider webhook can return securely.'
  });
}

// Accept canonical integer strings for database-driver compatibility, but never
// let booleans, arrays, objects or exponent notation turn into a payment amount.
function positiveSafeInteger(value) {
  const n = typeof value === 'number' ? value
    : typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) && value.trim() === value
      ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function providerCurrency(value) {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!isValidCurrency(code) || !MOLLIE_CARD_CURRENCIES.has(code)) throw new Error('PAYMENT_CURRENCY_UNSUPPORTED');
  return code;
}

export function formatProviderAmount(minorUnits, currency) {
  const code = providerCurrency(currency);
  const amount = positiveSafeInteger(minorUnits);
  if (amount === null) throw new Error('PAYMENT_AMOUNT_INVALID');
  const factor = BigInt(currencyMinorUnitFactor(code));
  const digits = currencyMinorUnitDigits(code);
  const units = BigInt(amount);
  const major = units / factor;
  const fraction = String(units % factor).padStart(digits, '0');
  return digits ? `${major}.${fraction}` : String(major);
}

export function parseProviderAmount(value, currency) {
  const code = providerCurrency(currency);
  const digits = currencyMinorUnitDigits(code);
  if (typeof value !== 'string' || value.length > 16 + (digits ? digits + 1 : 0)) throw new Error('PAYMENT_AMOUNT_INVALID');
  const pattern = digits ? new RegExp(`^(0|[1-9]\\d{0,15})(?:\\.(\\d{1,${digits}}))?$`) : /^(0|[1-9]\d{0,15})$/;
  const match = pattern.exec(value);
  if (!match || match[0] !== value) throw new Error('PAYMENT_AMOUNT_INVALID');
  const fraction = digits ? BigInt(String(match[2] || '').padEnd(digits, '0') || '0') : 0n;
  const minor = BigInt(match[1]) * BigInt(currencyMinorUnitFactor(code)) + fraction;
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('PAYMENT_AMOUNT_INVALID');
  return Number(minor);
}

// NODE_ENV is often production in an optimized Vercel Preview build, but that
// must never grant it access to the merchant's live payment environment.
export function resolveMollieNodeEnvironment({nodeEnv='',vercelEnv='',cloudflareWorker=false}={}) {
  if(vercelEnv && vercelEnv !== 'production') return 'development';
  return nodeEnv || (cloudflareWorker ? 'production' : 'development');
}

function apiKeyOrThrow(apiKey, nodeEnv) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const requiredPrefix = nodeEnv === 'production' ? 'live_' : 'test_';
  if (!/^(?:test|live)_[A-Za-z0-9]+$/.test(key) || !key.startsWith(requiredPrefix)) {
    throw new Error('PAYMENT_PROVIDER_NOT_CONFIGURED');
  }
  return key;
}

function parseCheckoutUrl(value) {
  if(typeof value!=='string')return null;
  try {
    const url = new URL(String(value || ''));
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !(url.hostname === 'mollie.com' || url.hostname.endsWith('.mollie.com'))) return null;
    return url.toString();
  } catch { return null; }
}

const MAX_MOLLIE_RESPONSE_BYTES = 64 * 1024;

async function readMollieJsonResponse(response) {
  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_MOLLIE_RESPONSE_BYTES) {
    await response.body?.cancel?.().catch?.(() => {});
    throw new Error('PAYMENT_PROVIDER_RESPONSE_TOO_LARGE');
  }
  let text;
  if (!response.body?.getReader) {
    text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_MOLLIE_RESPONSE_BYTES) throw new Error('PAYMENT_PROVIDER_RESPONSE_TOO_LARGE');
  } else {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_MOLLIE_RESPONSE_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error('PAYMENT_PROVIDER_RESPONSE_TOO_LARGE');
        }
        chunks.push(value instanceof Uint8Array ? value : new Uint8Array(value));
      }
    } finally {
      reader.releaseLock?.();
    }
    const combined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
    text = new TextDecoder('utf-8', { fatal: true }).decode(combined);
  }
  try { return JSON.parse(text); }
  catch { throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE'); }
}

async function mollieRequest(path, { apiKey, nodeEnv, method='GET', body, idempotencyKey }={}) {
  const key = apiKeyOrThrow(apiKey, nodeEnv);
  if(idempotencyKey!=null && !/^[A-Za-z0-9_-]{16,64}$/.test(String(idempotencyKey))) throw new Error('PAYMENT_IDEMPOTENCY_KEY_INVALID');
  let response;
  try {
    response = await fetch(`https://api.mollie.com/v2/${path}`, {
      method,
      redirect: 'error',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(body ? { 'Content-Type':'application/json' } : {}), ...(idempotencyKey ? { 'Idempotency-Key':String(idempotencyKey) } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000)
    });
  } catch {
    throw new Error('PAYMENT_PROVIDER_UNAVAILABLE');
  }
  if(response.status===409) throw new Error('PAYMENT_PROVIDER_CONFLICT');
  if(response.status===408||response.status===425||response.status===429) throw new Error('PAYMENT_PROVIDER_UNAVAILABLE');
  if (!response.ok) throw new Error(response.status >= 500 ? 'PAYMENT_PROVIDER_UNAVAILABLE' : 'PAYMENT_PROVIDER_REJECTED');
  let data;
  try { data = await readMollieJsonResponse(response); }
  catch(error) {
    if (error?.message === 'PAYMENT_PROVIDER_RESPONSE_TOO_LARGE') throw error;
    throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  return data;
}

export function buildMollieCredentialFingerprint(apiKey) {
  const key=typeof apiKey==='string'?apiKey.trim():'';
  if(!/^(?:test|live)_[A-Za-z0-9]+$/.test(key)) throw new Error('PAYMENT_PROVIDER_NOT_CONFIGURED');
  // Store only a one-way fingerprint, never the API credential. Mollie scopes
  // idempotency records to the credential used for the first request; a rotated
  // key must not silently trigger another POST for a payment-unknown order.
  return crypto.createHash('sha256').update(`shopeasy:mollie-credential-fingerprint:v1:${key}`).digest('hex');
}

export function buildMollieIdempotencyKey(clientToken) {
  const token=typeof clientToken==='string'?clientToken:'';
  if(token.trim()!==token||!/^[A-Za-z0-9_-]{24,100}$/.test(token)) throw new Error('PAYMENT_IDEMPOTENCY_KEY_INVALID');
  // One ShopEasy client token represents one immutable order intent. Hash it so
  // the provider header has a fixed length and never exposes the browser token.
  return crypto.createHash('sha256').update(`shopeasy:mollie:create-payment:v1:${token}`).digest('hex');
}

const MOLLIE_PAYMENT_STATES=new Set(['open','pending','authorized','paid','canceled','expired','failed']);
function assertMollieModeMatchesKey(payment, apiKey) {
  const expected=String(apiKey||'').trim().startsWith('test_')?'test':'live';
  if(!payment||payment.mode!==expected) throw new Error('PAYMENT_PROVIDER_MODE_MISMATCH');
}

// Versioned provider request instructions are persisted before the first POST.
const MOLLIE_CHECKOUT_LOCALES=new Set(['en','ckb','ar','nl','fr','kmr']);
function mollieMethodParameter(method,currency,totalMinorUnits){
  if(method==='creditcard')return 'creditcard';
  if(method==='creditcard_bancontact'&&currency==='EUR'&&Number.isSafeInteger(totalMinorUnits)&&totalMinorUnits>=2)return ['creditcard','bancontact'];
  throw new Error('PAYMENT_METHOD_SET_INVALID');
}
export function buildMollieCheckoutPlan({currency,totalMinorUnits,baseUrl,locale='en',bancontactEnabled=false}={}){
  const code=providerCurrency(currency);
  formatProviderAmount(totalMinorUnits,code);
  if(!isPublicHttpsBaseUrl(baseUrl))throw new Error('PAYMENT_PUBLIC_HTTPS_URL_REQUIRED');
  const normalizedLocale=String(locale||'').toLowerCase();
  return Object.freeze({provider:'mollie',version:1,currency:code,totalMinorUnits:Number(totalMinorUnits),baseUrl:new URL(String(baseUrl).trim()).origin,
    locale:MOLLIE_CHECKOUT_LOCALES.has(normalizedLocale)?normalizedLocale:'en',
    method:bancontactEnabled===true&&code==='EUR'&&Number(totalMinorUnits)>=2?'creditcard_bancontact':'creditcard'});
}
export function parseMollieCheckoutPlan(snapshot,currency,totalMinorUnits){
  try{
    const plan=typeof snapshot==='string'?JSON.parse(snapshot):snapshot;
    if(!plan||typeof plan!=='object'||Array.isArray(plan)||plan.provider!=='mollie'||plan.version!==1||
       plan.currency!==currency||plan.totalMinorUnits!==totalMinorUnits||
       typeof plan.baseUrl!=='string'||!isPublicHttpsBaseUrl(plan.baseUrl)||new URL(plan.baseUrl).origin!==plan.baseUrl||
       !MOLLIE_CHECKOUT_LOCALES.has(plan.locale))return null;
    formatProviderAmount(totalMinorUnits,currency);
    mollieMethodParameter(plan.method,currency,totalMinorUnits);
    return Object.freeze({provider:'mollie',version:1,currency,totalMinorUnits,baseUrl:plan.baseUrl,locale:plan.locale,method:plan.method});
  }catch{return null;}
}

// Verify a new charge against the merchant's enabled methods for this amount.
// An existing payment still uses its immutable checkout plan during recovery.
export function verifyMollieBancontactAvailability(options={}){
  return verifyMollieCardAvailability({...options,bancontact:true});
}

export async function verifyMollieCardAvailability({apiKey,nodeEnv='development',currency,totalMinorUnits,bancontact=false}={}){
  if(!Number.isSafeInteger(totalMinorUnits)||totalMinorUnits<1||
    (bancontact&&(currency!=='EUR'||totalMinorUnits<2)))throw new Error('PAYMENT_METHOD_SET_INVALID');
  const amount=formatProviderAmount(totalMinorUnits,currency);
  const query=new URLSearchParams({resource:'payments',sequenceType:'oneoff','amount[value]':amount,'amount[currency]':currency});
  const data=await mollieRequest('methods?'+query.toString(),{apiKey,nodeEnv});
  const methods=data._embedded?.methods;
  if(!Array.isArray(methods)||!Number.isSafeInteger(data.count)||data.count!==methods.length)throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  const ids=new Set(),available=new Map();
  const testStatuses=new Set([null,'activated','pending-boarding','pending-review','pending-external']);
  const knownStatuses=new Set([...testStatuses,'rejected']);
  function bound(value){
    if(!value||typeof value!=='object'||Array.isArray(value)||value.currency!==currency||typeof value.value!=='string')throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
    try{return parseProviderAmount(value.value,currency);}catch{throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');}
  }
  for(const method of methods){
    if(!method||method.resource!=='method'||typeof method.id!=='string'||!method.id||method.id.length>100||ids.has(method.id))throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
    ids.add(method.id);
    if(method.id!=='creditcard'&&!(bancontact&&method.id==='bancontact'))continue;
    if(!knownStatuses.has(method.status))throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
    const min=bound(method.minimumAmount);
    const max=method.maximumAmount===null?null:bound(method.maximumAmount);
    if(max!==null&&max<min)throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
    // In test mode Mollie can return pending or default (null status) methods.
    // These are test availability only, never evidence of live activation.
    const usable=nodeEnv==='production'?method.status==='activated':testStatuses.has(method.status);
    available.set(method.id,usable&&totalMinorUnits>=min&&(max===null||totalMinorUnits<=max));
  }
  if((bancontact&&available.get('bancontact')!==true)||available.get('creditcard')!==true)throw new Error('PAYMENT_METHODS_UNAVAILABLE');
  return Object.freeze({currency,amountCents:totalMinorUnits,mode:nodeEnv==='production'?'live':'test',methods:bancontact?['creditcard','bancontact']:['creditcard']});
}

export async function createMollieCardPayment({ orderId, totalMinorUnits, currency, baseUrl, apiKey, clientToken, nodeEnv='development', locale='en', liveMerchantApproved=false, paymentMethodSet='creditcard' }={}) {
  if (nodeEnv === 'production' && liveMerchantApproved !== true) throw new Error('PAYMENT_LIVE_MERCHANT_APPROVAL_REQUIRED');
  const id = positiveSafeInteger(orderId);
  if (id === null) throw new Error('PAYMENT_ORDER_INVALID');
  if (!isPublicHttpsBaseUrl(baseUrl)) throw new Error('PAYMENT_PUBLIC_HTTPS_URL_REQUIRED');
  const currencyCode = providerCurrency(currency);
  const amount = formatProviderAmount(totalMinorUnits, currencyCode);
  const origin = new URL(String(baseUrl).trim()).origin;
  const checkoutKey = buildMollieIdempotencyKey(clientToken);
  const safeLocale = ({en:'en_US',ckb:'en_GB',ar:'en_GB',nl:'nl_BE',fr:'fr_BE'})[String(locale || '').toLowerCase()] || 'en_US';
  const payment = await mollieRequest('payments', {
    apiKey, nodeEnv, method:'POST', idempotencyKey:checkoutKey,
    body: {
      amount: { currency:currencyCode, value:amount },
      description: `ShopEasy order #${id}`,
      method: mollieMethodParameter(paymentMethodSet,currencyCode,Number(totalMinorUnits)),
      redirectUrl: `${origin}/checkout/success?order=${id}&payment=return`,
      cancelUrl: `${origin}/checkout/success?order=${id}&payment=cancelled`,
      webhookUrl: `${origin}/payments/mollie/webhook`,
      locale: safeLocale,
      metadata: { shopEasyOrderId:String(id), shopEasyCheckoutKey:checkoutKey }
    }
  });
  assertMollieModeMatchesKey(payment, apiKey);
  const paymentId = typeof payment.id === 'string' ? payment.id : '';
  const allowedMethods=[mollieMethodParameter(paymentMethodSet,currencyCode,Number(totalMinorUnits))].flat();
  if(payment.method!=null&&!allowedMethods.includes(payment.method))throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  // JSON arrays/numbers must not become valid financial fields through String().
  if(typeof payment.status!=='string'||typeof payment.amount?.currency!=='string'||
    typeof payment.amount?.value!=='string'||typeof payment.metadata?.shopEasyOrderId!=='string'||
    !payment.metadata||Array.isArray(payment.metadata))throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  const checkoutUrl = parseCheckoutUrl(payment?._links?.checkout?.href);
  if (paymentId.length > 80 || !/^tr_[A-Za-z0-9]+$/.test(paymentId) || !['open','pending'].includes(String(payment.status||'')) || !checkoutUrl || String(payment.amount?.currency || '').toUpperCase() !== currencyCode || String(payment.amount?.value || '') !== amount || String(payment.metadata?.shopEasyOrderId || '') !== String(id) || payment.metadata?.shopEasyCheckoutKey !== checkoutKey) {
    throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  }
  return Object.freeze({ id:paymentId, checkoutUrl, status:String(payment.status || 'open'), amount:payment.amount, metadata:payment.metadata });
}

// Bind the actual verified response object to the credential used for its GET.
// A WeakMap is private process state, not a field supplied by Mollie or a browser.
// Never expose or store the API key itself on the returned payment object.
const verifiedMolliePaymentCredentials=new WeakMap();
export function assertMolliePaymentCredentialMatchesOrder(payment,order){
  const fingerprint=verifiedMolliePaymentCredentials.get(payment);
  if(!fingerprint||order?.payment_provider!=='mollie'||typeof order.payment_credential_fingerprint!=='string'||
    order.payment_credential_fingerprint!==fingerprint)throw new Error('PAYMENT_CREDENTIAL_CHANGED');
}
export async function getMolliePayment(paymentId, { apiKey, nodeEnv='development' }={}) {
  const id = typeof paymentId === 'string' ? paymentId.trim() : '';
  if (id.length > 80 || !/^tr_[A-Za-z0-9]+$/.test(id)) throw new Error('PAYMENT_REFERENCE_INVALID');
  // Capture the validated credential before awaiting I/O, not from a later
  // environment read that could disagree with the actual HTTP request.
  const key=apiKeyOrThrow(apiKey,nodeEnv);
  const payment = await mollieRequest(`payments/${encodeURIComponent(id)}`, { apiKey:key, nodeEnv });
  if (payment.id !== id || !MOLLIE_PAYMENT_STATES.has(payment.status)) throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  assertMollieModeMatchesKey(payment,key);
  verifiedMolliePaymentCredentials.set(payment,buildMollieCredentialFingerprint(key));
  return payment;
}

// Mollie's `paid` state is not a complete financial ledger: a payment can later be
// partially/fully refunded or charged back. Normalize only fields actually reported by
// the provider. Missing amountRefunded is preserved by the caller; absence of
// amountChargedBack means the provider reports no current chargeback amount.
export function parseMollieFinancialSnapshot(payment, expectedCurrency) {
  if (!payment || typeof payment !== 'object' || Array.isArray(payment)) throw new Error('PAYMENT_PROVIDER_INVALID_RESPONSE');
  const currency = String(expectedCurrency || '').trim().toUpperCase();
  if (!isValidCurrency(currency) || !MOLLIE_CARD_CURRENCIES.has(currency)) throw new Error('PAYMENT_CURRENCY_UNSUPPORTED');
  const parseOptional = (field, absentValue) => {
    if (payment[field] === undefined || payment[field] === null) return absentValue;
    const amount = payment[field];
    if (!amount || typeof amount !== 'object' || Array.isArray(amount) ||
        typeof amount.currency!=='string'||typeof amount.value!=='string'||
        String(amount.currency || '').trim().toUpperCase() !== currency) {
      throw new Error('PAYMENT_PROVIDER_FINANCIAL_CURRENCY_MISMATCH');
    }
    const cents = parseProviderAmount(amount.value, currency);
    if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('PAYMENT_PROVIDER_FINANCIAL_AMOUNT_INVALID');
    return cents;
  };
  return Object.freeze({
    refundedCents: parseOptional('amountRefunded', null),
    chargedBackCents: parseOptional('amountChargedBack', 0)
  });
}

export function validateMolliePaymentForOrder(payment, order) {
  if (!payment || !order || typeof payment.id!=='string'||payment.id.length>80||!/^tr_[A-Za-z0-9]+$/.test(payment.id)||
      payment.id!==order.payment_reference||order.payment_provider!=='mollie')return false;
  if(!payment.metadata||typeof payment.metadata!=='object'||Array.isArray(payment.metadata)||
    typeof payment.metadata.shopEasyOrderId!=='string'||payment.metadata.shopEasyOrderId!==String(order.id))return false;
  if(!payment.amount||typeof payment.amount!=='object'||Array.isArray(payment.amount)||
    typeof payment.amount.currency!=='string'||typeof payment.amount.value!=='string'||
    (payment.status!==undefined&&!MOLLIE_PAYMENT_STATES.has(payment.status)))return false;
  // Existing orders with an already persisted reference may predate this metadata.
  // If a checkout proof is present, it must always match the original order.
  if (Object.hasOwn(payment.metadata || {},'shopEasyCheckoutKey') && !matchesMollieCheckoutKey(payment,order)) return false;
  const currency = String(order.currency || '').toUpperCase();
  if (String(payment.amount?.currency || '').toUpperCase() !== currency || !isValidCurrency(currency)) return false;
  // New orders bind the selected provider method to the persisted checkout plan.
  // Legacy orders already linked to a payment remain readable.
  if(order.payment_instructions_snapshot){
    const plan=parseMollieCheckoutPlan(order.payment_instructions_snapshot,currency,Number(order.total_cents));
    if(!plan||!matchesMollieCheckoutKey(payment,order))return false;
    const methods=[mollieMethodParameter(plan.method,currency,Number(order.total_cents))].flat();
    if(payment.method!=null&&!methods.includes(payment.method))return false;
    if(['paid','authorized'].includes(payment.status)&&!methods.includes(payment.method))return false;
  }
  try { return parseProviderAmount(payment.amount?.value, currency) === Number(order.total_cents); }
  catch { return false; }
}

function matchesMollieCheckoutKey(payment,order) {
  try {
    return typeof payment?.metadata?.shopEasyCheckoutKey==='string' &&
      payment.metadata.shopEasyCheckoutKey===buildMollieIdempotencyKey(order.client_token);
  } catch { return false; }
}

// An unbound order number and amount can coincide across installations using
// one merchant profile. Require the provider-returned opaque checkout proof
// before attaching any previously unknown payment reference. A legacy order
// with an already stored matching reference remains verifiable.
export function validateMollieRecoveryForOrder(payment,order) {
  if(!order||order.status!=='pending'||typeof payment?.id!=='string'||payment.id.length>80||!/^tr_[A-Za-z0-9]+$/.test(payment.id))return false;
  const existing=String(order.payment_reference||'').trim();
  if(existing&&existing!==payment.id)return false;
  if(!existing&&!matchesMollieCheckoutKey(payment,order))return false;
  return validateMolliePaymentForOrder(payment,{...order,payment_reference:payment.id});
}

// Refund API foundation. Until a durable refund-intent ledger and Manager
// authorization workflow are shipped, the write adapter is TEST MODE ONLY.
// Merely obtaining a refund response must never change order/return status.
const MOLLIE_REFUND_STATUSES=new Set(['queued','pending','processing','refunded','failed','canceled']);
const REFUND_RETRY_WINDOW_MS=50*60*1000;
const validMollieResourceId=(value,prefix)=>typeof value==='string'&&value.length<=80&&new RegExp('^'+prefix+'_[A-Za-z0-9]+$').test(value);

export function buildMollieRefundIdempotencyKey(intentId){
  if(typeof intentId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(intentId))throw new Error('REFUND_INTENT_INVALID');
  return crypto.createHash('sha256').update('shopeasy:mollie:refund:v1:'+intentId).digest('hex');
}

function validateRefundIntent(intent,order){
  if(!order||order.payment_provider!=='mollie'||!validMollieResourceId(order.payment_reference,'tr')||
      !Number.isSafeInteger(Number(order.id))||Number(order.id)<1)throw new Error('REFUND_ORDER_INVALID');
  if(!intent||typeof intent!=='object'||Array.isArray(intent)||
      intent.orderId!==Number(order.id)||intent.paymentId!==order.payment_reference||
      intent.currency!==order.currency||!Number.isSafeInteger(intent.amountCents)||intent.amountCents<1||
      !Number.isSafeInteger(Number(order.total_cents))||intent.amountCents>Number(order.total_cents))throw new Error('REFUND_INTENT_INVALID');
  formatProviderAmount(intent.amountCents,intent.currency);
  return buildMollieRefundIdempotencyKey(intent.id);
}

function parseVerifiedRefund(refund,intent,key,apiKey,expectedRefundId=null){
  assertMollieModeMatchesKey(refund,apiKey);
  if(refund.resource!=='refund'||!validMollieResourceId(refund.id,'re')||
    (expectedRefundId!==null&&refund.id!==expectedRefundId)||refund.paymentId!==intent.paymentId||
    refund.amount?.currency!==intent.currency||typeof refund.amount?.value!=='string'||
    refund.metadata?.shopEasyRefundKey!==key||refund.metadata?.shopEasyOrderId!==String(intent.orderId)||
    !MOLLIE_REFUND_STATUSES.has(refund.status))throw new Error('REFUND_PROVIDER_RESPONSE_INVALID');
  if(parseProviderAmount(refund.amount.value,intent.currency)!==intent.amountCents)throw new Error('REFUND_PROVIDER_RESPONSE_INVALID');
  return Object.freeze({id:refund.id,intentId:intent.id,credentialFingerprint:buildMollieCredentialFingerprint(apiKey),paymentId:refund.paymentId,currency:intent.currency,amountCents:intent.amountCents,status:refund.status,
    completed:refund.status==='refunded',terminal: ['refunded','failed','canceled'].includes(refund.status)});
}

// The caller must persist the UUID, first-attempt time, credential identity,
// amount, currency and payment reference BEFORE calling a future production writer.
// The existing adapter is deliberately limited to provider test accounts.
export async function createMollieTestRefund({order,intent,apiKey,nodeEnv='development',testRefundEnabled=false}={}){
  if(nodeEnv==='production'||testRefundEnabled!==true)throw new Error('REFUND_TEST_MODE_REQUIRED');
  apiKeyOrThrow(apiKey,nodeEnv);
  const key=validateRefundIntent(intent,order);
  const fingerprint=buildMollieCredentialFingerprint(apiKey);
  if(intent.credentialFingerprint!==fingerprint||order.payment_credential_fingerprint!==fingerprint)throw new Error('REFUND_CREDENTIAL_CHANGED');
  const age=Date.now()-intent.firstAttemptAtMs;
  if(!Number.isSafeInteger(intent.firstAttemptAtMs)||!Number.isFinite(age)||age<0||age>REFUND_RETRY_WINDOW_MS)throw new Error('REFUND_RECONCILIATION_REQUIRED');
  if(!['paid','processing','shipped','completed'].includes(order.status))throw new Error('REFUND_ORDER_NOT_PAID');
  const payment=await getMolliePayment(intent.paymentId,{apiKey,nodeEnv});
  if(!validateMolliePaymentForOrder(payment,order)||payment.status!=='paid')throw new Error('REFUND_PAYMENT_NOT_VERIFIED');
  const financials=parseMollieFinancialSnapshot(payment,intent.currency);
  // A missing remaining amount means the provider has not confirmed refund
  // eligibility. Do not infer it from the original amount or from browser input.
  if(financials.refundedCents===null||financials.chargedBackCents!==0||
    !payment.amountRemaining||payment.amountRemaining.currency!==intent.currency||
    typeof payment.amountRemaining.value!=='string')throw new Error('REFUND_PROVIDER_BALANCE_UNVERIFIED');
  const remaining=parseProviderAmount(payment.amountRemaining.value,intent.currency);
  const localRefunded=Number(order.provider_amount_refunded_cents||0);
  const localChargeback=Number(order.provider_amount_charged_back_cents||0);
  if(!Number.isSafeInteger(localRefunded)||localRefunded<0||localChargeback!==0)throw new Error('REFUND_PROVIDER_BALANCE_UNVERIFIED');
  const limit=Math.min(remaining,Math.max(0,Number(order.total_cents)-Math.max(financials.refundedCents,localRefunded)));
  if(intent.amountCents>limit)throw new Error('REFUND_EXCEEDS_REMAINING');
  // No automatic POST retry on an uncertain response. Once the one-hour provider
  // cache may have expired, recover by reading provider records, never by POST.
  const refund=await mollieRequest('payments/'+encodeURIComponent(intent.paymentId)+'/refunds',{
    apiKey,nodeEnv,method:'POST',idempotencyKey:key,
    body:{amount:{currency:intent.currency,value:formatProviderAmount(intent.amountCents,intent.currency)},
      description:'ShopEasy order #'+intent.orderId+' refund',
      metadata:{shopEasyRefundKey:key,shopEasyOrderId:String(intent.orderId)}}
  });
  return parseVerifiedRefund(refund,intent,key,apiKey);
}

export async function getMollieRefund({order,intent,refundId,apiKey,nodeEnv='development'}={}){
  const key=validateRefundIntent(intent,order);
  apiKeyOrThrow(apiKey,nodeEnv);
  const fingerprint=buildMollieCredentialFingerprint(apiKey);
  if(intent.credentialFingerprint!==fingerprint||order.payment_credential_fingerprint!==fingerprint)throw new Error('REFUND_CREDENTIAL_CHANGED');
  if(!validMollieResourceId(refundId,'re'))throw new Error('REFUND_REFERENCE_INVALID');
  const refund=await mollieRequest('payments/'+encodeURIComponent(intent.paymentId)+'/refunds/'+encodeURIComponent(refundId),{apiKey,nodeEnv});
  return parseVerifiedRefund(refund,intent,key,apiKey,refundId);
}

// Recover an unknown refund reference by reading the original payment's refunds.
// Never follow a provider-supplied URL directly: validate its cursor and construct
// the next request against the fixed Mollie origin and the original payment.
const REFUND_RECOVERY_PAGE_SIZE=25;
const REFUND_RECOVERY_MAX_PAGES=10;
function refundRecoveryCursor(next,path){
  if(!next||typeof next.href!=='string')throw new Error('REFUND_RECOVERY_PAGE_INVALID');
  let url;
  try{url=new URL(next.href);}catch{throw new Error('REFUND_RECOVERY_PAGE_INVALID');}
  const keys=[...url.searchParams.keys()];
  const cursor=url.searchParams.get('from');
  if(url.origin!=='https://api.mollie.com'||url.username||url.password||url.hash||
    url.pathname!=='/v2/'+path||keys.length!==2||url.searchParams.getAll('from').length!==1||
    url.searchParams.getAll('limit').length!==1||url.searchParams.get('limit')!==String(REFUND_RECOVERY_PAGE_SIZE)||
    !validMollieResourceId(cursor,'re'))throw new Error('REFUND_RECOVERY_PAGE_INVALID');
  return cursor;
}
export async function findMollieRefundForIntent({order,intent,apiKey,nodeEnv='development'}={}){
  const key=validateRefundIntent(intent,order);
  apiKeyOrThrow(apiKey,nodeEnv);
  const fingerprint=buildMollieCredentialFingerprint(apiKey);
  if(intent.credentialFingerprint!==fingerprint||order.payment_credential_fingerprint!==fingerprint)throw new Error('REFUND_CREDENTIAL_CHANGED');
  const path='payments/'+encodeURIComponent(intent.paymentId)+'/refunds';
  const seenIds=new Set(),seenCursors=new Set();
  let cursor=null,match=null;
  for(let page=0;page<REFUND_RECOVERY_MAX_PAGES;page++){
    const query=new URLSearchParams({limit:String(REFUND_RECOVERY_PAGE_SIZE)});
    if(cursor)query.set('from',cursor);
    const data=await mollieRequest(path+'?'+query.toString(),{apiKey,nodeEnv});
    const rows=data._embedded?.refunds;
    if(!Array.isArray(rows)||rows.length>REFUND_RECOVERY_PAGE_SIZE||
      !Number.isSafeInteger(data.count)||data.count!==rows.length||
      !data._links||typeof data._links!=='object'||Array.isArray(data._links))throw new Error('REFUND_RECOVERY_PAGE_INVALID');
    for(const refund of rows){
      if(!refund||refund.resource!=='refund'||!validMollieResourceId(refund.id,'re')||
        refund.paymentId!==intent.paymentId||seenIds.has(refund.id))throw new Error('REFUND_RECOVERY_PAGE_INVALID');
      assertMollieModeMatchesKey(refund,apiKey);
      seenIds.add(refund.id);
      if(refund.metadata?.shopEasyRefundKey===key){
        const verified=parseVerifiedRefund(refund,intent,key,apiKey);
        if(match)throw new Error('REFUND_RECOVERY_AMBIGUOUS');
        match=verified;
      }
    }
    const next=data._links.next;
    if(next==null){
      // A list response is not enough to finalize a refund. Read the matched
      // resource again, and validate its exact amount, metadata and identity.
      return match?getMollieRefund({order,intent,refundId:match.id,apiKey,nodeEnv}):null;
    }
    cursor=refundRecoveryCursor(next,path);
    if(!rows.length||seenCursors.has(cursor))throw new Error('REFUND_RECOVERY_PAGE_INVALID');
    seenCursors.add(cursor);
  }
  throw new Error('REFUND_RECOVERY_PAGE_LIMIT');
}
