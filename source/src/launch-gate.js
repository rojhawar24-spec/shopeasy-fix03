const STRICT_MODE = 'standard';
const SIMPLIFIED_COD_MODE = 'simplified_cod';

export const MARKET_SETUP_MODES = Object.freeze({
  STANDARD: STRICT_MODE,
  SIMPLIFIED_COD: SIMPLIFIED_COD_MODE
});

export function normalizeMarketSetupMode(value) {
  return String(value || '').trim() === SIMPLIFIED_COD_MODE ? SIMPLIFIED_COD_MODE : STRICT_MODE;
}

// A merchant delivering to Belgium cannot bypass Belgian business disclosure
// requirements by selecting the lightweight COD setup profile. The delivery
// country list is authoritative on the server; UI language and currency are not.
const BELGIUM_COUNTRY_NAMES = new Set(['be', 'bel', 'belgium', 'belgie', 'belgique', 'belgien', 'belgio', 'belgica', 'بلجیکا', 'بەلجیکا', 'بەلجیک', 'بەلژیک', 'بەلژیکا', 'بەلژیکە', 'بەلجیکە', 'belcika']);
export function deliversToBelgium(countries = []) {
  return Array.isArray(countries) && countries.some(value => {
    if (typeof value !== 'string') return false;
    const normalized=value.normalize('NFD')
      .replace(/[ێیي]/g,'ی').replace(/ك/g,'ک').replace(/[\p{M}ـ]/gu,'').trim().toLowerCase();
    return normalized.split(/[\s,()&/\-]+/u).some(part=>BELGIUM_COUNTRY_NAMES.has(part));
  });
}

export function effectiveLaunchMode(mode, deliveryCountries = []) {
  return deliversToBelgium(deliveryCountries) ? STRICT_MODE : normalizeMarketSetupMode(mode);
}

export function minimumCustomerTermsLength(mode, deliveryCountries = []) {
  return effectiveLaunchMode(mode, deliveryCountries) === SIMPLIFIED_COD_MODE ? 20 : 40;
}

export function launchGateMessage(mode, deliveryCountries = []) {
  return effectiveLaunchMode(mode, deliveryCountries) === SIMPLIFIED_COD_MODE
    ? 'The manager must finish the basic store contact, delivery coverage, customer terms and product setup before accepting orders.'
    : 'The manager must finish business identity, tax, delivery-country coverage and customer-policy setup before accepting orders.';
}

export function evaluateLaunchReadiness({
  mode = STRICT_MODE,
  deliveryCountries = [],
  storeName = '',
  supportEmail = '',
  businessPhone = '',
  enterpriseNumber = '',
  legalName = '',
  businessAddress = '',
  policies = false,
  pricesIncludeTax = false,
  shippingConfigured = true,
  deliveryCountriesConfigured = false,
  sellableProductCount = 0,
  currencyReviewComplete = true
} = {}) {
  const setupMode = effectiveLaunchMode(mode, deliveryCountries);
  const hasContact = Boolean(String(supportEmail || '').trim() || String(businessPhone || '').trim());
  const hasTerms = policies !== null && typeof policies === 'object'
    ? String(Object(policies).terms || '').trim().length >= (setupMode === SIMPLIFIED_COD_MODE ? 20 : 40)
    : Boolean(policies);

  if (setupMode === SIMPLIFIED_COD_MODE) {
    return Boolean(
      String(storeName || '').trim() &&
      hasContact &&
      hasTerms &&
      shippingConfigured &&
      deliveryCountriesConfigured &&
      Number(sellableProductCount) > 0 &&
      currencyReviewComplete
    );
  }

  return Boolean(
    String(storeName || '').trim() &&
    String(supportEmail || '').trim() &&
    String(businessPhone || '').trim() &&
    String(enterpriseNumber || '').trim() &&
    String(legalName || '').trim() &&
    String(businessAddress || '').trim() &&
    policies === true &&
    pricesIncludeTax &&
    shippingConfigured &&
    deliveryCountriesConfigured &&
    Number(sellableProductCount) > 0 &&
    currencyReviewComplete
  );
}


// Only known field names are returned; never echo business values in diagnostics.
// Reuse the existing demo marker rule so the owner checklist cannot disagree
// with the production checkout gate.
export function findDemoIdentityFields(values={}){
  const fields=['legalName','businessAddress','enterpriseNumber','supportEmail','businessPhone','privacyPolicy','termsPolicy','shippingPolicy','returnsPolicy'];
  return fields.filter(key=>/\b(?:demo|demonstration|simulated|testing purposes|teststraat|fake)\b|example\.(?:com|org|net)|\+32\s*000\s*00\s*00\s*00/i.test(String(values?.[key]||'')));
}
