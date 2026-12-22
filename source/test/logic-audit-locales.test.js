import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as mail from '../src/services/email.js';
import { registrationNotice } from '../src/registration-copy.js';
import { authPolicyText } from '../src/auth-policy-copy.js';
import { withSelectedPublicLanguage } from '../src/seo-locales.js';
import { getUiLanguagePreferences, getDefaultUiLocale, SUPPORTED_UI_LOCALES } from '../src/store-config.js';
import { isSafeLocalPath } from '../src/security.js';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Badini authentication notices are no longer English fallbacks',()=>{
 for(const mode of [true,false])assert.notEqual(registrationNotice('kmr-Arab',mode),registrationNotice('en',mode));
 const phrase='Use 15–200 characters. Avoid common or repeated passwords.';
 assert.notEqual(authPolicyText('kmr',phrase),phrase);
 assert.match(authPolicyText('kmr',phrase),/١٥–٢٠٠/);
});
test('all six locales retain safe query parameters and submitted anchors',()=>{
 for(const locale of SUPPORTED_UI_LOCALES){
  const u=new URL(withSelectedPublicLanguage('/shop?sort=price&lang=ar#products',locale,'en'),'https://store.example');
  assert.equal(u.searchParams.get('sort'),'price');assert.equal(u.hash,'#products');
  assert.equal(u.searchParams.get('lang'),locale==='en'?null:locale);
 }
 assert.equal(withSelectedPublicLanguage('//other.example/path','kmr','en'),'/');
});
test('language POST preserves current locale for malformed or disabled choices',async()=>{
 const source=read('src/server.js'),start=source.indexOf("app.post('/language'"),end=source.indexOf('\n});',start);
 assert.ok(start>=0&&end>start);
 let handler;
 const app={post(_path,fn){handler=fn;}};
 vm.runInNewContext(source.slice(start,end+4),{app,getSetting:async key=>key==='ui_default_locale'?'en':'["en","nl","kmr"]',getUiLanguagePreferences,getDefaultUiLocale,SUPPORTED_UI_LOCALES,isSafeLocalPath,withSelectedPublicLanguage,process:{env:{}},isProd:false});
 for(const [language,expected] of [[['en'],'nl'],['ar','nl'],['kmr','kmr']]){
  let selected,destination;const res={locals:{locale:'nl'},cookie(_name,value){selected=value;},redirect(_status,url){destination=url;}};
  await handler({body:{language,returnTo:'/shop?sort=price'}},res);
  assert.equal(selected,expected);assert.equal(new URL(destination,'https://store.example').searchParams.get('lang'),expected);
 }
});
test('combined policy route keeps separate language metadata and uses accurate fallback notice',()=>{
 const source=read('src/server.js'),view=read('views/policy.ejs');
 assert.match(source,/policyParts:\[shipping,returns\]/);
 assert.match(source,/kmr: \{ privacy:/);
 assert.match(view,/Some or all of this information/);
 assert.match(view,/part\.actualLocale/);
 assert.match(view,/data-no-translate/);
});
test('transactional emails render all six languages and correct direction without sending real mail',async()=>{
 const previous={key:process.env.RESEND_API_KEY,from:process.env.EMAIL_FROM,fetch:globalThis.fetch};
 try{
  process.env.RESEND_API_KEY='re_test';process.env.EMAIL_FROM='test@example.test';
  const payloads=[];globalThis.fetch=async(_url,options)=>{payloads.push(JSON.parse(options.body));return {ok:true,json:async()=>({id:'test'})};};
  const recipient='customer@example.test';
  for(const locale of SUPPORTED_UI_LOCALES){
   const start=payloads.length;
   await mail.sendPasswordResetCodeEmail({email:recipient,code:'012345',locale});
   const order=await mail.prepareOrderNotificationEmail({locale,order:{id:22,email:recipient,status:'pending',currency:'EUR',total_cents:1200,payment_provider:'cash_on_delivery'},items:[]});
   await mail.sendEmailVerificationEmail({email:recipient,token:'test-token',verifyUrl:'https://store.example/verify-email?token=test-token',locale});
   await mail.sendReturnRequestEmail({email:recipient,orderId:22,requestId:3,status:'approved',locale});
   for(const kind of ['newsletter-confirm','stock-confirm','stock-available'])await mail.sendEngagementEmail({email:recipient,kind,actionUrl:'https://store.example/shop',locale});
   const all=[...payloads.slice(start),JSON.parse(order.payload)];
   assert.equal(all.length,7);
   const direction=['ckb','ar','kmr'].includes(locale)?'rtl':'ltr';
   for(const body of all){
    assert.ok(body.html.includes('<html lang="'+locale+'" dir="'+direction+'">'),locale);
    assert.ok(body.subject&&body.text);
   }
   if(locale==='kmr'){
    assert.match(all[0].subject,/کۆدێ/);assert.match(all[1].subject,/ئیمەیلا/);assert.match(all[2].subject,/ڤەگەڕاندنا/);
    assert.match(all.at(-1).subject,/داخوازی #22/);
   }
   if(locale!=='en')assert.ok(!all[3].text.includes('If you did not request this'));
  }
 }finally{
  globalThis.fetch=previous.fetch;
  for(const [key,value] of [['RESEND_API_KEY',previous.key],['EMAIL_FROM',previous.from]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
