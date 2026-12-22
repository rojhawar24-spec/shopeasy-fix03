import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ejs from 'ejs';
import { pageText } from '../src/home-login-copy.js';
import { appearanceCss } from '../src/store-appearance.js';
const template=fs.readFileSync(new URL('../views/partials/product-card.ejs',import.meta.url),'utf8');
const db=fs.readFileSync(new URL('../src/db.js',import.meta.url),'utf8');
function render({locale='en',isNew=0,discount=0,featured=0,stock=4}={}){
 const p={id:1,name:'Test product',slug:'test-product',image_url:'/assets/product-placeholder.svg',price_cents:5000,available_stock:stock,variant_count:0,featured,is_new_arrival:isNew};
 return ejs.render(template,{p,locale,app:{locals:{discountPercent:()=>discount,effectivePrice:p=>Math.round(p.price_cents*(100-discount)/100)}},safeImageUrl:x=>x,formatPrice:c=>'€'+(c/100).toFixed(2),currency:'EUR',appearance:{quickView:false,compare:false},isLoggedIn:false,featureWishlistEnabled:false,pageText:(text,params)=>pageText(locale,text,params)});
}
test('real discount and arrival flags render independently and together; regular products have no ribbons',()=>{
 assert.doesNotMatch(render(),/se-ribbon-(?:new|sale)/);
 const sale=render({discount:20});assert.match(sale,/se-ribbon-sale"[^>]*>-20%/);assert.doesNotMatch(sale,/se-ribbon-new/);assert.match(sale,/<del>€50\.00<\/del>/);assert.match(sale,/<strong>€40\.00<\/strong>/);
 const fresh=render({isNew:1});assert.match(fresh,/se-ribbon-new/);assert.doesNotMatch(fresh,/se-ribbon-sale/);
 const both=render({isNew:1,discount:20,featured:1,stock:0});assert.match(both,/se-ribbon-sale/);assert.match(both,/se-ribbon-new/);assert.match(both,/product-badge out/);assert.doesNotMatch(both,/product-badge featured/);
 assert.doesNotMatch(render({isNew:0}),/se-ribbon-new/);
});
test('all storefront locales have an arrival label and correct direction',()=>{
 for(const [locale,label,dir] of [['en','NEW','ltr'],['nl','NIEUW','ltr'],['fr','NOUVEAU','ltr'],['ckb','نوێ','rtl'],['ar','جديد','rtl'],['kmr','نوی','rtl']]){
  const h=render({locale,isNew:1,discount:15});
  assert.ok(h.includes('>'+label+'</span>'),locale);
  assert.ok(h.includes('class="se-ribbon-stack" dir="'+dir+'"'),locale);
  assert.match(h,/se-ribbon-sale" dir="ltr"/);
 }
});
test('the SQL uses a shared status for the arrival filter and the listing and detail ribbon',()=>{
 assert.match(db,/if\(newOnly\) conditions\.push\(`p\.active=1 AND \(\$\{productArrivalStatusSql\}\)=1`\)/);
 assert.equal((db.match(/\$\{productArrivalStatusSql\} AS is_new_arrival/g)||[]).length,3);
});
test('ribbon CSS is edge-aligned, non-interactive, contrast-safe and RTL-aware',()=>{
 const css=appearanceCss({});
 assert.match(css,/\.se-ribbon-stack\{[^}]*inset-inline-start:0;[^}]*pointer-events:none/);
 assert.match(css,/\.se-ribbon-stack\[dir=rtl\]/);
 assert.match(css,/\.se-ribbon-sale\{background:#a5233d/);
 assert.match(css,/\.se-ribbon-new\{background:#205b47/);
 assert.match(css,/forced-colors:active/);
});
