import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPriceFormatter,readPolicySet} from '../src/storefront-read-optimizations.js';
import {createSettingsBatcher} from '../postgres/settings-batcher.mjs';
import {SUPPORTED_CURRENCIES,isValidCurrency,currencyMinorUnitDigits,currencyMinorUnitFactor} from '../src/security.js';
import {SUPPORTED_UI_LOCALES,getIntlLocaleForUi} from '../src/store-config.js';

const fields=Object.freeze({privacy:'privacy_policy',terms:'terms_policy',shipping:'shipping_policy',returns:'returns_policy'});
test('settings policy reads complete in one actual settings-batcher query and never retain old data',async()=>{
  const calls=[];
  const data=new Map([['terms_policy','Original terms'],['privacy_policy_nl','Dutch privacy'],['returns_policy_fr',''],['privacy_policy_kmr','Badini privacy']]);
  const read=createSettingsBatcher(async keys=>{calls.push(keys);return new Map(keys.filter(k=>data.has(k)).map(k=>[k,data.get(k)]));});
  const result=await readPolicySet(fields,read);
  assert.equal(calls.length,1);
  assert.equal(calls[0].length,24);
  assert.equal(new Set(calls[0]).size,24);
  for(const field of Object.keys(fields)) assert.deepEqual(Object.keys(result[field]),['en','ckb','ar','nl','fr','kmr']);
  assert.equal(result.terms.en,'Original terms');
  assert.equal(result.privacy.nl,'Dutch privacy');
  assert.equal(result.privacy.kmr,'Badini privacy');
  assert.equal(result.returns.fr,'');
  assert.equal(result.shipping.ar,'');
  data.set('terms_policy','Edited terms');
  assert.equal((await readPolicySet(fields,read)).terms.en,'Edited terms');
  assert.equal(calls.length,2);
});
test('policy read failure rejects instead of silently publishing stale/default policy',async()=>{
  const read=createSettingsBatcher(async()=>{throw new Error('db unavailable');});
  await assert.rejects(readPolicySet(fields,read),/db unavailable/);
});
test('reused formatters preserve all supported currency precisions and UI languages',()=>{
  for(const ui of SUPPORTED_UI_LOCALES){
    const locale=getIntlLocaleForUi(ui),format=createPriceFormatter(locale);
    for(const input of [...SUPPORTED_CURRENCIES,'eur','invalid',['EUR'],null]){
      const code=isValidCurrency(input)?String(input).toUpperCase():'EUR';
      const digits=currencyMinorUnitDigits(code);
      const old=new Intl.NumberFormat(locale,{style:'currency',currency:code,minimumFractionDigits:digits,maximumFractionDigits:digits});
      for(const amount of [0,1,1999,-1999,1234567]) assert.equal(format(amount,input),old.format(amount/currencyMinorUnitFactor(code)));
    }
  }
});
test('repeated prices reuse formatter machinery, with no price-value cache',()=>{
  const original=Intl.NumberFormat;
  let constructions=0;
  try {
    Intl.NumberFormat=new Proxy(original,{construct(target,args){constructions++;return Reflect.construct(target,args);}});
    const format=createPriceFormatter('en-GB');
    const first=format(100,'EUR'),afterFirst=constructions;
    assert.ok(afterFirst>0);
    for(let i=0;i<100;i++) format(i,'EUR');
    assert.equal(constructions,afterFirst);
    assert.notEqual(format(101,'EUR'),first);
    for(let i=0;i<100;i++) format(i,'not-a-currency-'+i);
    assert.equal(constructions,afterFirst);
  } finally {Intl.NumberFormat=original;}
});
test('optimized readers are connected to the runtime without changing checkout write gates',()=>{
  const server=readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
  assert.match(server,/app\.locals\.formatPrice = createPriceFormatter\('en-GB'\)/);
  assert.match(server,/res\.locals\.formatPrice = createPriceFormatter\(displayLocale\)/);
  assert.match(server,/return readPolicySet\(POLICY_FIELDS,getSetting\)/);
  const post=server.slice(server.indexOf("app.post('/checkout',"),server.indexOf("app.get(",server.indexOf("app.post('/checkout',")+10));
  assert.match(post,/storeLaunchConfig\(\)/);
  assert.match(server,/private, no-store, max-age=0/);
});
