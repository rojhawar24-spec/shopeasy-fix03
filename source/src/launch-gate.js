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
// Use the same expressions in the manager's live hints and the server gate.
// Only the server can decide whether to accept orders.
const exampleText=/\b(?:demo|demonstration|simulated|testing purposes|teststraat|fake|onlytest)\b|(?:test){3,}|example\.(?:com|org|net)|(?:python\s+bot\.py\s*){2,}|^r{6,}$|^R-(?:TES8T|V8T)-999R$/i;
const exampleEmail=/^test@test\.com(?:sr)?$/i;
const examplePhone=/^\+32(?:000|111111111$)/;
const exampleChecks=Object.freeze({text:exampleText.source,email:exampleEmail.source,phone:examplePhone.source});
export function findDemoIdentityFields(values={}){
  const fields=['legalName','businessAddress','enterpriseNumber','supportEmail','businessPhone','vatNumber','privacyPolicy','termsPolicy','shippingPolicy','returnsPolicy'];
  return fields.filter(key=>{
    const value=String(values?.[key]||'').trim();
    if(key==='supportEmail'&&exampleEmail.test(value))return true;
    if(key==='businessPhone'&&examplePhone.test(value.replace(/[\s()-]/g,'')))return true;
    return exampleText.test(value);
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
  en:['Set up sales','Review products, prices, stock, tax and delivery. Save your business details and policies, then choose “Open store” on the dashboard.','Open store settings'],
  nl:['Verkoop instellen','Controleer de producten, prijzen, voorraad, belastingen en levering. Sla je bedrijfsgegevens en voorwaarden op. Kies daarna ‘Winkel openen’ in Beheer.','Open winkelinstellingen'],
  fr:['Configurer les ventes','Vérifiez les produits, prix, stocks, taxes et la livraison. Enregistrez les coordonnées de l’entreprise et les conditions, puis choisissez « Ouvrir la boutique » dans le tableau de bord.','Ouvrir les paramètres de la boutique'],
  ar:['إعداد المبيعات','راجع المنتجات والأسعار والمخزون والضرائب والتوصيل. احفظ بيانات المتجر والسياسات ثم اختر «فتح المتجر» في لوحة التحكم.','فتح إعدادات المتجر'],
  ckb:['ڕێکخستنی فرۆشتن','کاڵا، نرخ، کۆگا، باج و گەیاندن بپشکنە. زانیاری و مەرجەکان پاشەکەوت بکە و لە بەڕێوەبردندا «کردنەوەی فرۆشگا» هەڵبژێرە.','کردنەوەی ڕێکخستنەکانی فرۆشگا'],
  kmr:['ڕێکخستنا فرۆتنێ','بەرهەم و بها و کۆگەه و باج و گەهاندنێ بپشکنە. پێزانین و مەرجان پاشەکەفت بکە و پاشی «ڤەکرنا فرۆشگەهێ» ل بەڕێڤەبرنێ هەلبژێرە.','ڤەکرنا ڕێکخستنێن فرۆشگەهێ']
};
const OPENING_STEPS={
  nl:['Gegevens invullen en openen','Opslaan en winkel openen','Vervang deze voorbeeldtekst','Vul je eigen btw-nummer in of laat dit leeg als je geen btw-nummer hebt.','Controleer de gemarkeerde velden. Zodra alles klopt, kun je onderaan de winkel openen.','Markt en talen','Levering, betalen en andere instellingen','Opgeslagen. De winkel is nog gesloten.'],
  en:['Complete details and open','Save and open store','Replace this example','Enter your VAT number or leave blank if it does not apply.','Check the marked fields. When everything is correct, open the store at the bottom of this form.','Market and languages','Delivery, payments and other settings','Saved. The store is still closed.'],
  fr:['Compléter et ouvrir','Enregistrer et ouvrir la boutique','Remplacez cet exemple','Renseignez votre numéro de TVA ou laissez vide si non applicable.','Vérifiez les champs signalés, puis ouvrez la boutique en bas du formulaire.','Marché et langues','Livraison, paiements et autres paramètres','Données enregistrées. La boutique reste fermée.'],
  ar:['إكمال البيانات وفتح المتجر','حفظ وفتح المتجر','استبدل هذا المثال','أدخل رقم ضريبة القيمة المضافة أو اتركه فارغًا إن لم ينطبق عليك.','راجع الحقول المحددة ثم افتح المتجر من أسفل النموذج.','السوق واللغات','التوصيل والدفع وإعدادات أخرى','تم الحفظ. المتجر ما زال مغلقًا.'],
  ckb:['تەواوکردنی زانیاری و کردنەوە','پاشەکەوتکردن و کردنەوەی فرۆشگا','ئەم نموونەیە بگۆڕە','ژمارەی باج بنووسە یان ئەگەر بۆت ناگونجێت بەتاڵی بهێڵە.','خانە دیاریکراوەکان بپشکنە و لە خوارەوە فرۆشگاکە بکەرەوە.','بازاڕ و زمانەکان','گەیاندن و پارەدان و ڕێکخستنەکانی تر','پاشەکەوت کرا. فرۆشگاکە هێشتا داخراوە.'],
  kmr:['پێزانینان تەمام بکە و ڤەکە','پاشەکەفتکرن و ڤەکرنا فرۆشگەهێ','ڤێ نموونەیێ بگوهۆڕە','ژمارا باجێ بنڤیسە یان بەتاڵ بهێلە ئەگەر پێدڤی نەبیت.','خانەیێن دیارکری بپشکنە و ل خوارێ فرۆشگەهێ ڤەکە.','بازاڕ و زمان','گەهاندن و پارەدان و ڕێکخستنێن دی','هاتە پاشەکەفتکرن. فرۆشگەه هێشتا گرتییە.']
};
const CORRECTION_COPY={
  nl:['Velden met voorbeeldgegevens','Selecteer alles','Vervang de hele inhoud van elk gemarkeerd veld. Alleen tekst toevoegen laat het voorbeeld staan.','Ga naar het volgende voorbeeld','Gebruik hier je eigen Engelse tekst van minimaal 40 tekens.','Alle voorbeelden vervangen. Sla op om de overige gegevens te controleren.'],
  en:['Fields containing examples','Select all','Replace the entire contents of each marked field. Adding text leaves the old example in place.','Go to next example','Use your own English text of at least 40 characters here.','All examples replaced. Save to check the other requirements.'],
  fr:['Champs contenant des exemples','Tout sélectionner','Remplacez tout le contenu des champs signalés. Ajouter du texte laisse l’exemple en place.','Exemple suivant','Saisissez votre propre texte en anglais de 40 caractères minimum.','Exemples remplacés. Enregistrez pour vérifier les autres conditions.'],
  ar:['حقول تحتوي على أمثلة','تحديد الكل','استبدل محتوى كل حقل محدد بالكامل. إضافة نص تبقي المثال القديم.','المثال التالي','اكتب نصك بالإنجليزية بما لا يقل عن 40 حرفًا.','تم استبدال الأمثلة. احفظ للتحقق من الشروط الأخرى.'],
  ckb:['خانەکانی نموونە','هەمووی دیاری بکە','هەموو ناوەڕۆکی خانە دیاریکراوەکان بگۆڕە. زیادکردنی دەق نموونەکە ناسڕێتەوە.','نموونەی داهاتوو','دەقی خۆت بە ئینگلیزی بنووسە، بەلایەنی کەم ٤٠ پیت.','نموونەکان گۆڕدران. پاشەکەوت بکە بۆ پشکنینی مەرجەکانی تر.'],
  kmr:['خانەیێن نموونە','هەمیان دیار بکە','هەمی ناڤەڕۆکا خانەیێن دیارکری بگوهۆڕە. زێدەکرنا دەقی نموونەیێ ژناڤ نابەت.','نموونەیا پاشتر','دەقێ خۆ ب ئینگلیزی بنڤیسە، کێمتر ژ ٤٠ پیتان نەبیت.','نموونە هاتنە گوهۆڕین. پاشەکەفت بکە بۆ پشکنینا مەرجێن دی.']
};
export function salesSetupCopy(locale){
  const [exampleCount,selectAll,replaceAll,nextExample,policyHint,examplesDone]=Object.hasOwn(CORRECTION_COPY,locale)?CORRECTION_COPY[locale]:CORRECTION_COPY.en;
  const [complete,saveOpen,replace,vatHint,guide,market,advanced,stillClosed]=Object.hasOwn(OPENING_STEPS,locale)?OPENING_STEPS[locale]:OPENING_STEPS.en;
  const [title,instructions,action]=Object.hasOwn(SALES_SETUP,locale)?SALES_SETUP[locale]:SALES_SETUP.en;
  const [saved,open,closed,examples,tax,review,taxLabel]=Object.hasOwn(SAVE_MESSAGES,locale)?SAVE_MESSAGES[locale]:SAVE_MESSAGES.en;
  return {exampleChecks,exampleCount,selectAll,replaceAll,nextExample,policyHint,examplesDone,title,instructions,action,saved,open,closed,examples,tax,review,taxLabel,complete,saveOpen,replace,vatHint,guide,market,advanced,stillClosed};
}

// A manager may pause intake independently of the catalogue and of fulfilment.
export function orderAvailability(configured,stored){
  const ordersPaused=stored!=='open';
  const checkoutEligible=configured.ready===true;
  const publicCheckout=ordersPaused&&checkoutEligible?{ready:false,reason:'paused'}:configured;
  return {ordersPaused,checkoutEligible,publicCheckout};
}

const ORDER_CONTROL={
  en:["Store open", "Store closed", "Open store", "Close store", "Customers can place orders. Closing pauses new orders only.", "Products are visible. Customers cannot place new orders.", "Complete the required store settings before opening.", "Keep store closed"],
  nl:["Winkel open", "Winkel gesloten", "Winkel openen", "Winkel sluiten", "Klanten kunnen bestellen. Sluiten pauzeert alleen nieuwe bestellingen.", "Je producten blijven zichtbaar.", "Vul eerst je winkelgegevens in.", "Winkel gesloten houden"],
  fr:["Boutique ouverte", "Boutique fermée", "Ouvrir la boutique", "Fermer la boutique", "Les clients peuvent commander. La fermeture suspend uniquement les nouvelles commandes.", "Les produits restent visibles. Les nouvelles commandes sont suspendues.", "Complétez les paramètres requis avant l’ouverture.", "Garder la boutique fermée"],
  ar:["المتجر مفتوح", "المتجر مغلق", "فتح المتجر", "إغلاق المتجر", "يمكن للعملاء الطلب. الإغلاق يوقف الطلبات الجديدة فقط.", "المنتجات ظاهرة ولا يمكن تقديم طلبات جديدة.", "أكمل إعدادات المتجر المطلوبة أولاً.", "إبقاء المتجر مغلقًا"],
  ckb:["فرۆشگا کراوەیە", "فرۆشگا داخراوە", "کردنەوەی فرۆشگا", "داخستنی فرۆشگا", "کڕیاران دەتوانن داوا بکەن. داخستن تەنها داواکاریی نوێ ڕادەگرێت.", "کاڵاکان دەبینرێن. داواکاریی نوێ وەرناگیرێت.", "سەرەتا ڕێکخستنە پێویستەکان تەواو بکە.", "فرۆشگا بە داخراوی بهێڵەوە"],
  kmr:["فرۆشگەه ڤەکرییە", "فرۆشگەه گرتییە", "ڤەکرنا فرۆشگەهێ", "گرتنا فرۆشگەهێ", "کڕیار دشێن داخواز بکەن. گرتن بتنێ داخوازێن نوی ڕادگریت.", "بەرهەم دیارن. داخوازێن نوی ناهێنە وەرگرتن.", "بەری هەمی تشتێ ڕێکخستنێن پێدڤی تەواو بکە.", "فرۆشگەهێ گرتی بهێلە"]
};
export function orderControlCopy(locale){
  const [open,closed,enable,pause,accepting,paused,missing,keepClosed]=Object.hasOwn(ORDER_CONTROL,locale)?ORDER_CONTROL[locale]:ORDER_CONTROL.en;
  return {open,closed,enable,pause,accepting,paused,missing,keepClosed};
}
