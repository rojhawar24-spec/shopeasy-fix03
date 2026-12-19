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
  const fields=['legalName','businessAddress','enterpriseNumber','supportEmail','businessPhone','vatNumber','privacyPolicy','termsPolicy','shippingPolicy','returnsPolicy'];
  return fields.filter(key=>/\b(?:demo|demonstration|simulated|testing purposes|teststraat|fake)\b|example\.(?:com|org|net)|\+32\s*000\s*00\s*00\s*00/i.test(String(values?.[key]||'')));
}

// Prepare a form only. Never write on GET or change the store name, market,
// catalogue, prices or payment choices. Keep real entries in mixed drafts.
export function merchantSettingsDraft(data){
  const draft={...data,policies:{...data.policies}};
  for(const key of ['legalName','businessAddress','enterpriseNumber','supportEmail','businessPhone','vatNumber','bankContactName','bankContactEmail','bankContactPhone']){
    if(findDemoIdentityFields({termsPolicy:data[key]}).length)draft[key]='';
  }
  for(const key of ['privacy','terms','shipping','returns']){
    const translations={...data.policies?.[key]};
    for(const [language,body] of Object.entries(translations)){
      if(findDemoIdentityFields({termsPolicy:body}).length||/^[,،\s]+$/u.test(body))translations[language]='';
    }
    draft.policies[key]=translations;
    draft[key+'Policy']=translations.en??'';
  }
  draft.storeReady=data.launch?.publicCheckout?.ready===true;
  return draft;
}

const SALES_SETUP={
  en:['Set up sales','Check your products, prices, stock, taxes and delivery. Enter your business details and customer policies. Once all required items are complete, saving opens checkout to everyone, including guests. Customers pay on delivery.','Open store settings'],
  nl:['Verkoop instellen','Controleer de producten, prijzen, voorraad, belastingen en levering. Vul je bedrijfsgegevens en voorwaarden in. Zodra alles compleet is en je opslaat, kan iedereen bestellen, ook zonder account. Klanten betalen bij levering.','Open winkelinstellingen'],
  fr:['Configurer les ventes','Vérifiez les produits, les prix, le stock, les taxes et la livraison. Complétez les informations de l’entreprise et les conditions. Enregistrez le dossier complet pour ouvrir les commandes à tous, même sans compte. Paiement à la livraison.','Ouvrir les paramètres de la boutique'],
  ar:['إعداد المبيعات','تحقق من المنتجات والأسعار والمخزون والضرائب والتوصيل. أكمل بيانات المتجر والسياسات. عند حفظ جميع البيانات المطلوبة يصبح الطلب متاحًا للجميع حتى دون حساب. الدفع عند الاستلام.','فتح إعدادات المتجر'],
  ckb:['ڕێکخستنی فرۆشتن','کاڵاکان و نرخ و کۆگا و باج و گەیاندن بپشکنە. زانیارییەکانی کارەکەت و مەرجەکان پڕ بکەرەوە. کاتێک هەموو پێداویستییەکان تەواو بوون و پاشەکەوتت کرد، هەمووان تەنانەت بەبێ هەژمار دەتوانن داوا بکەن. پارە لە کاتی وەرگرتندا دەدرێت.','کردنەوەی ڕێکخستنەکانی فرۆشگا'],
  kmr:['ڕێکخستنا فرۆتنێ','بەرهەم و بها و کۆگەه و باج و گەهاندنێ بپشکنە. پێزانینێن کارێ خۆ و مەرجان پڕ بکە. دەمێ هەمی پێدڤی تەواو بن و پاشەکەفت دکەی، هەمی کەس دشێن بێ هەژمار ژی داخواز بکەن. پارە ل دەمێ وەرگرتنێ دهێتە دان.','ڤەکرنا ڕێکخستنێن فرۆشگەهێ']
};
export function salesSetupCopy(locale){
  const [title,instructions,action]=Object.hasOwn(SALES_SETUP,locale)?SALES_SETUP[locale]:SALES_SETUP.en;
  return {title,instructions,action};
}
