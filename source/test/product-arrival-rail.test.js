import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ejs from 'ejs';
const source=fs.readFileSync(new URL('../views/product.ejs',import.meta.url),'utf8');
const fragment=source.slice(source.indexOf('<% const visibleArrivals='),source.indexOf('<% if(featureRelatedProductsEnabled'));
const render=(count,locale='en',motion=true)=>ejs.render(fragment,{newArrivalPreview:Array.from({length:count},(_,i)=>({slug:'item-'+i,name:i===0?'Long <script> product & name':'Item '+i,image_url:'/assets/preview-lamp.svg',price_cents:1295})),locale,appearance:{motion},customerText:x=>x,safeImageUrl:x=>x,formatPrice:()=> '€12.95',currency:'EUR',app:{locals:{effectivePrice:p=>p.price_cents}}});
test('product arrivals never emit an empty rail or cloned links, and cap at six',()=>{
  assert.equal(render(0).trim(),'');
  for(const count of [1,2,3,6,8]){
    const html=render(count);
    assert.equal((html.match(/class="arrival-studio-card"/g)||[]).length,Math.min(count,6));
    assert.equal(new Set([...html.matchAll(/class="arrival-studio-card"[^>]+href="([^"]+)"/g)].map(m=>m[1])).size,Math.min(count,6));
    assert.doesNotMatch(html,/data-arrival-copy|arrival-loop|tabindex="-1"|<script>/);
    assert.match(html,/Long &lt;script&gt; product &amp; name/);
    assert.equal(html.includes('data-arrival-rail-controls hidden'),count>1);
  }
});
test('product arrival rail preserves seller text direction and respects manager motion setting',()=>{
  for(const locale of ['en','nl','fr','ar','ckb','kmr']){
    const html=render(6,locale,false);
    assert.match(html,new RegExp('class="arrival-studio-card" dir="'+(['ar','ckb','kmr'].includes(locale)?'rtl':'ltr')+'"'));
    assert.doesNotMatch(html,/data-arrival-rail-pause/);
    assert.match(html,/aria-controls="arrival-product-viewport"/);
    assert.match(html,/href="\/shop\?sort=newest"/);
  }
});
