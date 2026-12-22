import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {moneyCents,formatMoneyInput,isValidPhone} from '../src/security.js';
import {parseShippingZoneRules,parseTaxRules,selectCommerceRule,calculateConfiguredTax} from '../src/commerce-rules.js';
import {createPriceFormatter} from '../src/storefront-read-optimizations.js';
import {deliversToBelgium,effectiveLaunchMode} from '../src/launch-gate.js';
import {validCheckoutFields} from '../src/services/checkout-access.js';

test('Arabic and Kurdish prices use explicit decimal and grouping symbols in the shop and manager preview',()=>{
  const js=readFileSync(new URL('../public/js/app.js',import.meta.url),'utf8');
  const block=js.slice(js.indexOf('const parseMoneyForPreview'),js.indexOf('const updateDiscountPreview'));
  for(const [code,value,expected] of [
    ['IQD','٢٥٬٠٠٠',25000000],['IQD','۲۵٬۰۰۰٫۱۲۵',25000125],['IQD','١٢٫١',12100],
    ['EUR','١٬٢٣٤٫٥٦',123456],['EUR','€ ۱۲٫۵۰',1250],['EUR','٢٫٥٠٠',null],['IQD','١٬٢',null],
    ['IQD','١٬٠٠٠.١٢٥',null],['IQD','٢٫٠٠٠٠',null],['EUR','۱٫٢٫٣',null]
  ]){
    assert.equal(moneyCents(value,code),expected);
    const preview=vm.runInNewContext(block+';parseMoneyForPreview(value)',{
      value,document:{querySelector:()=>({getAttribute:()=>code})},currencyFractionDigits:()=>code==='IQD'?3:2
    });
    assert.equal(preview,expected===null?null:expected/(code==='IQD'?1000:100));
  }
  assert.ok(isValidPhone('+٩٦٤ ٧٥٠ ١٢٣ ٤٥٦٧'));
  assert.ok(!isValidPhone(['12345678']));
});

test('postal rules cannot silently fall back to another fee for Kurdish or Arabic digits',()=>{
  const fees=parseShippingZoneRules('Iraq | * | ٤٤ | ٥٬٠٠٠٫١٢٥\nIraq | * | * | 1','IQD',['Iraq']);
  assert.ok(fees.valid);
  for(const postalCode of ['۴۴۰۰۱','٤٤٠٠١','44001']){
    assert.equal(selectCommerceRule(fees.rules,{country:'Iraq',city:'Erbil',postalCode}).feeCents,5000125);
  }
  assert.ok(!parseShippingZoneRules('Iraq | * | ۴۴ | 1\nIraq | * | 44 | 2','IQD',['Iraq']).valid);
  const taxes=parseTaxRules('Belgium | * | ١٠ | ٢١٫٠٠ | yes',['Belgium']);
  assert.ok(taxes.valid);
  const rule=selectCommerceRule(taxes.rules,{country:'Belgium',city:'Brussel',postalCode:'1000'});
  assert.equal(calculateConfiguredTax({...rule,taxableItemsCents:2495,shippingCents:599,includesTax:true}),537);
});

test('large safe-integer amounts round-trip exactly through inputs and localized prices',()=>{
  const fmt=createPriceFormatter('en-GB');
  for(const [code,digits] of [['IQD',3],['EUR',2]]){
    const intl=new Intl.NumberFormat('en-GB',{style:'currency',currency:code,minimumFractionDigits:digits,maximumFractionDigits:digits});
    for(let n=0;n<40;n++){
      const units=Number.MAX_SAFE_INTEGER-n;
      const input=formatMoneyInput(units,code);
      assert.equal(moneyCents(input,code),units);
      assert.equal(fmt(units,code),intl.format(input));
    }
  }
});

test('strict Belgian setup includes Arabic, Sorani, Badini and bilingual shipping labels',()=>{
  for(const name of ['بلجيكا','بەلجیکا','بەلژیک','بەلجێکا','Belçîka','BEL','België / Belgique','Belgium (BE)']){
    assert.ok(deliversToBelgium([name]),name);
    assert.equal(effectiveLaunchMode('simplified_cod',[name]),'standard');
  }
  assert.equal(deliversToBelgium(['Iraq','هەرێمی کوردستان']),false);
});

test('checkout fields cannot be duplicated or silently truncated',()=>{
  assert.equal(validCheckoutFields({customerNote:'First line\nSecond line',shippingCity:'هەولێر'}),true);
  for(const body of [null,[],{customerEmail:['a','b']},{shippingCity:'x'.repeat(101)},{shippingPostalCode:'4'.repeat(21)},{paymentMethod:['card']},{shippingAddress:'a\0b'},{customerPhone:'1\r2'},{giftCardCode:{}}]){
    assert.equal(validCheckoutFields(body),false);
  }
});
