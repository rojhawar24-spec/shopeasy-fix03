// Quote-only previews never create an order. A known demo identity must not
// accept public sales in a production deployment backed by the staging adapter.
export function resolveCheckoutAccess({postgresDeployment=false,environment='',demoIdentity=false,user=null}={}){
  if(!postgresDeployment)return {managerTest:false,quoteOnly:false};
  if(environment!=='production')return {managerTest:false,quoteOnly:true};
  if(!demoIdentity)return {managerTest:false,quoteOnly:false};
  const managerTest=mayCreateTestOrder(user);
  return {managerTest,quoteOnly:!managerTest};
}

// The Manager readiness panel must describe access for a PUBLIC customer,
// not the special access granted to an authenticated test-order Manager.
export function resolvePublicCheckoutStatus({postgresDeployment=false,environment='',launch=null}={}){
  const access=resolveCheckoutAccess({postgresDeployment,environment,demoIdentity:launch?.demoIdentity===true,user:null});
  if(postgresDeployment&&environment!=='production')return {ready:false,reason:'preview'};
  if(access.quoteOnly)return {ready:false,reason:'identity'};
  return launch?.ready===true?{ready:true,reason:'ready'}:{ready:false,reason:'setup'};
}

// The prefix is reserved for server-created, explicitly non-fulfillable orders.
// Preserve compatibility with previously stored test orders without a migration.
export const TEST_ORDER_PREFIX='[TEST ORDER - DO NOT SHIP]';
export function isTestOrder(order){
  return typeof order?.customer_note==='string'&&order.customer_note.startsWith(TEST_ORDER_PREFIX);
}
export function testOrderNote(note=''){
  return (TEST_ORDER_PREFIX+' '+String(note)).slice(0,500);
}
export function mayCreateTestOrder(user){
  return user?.role==='manager'&&Number(user.mfa_enabled)===1;
}


// Hosted PostgreSQL payments need an independent deployment acceptance decision.
// Turning off new checkout must not stop settlement of existing live payments.
// Neither preview nor synthetic Manager orders can initiate a real card payment.
export function resolveHostedPaymentPolicy({postgresDeployment=false,environment='',nodeEnvironment='',cardRuntimeApproved=false,apiKey=''}={}){
  const hosted=postgresDeployment===true;
  const production=hosted&&environment==='production'&&nodeEnvironment==='production';
  const liveCredential=typeof apiKey==='string'&&/^live_[A-Za-z0-9]+$/.test(apiKey.trim());
  return Object.freeze({
    cardCheckoutAllowed:!hosted||(production&&cardRuntimeApproved===true),
    webhookAllowed:!hosted||(production&&liveCredential)
  });
}

export function hostedMutationBlocked(method,path,policy,{environment,nodeEnvironment}={}){
  // Match Express case-insensitive paths, including optional trailing slashes.
  path=String(path).toLowerCase();
  // These two forms service existing orders without starting a payment.
  // Never open the rest of /checkout/ or enable writes in a preview.
  if(method==='POST' && environment==='production' && nodeEnvironment==='production' &&
    (path==='/checkout/success/cancel'||path==='/checkout/success/returns'))return false;
  if(['GET','HEAD','OPTIONS'].includes(method))return false;
  if(method==='POST'&&path==='/payments/mollie/webhook'&&policy?.webhookAllowed===true)return false;
  return ['/checkout/','/payments/','/admin/peppol','/admin/newsletter/send'].some(prefix=>path.startsWith(prefix));
}

export function cardCheckoutAvailable(status,access){
  return status?.checkoutCardEnabled===true&&access?.quoteOnly===false&&access?.managerTest===false;
}

// A quote form cannot become an order if a manager opens the store between
// loading the page and submitting it. A newly closed store fails closed too.
export function quoteRequestMatches(body,quoteOnly) {
  if(!quoteOnly)return body?.checkoutIntent===undefined;
  if(body?.checkoutIntent!=='estimate')return false;
  const keys=['_csrf','checkoutIntent','idempotencyKey','guestAccessToken','pricingQuoteId','shippingCountry','shippingCity','shippingPostalCode'];
  return Object.entries(body).every(([key,v])=>keys.includes(key)&&typeof v==='string')
    && validDestinationField(body.shippingCountry,80)
    && validDestinationField(body.shippingCity,100)
    && validDestinationField(body.shippingPostalCode??'',20,true);
}

function validDestinationField(value,max,optional=false) {
  return typeof value==='string' && value.length<=max && (optional||value.trim().length>0)
    && !/[\u0000-\u001f\u007f]/u.test(value);
}

const estimateLabels={
  en:['Price estimate','Delivery and taxes','Enter a country, town and, if applicable, postal code. You can check the total without sharing your contact details.','Orders are closed','Estimate updated','Check the destination and try again.'],
  nl:['Prijsberekening','Levering en btw','Vul het land, de gemeente en eventueel de postcode in. Je kunt het totaal bekijken zonder contactgegevens te delen.','Bestellen nog niet mogelijk','Prijs bijgewerkt','Controleer de bestemming en probeer opnieuw.'],
  fr:['Estimation du prix','Livraison et taxes','Indiquez le pays, la ville et, si nécessaire, le code postal. Vous pouvez vérifier le total sans fournir vos coordonnées.','Commandes fermées','Estimation mise à jour','Vérifiez la destination et réessayez.'],
  ar:['تقدير السعر','التوصيل والضرائب','أدخل البلد والمدينة والرمز البريدي إن وجد. يمكنك مراجعة المجموع من دون إدخال بيانات الاتصال.','الطلبات غير متاحة حالياً','تم تحديث السعر','تحقق من الوجهة وحاول مرة أخرى.'],
  ckb:['خەمڵاندنی نرخ','گەیاندن و باج','وڵات و شار و ئەگەر هەیە کۆدی پۆست بنووسە. بێ ئەوەی زانیاریی پەیوەندیت بدەیت دەتوانیت کۆی گشتی ببینیت.','داواکردن هێشتا چالاک نییە','نرخ نوێ کرایەوە','شوێنی گەیاندن بپشکنە و دووبارە هەوڵ بدەوە.'],
  kmr:['خەمڵاندنا بهای','گەهاندن و باج','وەلات و باژێر و ئەگەر هەبیت کودێ پۆستێ بنڤیسە. دکاری بێ پێزانینێن پەیوەندیێ کۆما گشتی ببینی.','داخازکرن هێشتا چالاک نینە','بها هاتە نویکرن','جهێ گەهاندنێ بپشکنە و دووبارە هەول بدە.']
};
const quotedLabels={
  en:['estimate','Calculate total'],
  nl:['schatting','Totaal berekenen'],
  fr:['estimation','Calculer le total'],
  ar:['تقديري','احسب المجموع'],
  ckb:['خەمڵێنراو','کۆی گشتی هەژمار بکە'],
  kmr:['خەملاندی','کۆیا گشتی بحەسێبە']
};
// A public catalogue can quote delivery without accepting orders.
// Keep the wording in sync with catalogOnly, not individual payment settings.
const catalogueLabels={
  en:['Browse products, compare prices and estimate delivery from your cart.', 'Compare products', 'Delivery estimate', 'Add an item to your cart to check delivery costs for your destination.', 'After creating your account, you’ll be signed in and taken to the home page.'],
  nl:['Bekijk producten, vergelijk prijzen en bereken de bezorgkosten in je winkelmandje.', 'Producten vergelijken', 'Bezorgkosten berekenen', 'Voeg een artikel toe aan je winkelmandje om de bezorgkosten voor jouw bestemming te berekenen.', 'Na registratie ben je meteen ingelogd en ga je naar de startpagina.'],
  fr:['Découvrez les produits, comparez les prix et estimez les frais de livraison depuis votre panier.', 'Comparer les produits', 'Estimation des frais', 'Ajoutez un article au panier pour calculer les frais de livraison à votre destination.', 'Après votre inscription, vous serez automatiquement connecté et redirigé vers l’accueil.'],
  ar:['تصفّح المنتجات وقارن الأسعار واحسب تكاليف التوصيل من سلة التسوق.', 'مقارنة المنتجات', 'تقدير تكلفة التوصيل', 'أضف منتجًا إلى السلة لحساب تكلفة التوصيل إلى وجهتك.', 'بعد إنشاء حسابك، ستُسجّل الدخول تلقائيًا وتنتقل إلى الصفحة الرئيسية.'],
  ckb:['بەرهەمەکان ببینە، نرخەکان بەراورد بکە و لە سەبەتەکەتدا تێچووی گەیاندن هەژمار بکە.', 'بەراوردی بەرهەمەکان', 'خەمڵاندنی تێچووی گەیاندن', 'بەرهەمێک بخەرە سەبەتەکەت بۆ ئەوەی تێچووی گەیاندن بۆ شوێنەکەت هەژمار بکەیت.', 'دوای دروستکردنی هەژمارەکەت، خۆکارانە دەچیتە ژوورەوە و دەگەڕێیتەوە بۆ لاپەڕەی سەرەکی.'],
  kmr:['بەرهەمان ببینە، بهایان بەراورد بکە و ل سەبەتێ خۆ تێچوونا گەهاندنێ بحەسێبە.', 'بەراوردکرنا بەرهەمان', 'خەملاندنا تێچوونا گەهاندنێ', 'بەرهەمەکی بێخە سەبەتێ خۆ دا تێچوونا گەهاندنێ بۆ جهێ خۆ بحەسێبی.', 'پشتی دروستکرنا هەژمارا خۆ، دێ ژ خۆیەوە بچییە ژوور و بزڤڕییە پەڕا سەرەکی.']
};
export function estimateCopy(locale) {
  const [title,heading,intro,closed,updated,invalid]=estimateLabels[locale]||estimateLabels.en;
  const [approx,calculate]=quotedLabels[locale]||quotedLabels.en;
  const [catalogueSummary,compareLabel,deliveryLabel,deliveryHint,signupHint]=catalogueLabels[locale]||catalogueLabels.en;
  return {title,heading,intro,closed,updated,invalid,approx,calculate,catalogueSummary,compareLabel,deliveryLabel,deliveryHint,signupHint};
}

const fieldSizes=Object.freeze({
  customerEmail:120,customerPhone:32,shippingName:120,shippingAddress:200,
  shippingPostalCode:20,shippingCountry:80,shippingCity:100,customerNote:500,
  giftCardCode:60,paymentMethod:40,idempotencyKey:100,guestAccessToken:200,
  pricingQuoteId:128,termsAccepted:8,checkoutIntent:16
});

// Reject repeated and overlong fields before normalisation. Truncating a street,
// postal code or payment reference can change the intent of the purchase.
export function validCheckoutFields(body) {
  return Boolean(body&&typeof body==='object'&&!Array.isArray(body)&&
    Object.entries(body).every(([key,v])=>typeof v==='string'&&
      (!Object.hasOwn(fieldSizes,key)||v.length<=fieldSizes[key])&&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v)&&
      (key==='customerNote'||!/[\r\n]/.test(v))));
}
