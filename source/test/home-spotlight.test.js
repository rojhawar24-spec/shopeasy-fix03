import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SPOTLIGHT_SLOTS,parseSpotlightSlot,normalizeSpotlightInterval,readSpotlightInterval,normalizeSpotlightAlt,makeSpotlightSlides,isSpotlightUpload} from '../src/home-spotlight.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('slot, timing and description validation reject arrays, empty and out-of-range values',()=>{
  assert.equal(SPOTLIGHT_SLOTS.length,8);
  for(const slot of SPOTLIGHT_SLOTS)assert.equal(parseSpotlightSlot(String(slot)),slot);
  for(const input of [undefined,0,1,'0','9','01','1e0','1.0',[],['1']])assert.throws(()=>parseSpotlightSlot(input));
  for(const v of ['0','5','7','8','10','15','20'])assert.equal(normalizeSpotlightInterval(v),v);
  for(const v of [undefined,'','-1','3','8000',8,['8']])assert.throws(()=>normalizeSpotlightInterval(v));
  assert.equal(readSpotlightInterval('garbage'),'7');
  assert.equal(normalizeSpotlightAlt('  Green mug  '),'Green mug');
  for(const v of [null,'','x','x'.repeat(181),'test\nimage',[]])assert.throws(()=>normalizeSpotlightAlt(v));
});
test('custom photos take precedence, catalogue is deduplicated and bounded, empty is safe',()=>{
  const image='/uploads/'+'a'.repeat(32)+'.webp';
  assert.equal(isSpotlightUpload(image),true);
  assert.equal(isSpotlightUpload('javascript:alert(1)'),false);
  assert.equal(isSpotlightUpload('/uploads/../wrong.jpg'),false);
  const items=Array.from({length:12},(_,i)=>({id:i+1,image_url:image,name:'Product '+i}));
  assert.equal(makeSpotlightSlides([],null,[]).length,0);
  assert.equal(makeSpotlightSlides([],null,[items[0],items[0],...items]).length,8);
  assert.deepEqual(makeSpotlightSlides([{image,alt:'A photo'}],null,[]),[],'unlinked legacy images stay private until linked');
  const product={...items[0],active:1,slug:'real-product'};
  assert.deepEqual(makeSpotlightSlides([{image,alt:'A photo',productId:'1',product}],null,items),[{image,alt:'A photo',product}]);
  assert.equal(makeSpotlightSlides([{image:'',productId:'1',product}],null,items)[0].image,product.image_url);
  assert.deepEqual(makeSpotlightSlides([{image,productId:'1',product:{...product,active:0}}],null,[]),[]);
  assert.deepEqual(makeSpotlightSlides([{image,productId:'2',product}],null,[]),[]);
  assert.equal(makeSpotlightSlides([{image,productId:'1',product},{image,productId:'1',product}],null,[]).length,1);
  assert.equal(makeSpotlightSlides([],image,items)[0].product,null);
});
test('manager upload is role-gated and protected after multipart parsing; previous images retained until commit',()=>{
  const server=read('src/server.js');
  assert.match(server,/app\.post\('\/admin\/branding\/spotlight',requireManager,upload\.single\('spotlightImage'\),verifyCsrf/);
  assert.match(server,/req\.path==='\/admin\/branding\/spotlight'/);
  assert.match(server,/WHERE settings\.value=\?/);
  assert.match(server,/hero_spotlight_image_8/);
  assert.match(server,/if\(oldImage&&oldImage!==nextImage\)await deleteUploadedAsset/);
});
test('server-rendered first slide, native controls, focus/visibility/reduced-motion safeguards and no optional tracking',()=>{
  const view=read('views/partials/home-spotlight.ejs'),js=read('public/js/home-spotlight.js'),css=read('public/css/home-spotlight.css');
  assert.match(view,/fetchpriority="high"/);
  assert.match(view,/data-spotlight-prev/);assert.match(view,/data-spotlight-next/);
  assert.match(view,/data-spotlight-toggle/);assert.match(view,/aria-current="true"/);
  assert.match(view,/aria-live="polite"/);assert.match(js,/prefers-reduced-motion/);
  assert.match(js,/visibilitychange/);assert.match(js,/focusin/);assert.match(js,/mouseenter/);
  assert.doesNotMatch(js,/localStorage|sessionStorage|document\.cookie|innerHTML|eval\(/);
  assert.match(css,/\.spotlight-slide\[hidden\]/);assert.match(css,/prefers-reduced-motion:no-preference/);
  // An automatic inline size lets the height cap shrink the photo to half the card on tablets.
  assert.match(css,/\.spotlight-photo\s*\{[^}]*inline-size:\s*100%/);
  assert.match(css,/\.spotlight-photo img\s*\{[^}]*object-fit:\s*contain/);
  const footer=read('views/partials/footer.ejs');
  assert.match(footer,/data-cookie-banner/);assert.doesNotMatch(footer,/data-language-suggestion/);
});
