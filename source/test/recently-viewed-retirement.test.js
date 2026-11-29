import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {normalizeAppearance,APPEARANCE_SWITCHES} from '../src/store-appearance.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('retired recently viewed setting cannot be enabled by old stored values',()=>{
  assert.equal(Object.hasOwn(APPEARANCE_SWITCHES,'recentlyViewed'),false);
  for(const value of [true,false,'1','0',null,undefined]){
    const settings=normalizeAppearance({recentlyViewed:value,compare:'1',quickView:'1',motion:'1'});
    assert.equal(Object.hasOwn(settings,'recentlyViewed'),false);
    assert.equal(settings.compare,true);
    assert.equal(settings.quickView,true);
    assert.equal(settings.motion,true);
  }
  assert.doesNotMatch(read('views/admin/appearance.ejs'),/recentlyViewed|Recently viewed/);
});
test('public product and shared footer no longer render browsing history, while other product and cookie features remain',()=>{
  const footer=read('views/partials/footer.ejs'),product=read('views/product.ejs'),home=read('views/home.ejs');
  assert.doesNotMatch(footer,/data-recently-viewed|data-recent-items|EXPLORE AGAIN|Recently viewed/);
  assert.doesNotMatch(product,/data-recent-product|data-recent-url|data-recent-name|appearance\.recentlyViewed/);
  assert.match(product,/data-product-news data-motion=/);
  assert.match(product,/data-product-discovery="related"/);
  assert.match(home,/id="new-arrivals"/);
  assert.match(footer,/data-cookie-banner/);
  assert.match(footer,/data-compare-dialog/);
});
test('browser code removes only the retired history key and cannot collect new browsing history',()=>{
  const js=read('public/js/retail-2027.js');
  assert.doesNotMatch(js,/data-recently-viewed|data-recent-product|data-recent-items|recentWrapper|recentUrl/);
  const marker="try { sessionStorage.removeItem('shopeasy-recent-2027'); } catch { /* browser storage blocked */ }";
  assert.ok(js.includes(marker));
  assert.equal((js.match(/shopeasy-recent-2027/g)||[]).length,1);
  const store=new Map([['shopeasy-recent-2027','history'],['compare','selection'],['cart','items']]);
  runInNewContext(marker,{sessionStorage:{removeItem:key=>store.delete(key)}});
  assert.equal(store.has('shopeasy-recent-2027'),false);
  assert.equal(store.get('compare'),'selection');
  assert.equal(store.get('cart'),'items');
  assert.doesNotThrow(()=>runInNewContext(marker,{sessionStorage:{removeItem(){throw Error('Storage disabled');}}}));
});
