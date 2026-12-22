import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCheckoutAccess,resolvePublicCheckoutStatus,resolveHostedPaymentPolicy,hostedMutationBlocked,cardCheckoutAvailable} from '../src/services/checkout-access.js';
import {getPaymentProviderStatus} from '../src/services/payment-providers.js';
const manager={role:'manager',mfa_enabled:1};
test('preview always remains quote-only, including Manager sessions',()=>{
  for(const user of [null,{role:'customer'},manager])for(const demoIdentity of [false,true])assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'preview',demoIdentity,user}),{managerTest:false,quoteOnly:true});
});
test('no production role can save a simulated order or bypass missing merchant information',()=>{
  for(const user of [null,{role:'customer'},{role:'admin',mfa_enabled:1},{role:'manager',mfa_enabled:0}])assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'production',demoIdentity:true,user}),{managerTest:false,quoteOnly:true});
  assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'production',demoIdentity:true,user:manager}),{managerTest:false,quoteOnly:true});
});
test('configured production and other supported deployment paths keep their existing checkout access',()=>{
  assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'production',demoIdentity:false}),{managerTest:false,quoteOnly:false});
  assert.deepEqual(resolveCheckoutAccess(),{managerTest:false,quoteOnly:false});
});

test('Manager readiness is the actual public order gate, not a Manager test privilege',()=>{
  const ready={ready:true,demoIdentity:false};
  for(const environment of ['preview','development','',undefined])assert.deepEqual(resolvePublicCheckoutStatus({postgresDeployment:true,environment,launch:ready}),{ready:false,reason:'preview'});
  assert.deepEqual(resolvePublicCheckoutStatus({postgresDeployment:true,environment:'production',launch:{...ready,demoIdentity:true}}),{ready:false,reason:'identity'});
  assert.deepEqual(resolvePublicCheckoutStatus({postgresDeployment:true,environment:'production',launch:ready}),{ready:true,reason:'ready'});
  assert.deepEqual(resolvePublicCheckoutStatus({postgresDeployment:true,environment:'production',launch:{...ready,ready:false}}),{ready:false,reason:'setup'});
  assert.deepEqual(resolvePublicCheckoutStatus({launch:null}),{ready:false,reason:'setup'});
  assert.deepEqual(resolvePublicCheckoutStatus({launch:ready}),{ready:true,reason:'ready'});
});


test('hosted card checkout remains off by default, in preview, and without exact runtime approval',()=>{
  const base={postgresDeployment:true,environment:'production',nodeEnvironment:'production',apiKey:'live_fixture123'};
  for(const cardRuntimeApproved of [undefined,false,'true',1,null])assert.equal(resolveHostedPaymentPolicy({...base,cardRuntimeApproved}).cardCheckoutAllowed,false);
  for(const environment of ['preview','development','',undefined])assert.equal(resolveHostedPaymentPolicy({...base,environment,cardRuntimeApproved:true}).cardCheckoutAllowed,false);
  assert.equal(resolveHostedPaymentPolicy({...base,nodeEnvironment:'test',cardRuntimeApproved:true}).cardCheckoutAllowed,false);
  assert.equal(resolveHostedPaymentPolicy({...base,cardRuntimeApproved:true}).cardCheckoutAllowed,true);
  assert.equal(resolveHostedPaymentPolicy().cardCheckoutAllowed,true);
});

test('hosted callback is exact POST only, requires a live credential and survives switching off new checkout',()=>{
  const base={postgresDeployment:true,environment:'production',nodeEnvironment:'production',apiKey:'live_fixture123',cardRuntimeApproved:false};
  const policy=resolveHostedPaymentPolicy(base);
  assert.equal(policy.cardCheckoutAllowed,false);
  assert.equal(hostedMutationBlocked('POST','/payments/mollie/webhook',policy),false);
  for(const path of ['/payments/mollie/webhook/','/payments/mollie/other','/checkout/success/cancel','/checkout/success/returns','/admin/peppol','/admin/newsletter/send'])assert.equal(hostedMutationBlocked('POST',path,policy),true);
  assert.equal(hostedMutationBlocked('PUT','/payments/mollie/webhook',policy),true);
  for(const apiKey of ['',null,'test_fixture123',{},'live_bad-key'])assert.equal(hostedMutationBlocked('POST','/payments/mollie/webhook',resolveHostedPaymentPolicy({...base,apiKey})),true);
  for(const environment of ['preview','development',''])assert.equal(hostedMutationBlocked('POST','/payments/mollie/webhook',resolveHostedPaymentPolicy({...base,environment})),true);
  assert.equal(hostedMutationBlocked('POST','/payments/mollie/webhook',resolveHostedPaymentPolicy({...base,nodeEnvironment:'test'})),true);
  assert.equal(hostedMutationBlocked('GET','/checkout/success',policy),false);
});

test('hosted card requires both technical and merchant gates and excludes quote-only and Manager test orders',()=>{
  const live={mode:'cash_and_card',provider:'mollie',merchantCountry:'BE',currency:'EUR',apiKey:'live_fixture123',baseUrl:'https://shop.example.com',nodeEnv:'production',liveMerchantApproved:true};
  const hosted={postgresDeployment:true,environment:'production',nodeEnvironment:'production'};
  const customerAccess=resolveCheckoutAccess({...hosted,demoIdentity:false,user:null});
  const ready=resolveHostedPaymentPolicy({...hosted,cardRuntimeApproved:true,apiKey:live.apiKey});
  const status=getPaymentProviderStatus({...live,deploymentAllowsCardCheckout:ready.cardCheckoutAllowed});
  assert.equal(cardCheckoutAvailable(status,customerAccess),true);
  for(const changes of [{liveMerchantApproved:false},{apiKey:''},{apiKey:'test_fixture123'},{provider:'none'},{merchantCountry:''},{baseUrl:''},{mode:'cash_on_delivery'},{deploymentAllowsCardCheckout:false}]){
    assert.equal(cardCheckoutAvailable(getPaymentProviderStatus({...live,deploymentAllowsCardCheckout:true,...changes}),customerAccess),false);
  }
  for(const user of [null,manager])assert.equal(cardCheckoutAvailable(status,resolveCheckoutAccess({...hosted,demoIdentity:true,user})),false);
  assert.equal(cardCheckoutAvailable(status,resolveCheckoutAccess({...hosted,environment:'preview',demoIdentity:false})),false);
  assert.equal(cardCheckoutAvailable(status,null),false);
});


test('business readiness reports exactly the known placeholder fields without exposing their values',async()=>{
  const {findDemoIdentityFields}=await import('../src/launch-gate.js');
  assert.deepEqual(findDemoIdentityFields({legalName:'Demo store',supportEmail:'store@example.com',shippingPolicy:'Real reviewed shipping policy',termsPolicy:'For testing purposes',unexpected:'fake'}),['legalName','supportEmail','termsPolicy']);
  assert.deepEqual(findDemoIdentityFields({legalName:'Verified merchant',supportEmail:'owner@example.invalid',businessPhone:'+32412345678',termsPolicy:'Real reviewed terms'}),[]);
  assert.deepEqual(findDemoIdentityFields(null),[]);
});

test('both checkout handlers pass a defined shared card gate to the view and keep COD independent',async()=>{
  const {readFileSync}=await import('node:fs');
  const source=readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
  for(const [start,end] of [["app.get('/checkout',","app.post('/checkout',"],["app.post('/checkout',","app.get('/checkout/success'"]]){
    const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
    assert.ok(a>=0&&b>a);
    const handler=source.slice(a,b);
    assert.match(handler,/const checkoutCardEnabled=cardCheckoutAvailable\(payments\.status,access\);/);
    assert.match(handler,/paymentMode:payments\.mode,checkoutCardEnabled,/);
    assert.doesNotMatch(handler,/const cardCheckoutEnabled=/);
  }
  assert.equal(cardCheckoutAvailable({checkoutCardEnabled:false},{quoteOnly:false,managerTest:false}),false);
  assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'production',demoIdentity:false}),{managerTest:false,quoteOnly:false});
});

test('manager can identify and repair placeholder fields without a payment or email subscription',async()=>{
  const {readFileSync}=await import('node:fs');
  const settings=readFileSync(new URL('../views/admin/settings.ejs',import.meta.url),'utf8');
  const login=readFileSync(new URL('../views/login.ejs',import.meta.url),'utf8');
  assert.match(settings,/launch\.demoIdentityFields/);
  assert.match(settings,/Manage customer accounts/);
  assert.match(settings,/Cash on delivery does not require Mollie or a connected mail provider/);
  assert.match(settings,/href="#manager-business-identity"/);
  assert.match(login,/if\(next==='\/checkout'\)/);
  assert.match(login,/href="\/checkout" data-no-translate/);
});

test('only exact production POSTs for existing orders reach the protected cancellation and return handlers',()=>{
  const runtime={environment:'production',nodeEnvironment:'production'};
  const policy=resolveHostedPaymentPolicy({...runtime,postgresDeployment:true});
  for(const path of ['/checkout/success/returns','/checkout/success/cancel']){
    assert.equal(hostedMutationBlocked('POST',path,policy,runtime),false);
    for(const override of [{environment:'preview'},{nodeEnvironment:'test'},{environment:undefined}]){
      assert.equal(hostedMutationBlocked('POST',path,policy,{...runtime,...override}),true);
    }
    assert.equal(hostedMutationBlocked('PUT',path,policy,runtime),true);
    assert.equal(hostedMutationBlocked('POST',path+'/',policy,runtime),true);
  }
  for(const path of ['/checkout/other','/payments/mollie/webhook','/admin/peppol','/admin/newsletter/send']){
    assert.equal(hostedMutationBlocked('POST',path,policy,runtime),true);
  }
});

test('estimate never changes into an order or accepts personal contact or payment fields',async()=>{
  const {quoteRequestMatches}=await import('../src/services/checkout-access.js');
  const q={checkoutIntent:'estimate',shippingCity:'Liège',shippingCountry:'Belgium',shippingPostalCode:'4000'};
  assert.equal(quoteRequestMatches(q,true),true);
  assert.equal(quoteRequestMatches(q,false),false);
  assert.equal(quoteRequestMatches({customerEmail:'guest@example.invalid'},false),true);
  for(const field of ['customerEmail','customerPhone','shippingAddress','shippingName','paymentMethod','giftCardCode','customerNote','termsAccepted']){
    assert.equal(quoteRequestMatches({...q,[field]:'x'},true),false);
  }
  for(const shippingCity of ['','   ',['Brussel'],'a'.repeat(101),'Brussel\nGent']){
    assert.equal(quoteRequestMatches({...q,shippingCity},true),false);
  }
  assert.equal(quoteRequestMatches({...q,shippingPostalCode:'a'.repeat(21)},true),false);
});

test('hosted path policy matches Express case-insensitive routing',()=>{
  const preview={environment:'preview',nodeEnvironment:'production'};
  for(const path of ['/CheckOut/success/cancel','/PAYMENTS/mollie/webhook','/ADMIN/Newsletter/send','/Admin/peppol']){
    assert.equal(hostedMutationBlocked('POST',path,{},preview),true);
  }
});

test('each supported language has distinct delivery estimate copy',async()=>{
  const {estimateCopy}=await import('../src/services/checkout-access.js');
  const languages=['en','nl','fr','ar','ckb','kmr'];
  for(const key of Object.keys(estimateCopy('en'))){
    const labels=languages.map(lang=>estimateCopy(lang)[key]);
    assert.ok(labels.every(Boolean));
    assert.equal(new Set(labels).size,languages.length);
  }
});

test('the price-only checkout and cart use local estimate labels in each language',async()=>{
  const {estimateCopy}=await import('../src/services/checkout-access.js');
  const {readFileSync}=await import('node:fs');
  const view=p=>readFileSync(new URL('../views/'+p+'.ejs',import.meta.url),'utf8');
  assert.equal(estimateCopy('nl').approx,'schatting');
  assert.equal(estimateCopy('nl').calculate,'Totaal berekenen');
  assert.equal(estimateCopy('fr').approx,'estimation');
  for(const lang of ['ckb','kmr','ar']){
    const t=estimateCopy(lang);
    assert.match(t.approx,/\p{Script=Arabic}/u);
    assert.match(t.calculate,/\p{Script=Arabic}/u);
  }
  assert.equal(view('checkout').split('estimate.approx').length-1,3);
  assert.doesNotMatch(view('checkout'),/ · estimate['"]/);
  assert.match(view('cart'),/cartEstimate.*estimate.approx/);
  assert.match(view('cart'),/estimateOnly\?estimate.calculate/);
  assert.match(view('partials/footer'),/catalogOnly\?estimate.calculate/);
});

test('catalogue home replaces order promises in the page and its shared description, open shops keep their copy',async()=>{
  const {estimateCopy}=await import('../src/services/checkout-access.js');
  const {readFileSync}=await import('node:fs');
  const {default:ejs}=await import('ejs');
  const template=readFileSync(new URL('../views/home.ejs',import.meta.url),'utf8');
  function render(locale,catalogOnly){
    return ejs.render(template,{
      locale,catalogOnly,estimate:estimateCopy(locale),pageText:s=>s,newsletterNotice:'',
      heroEyebrow:'Shop',heroTitle:'Home',heroAccent:'',heroDescription:'Pay when your order arrives.',
      products:[],newProducts:[],categories:[],appearance:{compare:true},hasFeaturedProducts:false,
      heroImage:null,heroProduct:null
    },{includer:name=>({template:name==='partials/header'?'<meta name="description" content="<%= description %>">':' '})});
  }
  for(const locale of ['nl','en','fr','ar','ckb','kmr']){
    const html=render(locale,true);
    const copy=estimateCopy(locale);
    assert.ok(html.includes('content="'+copy.catalogueSummary+'"'));
    assert.ok(html.includes('>'+copy.catalogueSummary+'</p>'));
    assert.ok(html.includes(copy.deliveryLabel));
    assert.doesNotMatch(html,/Cash on delivery|Pay when your order arrives|An easy order|shop-service-strip/);
    const open=render(locale,false);
    assert.match(open,/content="Pay when your order arrives\."/);
    assert.match(open,/shop-service-strip/);
    assert.ok(!open.includes(copy.catalogueSummary));
  }
});

import {merchantSettingsDraft,salesSetupCopy,findDemoIdentityFields,evaluateLaunchReadiness} from '../src/launch-gate.js';
test('private seller form preserves saved values and never opens sales for placeholders',()=>{
  const existing={storeName:'My shop',products:[{id:7,price:200,stock:5}],marketSetupMode:'standard',legalName:'Demo shop',businessPhone:'+32 000 00 00 00',enterpriseNumber:'DEMO-123',vatNumber:'DEMO-VAT',businessAddress:'Teststraat 1',supportEmail:'support@example.com',bankContactName:'Demo shop',bankContactEmail:'contact@example.net',policies:{terms:{en:'For testing purposes only',ar:',,',nl:'Geldige voorwaarden'},shipping:{en:'Shipping by arrangement'}},launch:{publicCheckout:{ready:false}}};
  const pristine=structuredClone(existing);
  const draft=merchantSettingsDraft(existing);
  assert.deepEqual(draft,{...pristine,storeReady:false});
  assert.deepEqual(existing,pristine);
  assert.deepEqual(findDemoIdentityFields({vatNumber:'DEMO-VAT'}),['vatNumber']);
});
test('Belgian guest and account checkout opens only with complete merchant details and available stock',()=>{
  const data={mode:'simplified_cod',deliveryCountries:['Belgium'],storeName:'Shop',supportEmail:'sales@shop.invalid',businessPhone:'123456789',enterpriseNumber:'BE123',legalName:'Merchant',businessAddress:'Address',policies:true,pricesIncludeTax:true,shippingConfigured:true,deliveryCountriesConfigured:true,sellableProductCount:34};
  const hosted={postgresDeployment:true,environment:'production'};
  const gate=values=>resolvePublicCheckoutStatus({...hosted,launch:{ready:evaluateLaunchReadiness(values),demoIdentity:findDemoIdentityFields(values).length>0}});
  for(const key of ['supportEmail','businessPhone','enterpriseNumber','legalName','businessAddress','policies','pricesIncludeTax','shippingConfigured','deliveryCountriesConfigured','sellableProductCount'])assert.equal(gate({...data,[key]:null}).ready,false,key);
  assert.equal(gate({...data,vatNumber:'DEMO-VAT'}).ready,false);
  assert.equal(gate(data).ready,true);
  for(const user of [null,{role:'customer'},manager])assert.deepEqual(resolveCheckoutAccess({...hosted,user}),{managerTest:false,quoteOnly:false});
});
test('hosted order submission never generates a test order or takes a test flag from HTTP',async()=>{
  const {readFileSync}=await import('node:fs');
  const db=readFileSync(new URL('../src/db.js',import.meta.url),'utf8');
  const server=readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
  assert.match(db,/if\(testOrder&&\(isPostgresPreview\|\|/);
  assert.doesNotMatch(server,/testOrderNote|managerTestCheckout|testOrder:access/);
  assert.match(server,/if\(isTestOrder\(\{customer_note:rawCustomerNote\}\)\)/);
  assert.match(server,/testOrder:false\}\)/);
});
test('sales setup is available in all six storefront languages',()=>{
  assert.equal(new Set(['nl','en','fr','ar','ckb','kmr'].map(locale=>salesSetupCopy(locale).instructions)).size,6);
  assert.deepEqual(salesSetupCopy('__proto__'),salesSetupCopy('en'));
});
test('hosted manager form shows saved draft values after merging request locals and preserves the session',async()=>{
  const {readFileSync}=await import('node:fs');
  const {runInNewContext}=await import('node:vm');
  const source=readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
  const block=source.slice(source.indexOf('function render(res,view,data='),source.indexOf('function localRedirect('));
  const render=runInNewContext('('+block+')',{merchantSettingsDraft});
  const locals={salesSetup:salesSetupCopy('nl'),csrf:'isolated',supportEmail:'support@example.com',vatNumber:'DEMO-VAT',legalName:'Demo shop',storeReady:true};
  const data={storeName:'My shop',launch:{publicCheckout:{ready:false}},policies:{terms:{en:'Demo only'}}};
  const response={locals,render:(view,values)=>values};
  const values=render(response,'admin/settings',data);
  for(const key of ['supportEmail','legalName','vatNumber'])assert.equal(values[key],locals[key]);
  assert.equal(values.policies.terms.en,'Demo only');
  assert.equal(values.storeReady,false);
  assert.equal(values.storeName,'My shop');
  assert.equal(values.csrf,'isolated');
  assert.equal(render(response,'admin/settings',{...data,supportEmail:'correct@shop.invalid'}).supportEmail,'correct@shop.invalid');
  assert.equal(render(response,'admin/branding',data).legalName,locals.legalName);
});

test('saved examples remain editable without allowing the hosted store to accept them',()=>{
  const example={businessAddress:'Teststraat 1',enterpriseNumber:'DEMO-TEST-1',vatNumber:'DEMO-VAT-1',termsPolicy:'TEST'.repeat(12),supportEmail:'test@test.com',legalName:'onlytest',businessPhone:'+32 000 00000 00'};
  assert.deepEqual(findDemoIdentityFields(example).sort(),Object.keys(example).sort());
  assert.deepEqual(findDemoIdentityFields({legalName:'Latest Fashion',businessPhone:'+32 470 00 00 00',supportEmail:'info@shop.invalid',termsPolicy:'We test our products carefully before dispatch.'}),[]);
  const draft=merchantSettingsDraft({...example,launch:{publicCheckout:{ready:false}}});
  assert.equal(draft.enterpriseNumber,example.enterpriseNumber);
  assert.equal(draft.storeReady,false);
  assert.equal(salesSetupCopy('nl').saved,'Instellingen opgeslagen');
});

import {orderAvailability,orderControlCopy} from '../src/launch-gate.js';
test('the manager switch can pause sales but cannot bypass setup, identity or preview restrictions',()=>{
  const ready={ready:true,reason:'ready'};
  assert.deepEqual(orderAvailability(ready,'open').publicCheckout,ready);
  for(const status of ['closed',null,'OPEN','broken']){
    const control=orderAvailability(ready,status);
    assert.equal(control.checkoutEligible,true);
    assert.equal(control.ordersPaused,true);
    assert.deepEqual(control.publicCheckout,{ready:false,reason:'paused'});
  }
  for(const reason of ['setup','identity','preview']){
    for(const mode of ['open','closed']){
      const gate=orderAvailability({ready:false,reason},mode);
      assert.equal(gate.checkoutEligible,false);
      assert.equal(gate.publicCheckout.ready,false);
    }
  }
});
test('manager can identify opening and closing in all storefront languages',()=>{
  const labels=['nl','en','fr','ar','ckb','kmr'].map(orderControlCopy);
  assert.equal(new Set(labels.map(x=>x.enable)).size,6);
  assert.ok(labels.every(x=>x.pause&&x.enable&&x.pause!==x.enable));
  assert.equal(orderControlCopy('nl').enable,'Winkel openen');
  assert.equal(orderControlCopy('nl').pause,'Winkel sluiten');
});

test('opening instructions explain draft corrections and a distinct action in each language',()=>{
  const flows=['nl','en','fr','ar','ckb','kmr'].map(salesSetupCopy);
  assert.equal(new Set(flows.map(flow=>flow.saveOpen)).size,6);
  assert.equal(flows[0].saveOpen,'Opslaan en winkel openen');
  for(const entry of flows)assert.ok(entry.stillClosed&&entry.replace&&entry.vatHint&&entry.complete&&entry.guide);
});

test('the first submit saves a draft and only the separate manager submit requests opening',async()=>{
  const {readFileSync}=await import('node:fs');
  const template=readFileSync(new URL('../views/admin/settings.ejs',import.meta.url),'utf8');
  assert.match(template,/data-save-button[\s\S]+name="salesAction" value="open"/);
  assert.equal((template.match(/name="salesAction"/g)||[]).length,1);
  assert.match(template,/id="saved-<%= name %>"/);
  for(const key of ['legalName','businessAddress','enterpriseNumber','supportEmail','businessPhone','vatNumber']){
    assert.ok(template.includes('data-replace="'+key+'"'));
  }
});
