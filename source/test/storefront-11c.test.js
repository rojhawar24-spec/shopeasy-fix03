import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ejs from 'ejs';

const read = p => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
const product = read('views/product.ejs');
const app = read('public/js/app.js');
const locales = ['en','nl','fr','ckb','kmr','ar'];
const copyStart = product.indexOf('<%\nconst productStockCopy =');
const copyEnd = product.indexOf('%>', copyStart) + 2;
assert.ok(copyStart >= 0 && copyEnd > copyStart);
const copyBlock = product.slice(copyStart,copyEnd);
const stockStart = app.indexOf('      if (stockLabel) {');
const stockEnd = app.indexOf('      if (stockDot)',stockStart);
assert.ok(stockStart >= 0 && stockEnd > stockStart);
const stockUpdate = new vm.Script(app.slice(stockStart,stockEnd));

function copyFor(locale) {
  return JSON.parse(ejs.render(copyBlock+'<%- JSON.stringify(productStockCopy) %>',{locale}));
}
function update(copy,available,chosen,availableStock,originalAggregateStock) {
  const stockLabel={dataset:{stockIn:copy[0],stockOut:copy[1],stockChoose:copy[2]}};
  const stockCount={dataset:{stockTotal:copy[3],stockCombination:copy[4],stockUnavailable:copy[5],stockEmpty:copy[6]}};
  stockUpdate.runInNewContext({stockLabel,stockCount,available,chosen,availableStock,originalAggregateStock});
  return [stockLabel.textContent,stockCount.textContent];
}
for(const locale of locales) {
  test('localized variant stock states: '+locale,()=>{
    const copy=copyFor(locale);
    assert.equal(copy.length,7);
    assert.ok(copy.every(s=>typeof s==='string' && s.trim()));
    assert.ok(copy[3].includes('{count}')&&copy[4].includes('{count}'));
    assert.deepEqual(update(copy,true,{},3,8),[copy[0],copy[4].replace('{count}','3')]);
    assert.deepEqual(update(copy,false,{},0,8),[copy[1],copy[5]]);
    assert.deepEqual(update(copy,false,null,0,8),[copy[2],copy[3].replace('{count}','8')]);
    assert.deepEqual(update(copy,false,null,0,0),[copy[1],copy[6]]);
    if(locale!=='en')assert.notEqual(copy[4],copyFor('en')[4]);
  });
}
test('stock markup uses the localized dictionary and preserves the cart contract',()=>{
  assert.match(product,/data-product-stock-label data-no-translate data-stock-in=/);
  assert.match(product,/data-product-stock-count data-no-translate data-stock-total=/);
  assert.match(product,/data-stock-combination=/);
  assert.match(product,/data-stock-empty=/);
  assert.match(product,/<form method="post" action="\/cart\/add"/);
  assert.match(product,/name="_csrf"/);
  assert.match(product,/data-selected-variant-id/);
});
test('public catalog polish loads after existing design CSS with accessible target and focus rules',()=>{
  const header=read('views/partials/header.ejs');
  const css=read('public/css/storefront-11c.css');
  assert.match(header,/if\(!isAdminRoute && \(path==='\/'\|\|path==='\/stories'\|\|path==='\/shop'\|\|String\(path\|\|''\)\.startsWith\('\/category\/'\)\|\|String\(path\|\|''\)\.startsWith\('\/product\/'\)\)\)/);
  assert.ok(header.indexOf('/css/storefront-11c.css')>header.indexOf('/css/shop-category-nav.css'));
  assert.match(css,/--storefront-target: 44px/);
  assert.match(css,/:focus-visible/);
  assert.match(css,/unicode-bidi: plaintext/);
  assert.match(css,/prefers-reduced-motion: reduce/);
});
test('catalog filtering keeps GET action and supports mixed-direction search',()=>{
  const shop=read('views/shop.ejs');
  assert.match(shop,/<form id="shop-filter-form" class="shop-controls" method="get" action="\/shop"/);
  const renderedMarkup = shop.replace(/<%[\s\S]*?%>/g,'');
  assert.match(renderedMarkup,/<input id="shop-search"[^>]+dir="auto">/);
  assert.match(shop,/name="minPrice"/);
  assert.match(shop,/name="maxPrice"/);
});
test('retired license is not reintroduced into storefront or Manager menu',()=>{
  assert.doesNotMatch(read('views/partials/admin-nav.ejs'),/\/admin\/license/);
  for(const path of ['views/home.ejs','views/shop.ejs','views/product.ejs','views/partials/product-card.ejs']){
    assert.doesNotMatch(read(path),/\/admin\/license|\/subscription\/(?:checkout|upgrade)|\/billing\/plans/);
  }
});
