import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import ejs from 'ejs';
import {selectNewDiscoveryProducts,selectRelatedDiscoveryProducts} from '../src/product-discovery.js';
const source=fs.readFileSync(new URL('../views/product.ejs',import.meta.url),'utf8');
const fragment=source.slice(source.indexOf('<% const visibleArrivals='),source.indexOf('<% if(appearance.stickyPurchase'));
const make=(id,stock=1)=>({id,slug:'item-'+id,name:id===1?'Long <script> product & name':'Item '+id,image_url:'/assets/product-placeholder.svg',price_cents:1295,available_stock:stock,active:1,category_name:'Collection'});
const render=(related,arrivals,locale='en',enabled=true)=>ejs.render(fragment,{featureRelatedProductsEnabled:enabled,relatedProducts:related,newArrivalPreview:arrivals,locale,appearance:{motion:true,quickView:true,compare:true},isLoggedIn:false,featureWishlistEnabled:false,wishlistIds:new Set(),customerText:x=>x,pageText:x=>x,safeImageUrl:x=>x,formatPrice:()=> '€12.95',currency:'EUR',app:{locals:{effectivePrice:p=>p.price_cents,discountPercent:()=>0}}},{filename:fileURLToPath(new URL('../views/product.ejs',import.meta.url))});
test('recommendation selection is unique, stock-aware and excludes the viewed product and new arrivals',()=>{
  const current=make(99),newItems=selectNewDiscoveryProducts([make(99),make(1),make(1),make(2,0),make(3)],current);
  assert.deepEqual(newItems.map(p=>p.id),[1,3]);
  const result=selectRelatedDiscoveryProducts([make(99),make(1),make(4,0),make(5),make(5)],[make(6),make(7,0),make(3)],current,newItems);
  assert.deepEqual(result.map(p=>p.id),[5,6,4,7]);
  assert.equal(selectRelatedDiscoveryProducts(Array.from({length:20},(_,i)=>make(i+10)),[],current,[]).length,8);
  assert.equal(selectNewDiscoveryProducts(Array.from({length:20},(_,i)=>make(i+10)),current).length,6);
  assert.deepEqual(selectRelatedDiscoveryProducts([],[],current,[]),[]);
});
test('actual EJS renders related cards and a distinct unique new-arrivals rail in all six locales',()=>{
  for(const locale of ['en','nl','fr','ar','ckb','kmr']){
    const html=render([make(1),make(2,0),make(3)],[make(4),make(5)],locale);
    assert.equal((html.match(/<article class="product-card product-card-signature/g)||[]).length,3);
    assert.equal((html.match(/class="product-news-card"/g)||[]).length,2);
    assert.equal((html.match(/data-news-card/g)||[]).length,2);
    assert.match(html,/data-news-toggle/);
    assert.match(html,new RegExp('class="product-news-card" data-news-card dir="'+(['ar','ckb','kmr'].includes(locale)?'rtl':'ltr')+'"'));
    assert.equal((html.match(/data-product-discovery="related"/g)||[]).length,1);
    assert.equal((html.match(/data-product-news data-motion=/g)||[]).length,1);
    assert.ok(html.indexOf('data-product-news data-motion=')<html.indexOf('data-product-discovery="related"'));
    assert.doesNotMatch(html,/product-news-label/);
    assert.doesNotMatch(html,/data-product-arrival-rail|data-arrival-repeat|arrival-studio-viewport|related-products-grid|<script>/);
    assert.match(html,/Long &lt;script&gt; product &amp; name/);
    assert.match(html,/href="\/shop\?sort=newest"/);
    assert.match(html,/Sold out/);
    assert.match(html,/data-quick-view/);
    assert.match(html,/data-compare-add/);
  }
  assert.equal(render([],[]).trim(),'');
  assert.doesNotMatch(render([make(1)],[make(2)],'en',false),/data-product-discovery="related"/);
  assert.match(render([make(1)],[make(2)],'en',false),/data-product-news data-motion=/);
});
test('related products remain vertical; only new arrivals can scroll horizontally',()=>{
  const css=fs.readFileSync(new URL('../public/css/product-discovery.css',import.meta.url),'utf8');
  assert.match(css,/display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css,/overflow:visible;scroll-snap-type:none/);
  const related=css.slice(0,css.indexOf('/* New arrivals only:'));
  assert.doesNotMatch(related,/overflow-x:auto|scrollbar-width:none/);
  assert.match(css,/\.product-news-viewport\{[^}]*overflow-x:auto/);
  assert.match(css,/\[data-news-ready\] \.product-news-viewport\{scrollbar-width:none/);
  assert.match(css,/:focus-visible/);
  assert.match(css,/html\[dir="rtl"\]/);
  const js=fs.readFileSync(new URL('../public/js/retail-2027.js',import.meta.url),'utf8');
  assert.doesNotMatch(js,/data-product-arrival-rail|data-arrival-repeat/);
  assert.match(js,/HOME ARRIVALS END/);
});

test('stock alert and review sections are removed from the public product view, even when old settings are enabled',()=>{
  assert.doesNotMatch(source,/Email me when available|No published reviews yet|VERIFIED PURCHASES|Customer reviews|stock-alerts\/request|engagement-review-form|reviews-panel|stock-alert-title/);
  const css=fs.readFileSync(new URL('../public/css/product-discovery.css',import.meta.url),'utf8');
  assert.match(css,/min-height:98px/);
  assert.match(css,/inline-size:76px;block-size:76px/);
  assert.match(css,/inline-size:64px;block-size:64px/);
  assert.match(css,/max-inline-size:var\(--editorial-wide,100%\)/);
  assert.doesNotMatch(css,/data-news-count="\d+"\]\{max-inline-size/);
  assert.match(css,/inline-size:max\(100%,calc\(var\(--news-count\) \* var\(--news-min-card\)\)\)/);
  assert.match(source,/data-news-track/);
  assert.match(source,/data-news-group/);
  assert.doesNotMatch(source,/data-news-visual-copy/);
});

test('new arrival links use their visible text as their accessible name, without an overriding name-only label',()=>{
  for(const locale of ['en','nl','fr','ar','ckb','kmr']){
    const html=render([], [make(4),make(5)],locale);
    const links=[...html.matchAll(/<a class="product-news-card"[^>]*>[\s\S]*?<\/a>/g)].map(m=>m[0]);
    assert.equal(links.length,2);
    for(const link of links){
      assert.doesNotMatch(link.split('>')[0],/\b(?:aria-label|aria-labelledby)=/);
      assert.match(link,/<h3[^>]*>Item [45]<\/h3>/);
      assert.match(link,/<strong[^>]*>€12\.95<\/strong>/);
      assert.match(link,/<img[^>]*alt=""/);
    }
  }
});
