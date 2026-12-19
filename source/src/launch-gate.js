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
  return fields.filter(key=>{
    const value=String(values?.[key]||'').trim();
    if(key==='supportEmail'&&/^test@test\.com$/i.test(value))return true;
    if(key==='businessPhone'&&/^\+32000/.test(value.replace(/[\s()-]/g,'')))return true;
    return /\b(?:demo|demonstration|simulated|testing purposes|teststraat|fake|onlytest)\b|(?:test){3,}|example\.(?:com|org|net)/i.test(value);
  });
}

// The authenticated manager must see exactly what was saved. Public display
// and order eligibility are controlled separately by the launch checks.
export function merchantSettingsDraft(data){
  return {...data,storeReady:data.launch?.publicCheckout?.ready===true};
}

const SAVE_MESSAGES={
  nl:['Instellingen opgeslagen','Klanten kunnen bestellen.','Bestellen is nog gesloten. Je gegevens blijven bewaard.','Vervang de voorbeeldgegevens hieronder. Laat een optioneel veld leeg als het niet van toepassing is.','Controleer of je prijzen inclusief belasting zijn en bevestig dit als het klopt.','Bekijk wat nog nodig is','Prijzen inclusief belasting'],
  en:['Settings saved','Customers can place orders.','Orders are still closed. Your changes are saved.','Replace the example entries below. Clear optional fields that do not apply.','Check whether your prices include tax and confirm if correct.','Review remaining steps','Prices include tax'],
  fr:['Paramètres enregistrés','Les clients peuvent commander.','Les commandes restent fermées. Vos données sont enregistrées.','Remplacez les exemples ci-dessous. Laissez les champs facultatifs vides si nécessaire.','Vérifiez que vos prix comprennent les taxes et confirmez si nécessaire.','Voir les étapes restantes','Prix taxes comprises'],
  ar:['تم حفظ الإعدادات','يمكن للعملاء الطلب.','الطلبات مغلقة حاليًا. تم حفظ بياناتك.','استبدل البيانات التجريبية أدناه واترك الحقول الاختيارية فارغة إن لم تنطبق.','تحقق من شمول الأسعار للضرائب وأكّد ذلك إذا كان صحيحًا.','عرض الخطوات المتبقية','الأسعار تشمل الضرائب'],
  ckb:['ڕێکخستنەکان پاشەکەوت کران','کڕیاران دەتوانن داوا بکەن.','وەرگرتنی داواکاری هێشتا داخراوە. زانیارییەکانت پاشەکەوت کران.','نموونەکانی خوارەوە بگۆڕە. خانە ئارەزوومەندەکان بەتاڵ بهێڵە ئەگەر پێویست نین.','بپشکنە ئایا باج لە نرخدایە و ئەگەر ڕاستە پشتڕاستی بکەوە.','هەنگاوە ماوەکان ببینە','باج لە نرخدایە'],
  kmr:['ڕێکخستن هاتنە پاشەکەفتکرن','بکارئینەر دشێن داخواز بکەن.','داخواز هێشتا گرتینە. پێزانینێن تە هاتنە پاشەکەفتکرن.','نموونەیێن خوارێ بگوهۆڕە. خانەیێن ئیختیاری بەتاڵ بهێلە ئەگەر پێدڤی نەبن.','بپشکنە کا باج د بهای دا هەیە و ئەگەر دروستە پشتڕاست بکە.','پێنگاڤێن مای بنێرە','باج د بهای دا هەیە']
};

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
  const [saved,open,closed,examples,tax,review,taxLabel]=Object.hasOwn(SAVE_MESSAGES,locale)?SAVE_MESSAGES[locale]:SAVE_MESSAGES.en;
  return {title,instructions,action,saved,open,closed,examples,tax,review,taxLabel};
}
