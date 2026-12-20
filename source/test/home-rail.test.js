import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ejs from 'ejs';
import { pageText } from '../src/home-login-copy.js';

const read = file => readFileSync(new URL('../views/'+file+'.ejs', import.meta.url), 'utf8');
const home = read('home');
const block = home.slice(home.indexOf('<% if (newProducts && newProducts.length)'), home.indexOf('<% if (categories', home.indexOf('id="new-arrivals"')));
const item = {name:'Beige & brown', slug:'canvas', image_url:'/uploads/front.webp', price_cents:1295};
function render(locale, products, motion = true) {
  return ejs.render(block, {
    locale, appearance:{motion}, newProducts:products, currency:'EUR', pageText:key => pageText(locale,key),
    safeImageUrl:(url,fallback) => url.startsWith('/uploads/') ? url : fallback,
    effectivePrice:p => p.price_cents, formatPrice:value => String(value / 100), assetRevision:'-build'
  });
}

test('the rail is scoped to the arrival block and works with a single main image', () => {
  assert.doesNotMatch(render('nl',[]),/rail-template|home-arrivals.js/);
  const html = render('nl',[item]);
  assert.match(html,/data-second="" data-third=""/);
  assert.match(html,/href="\/product\/canvas"/);
  assert.match(html,/Beige &amp; brown/);
  assert.match(html,/home-arrivals.js\?v=1-build/);
  assert.doesNotMatch(html,/data-rail-play|data-rail-forward|data-rail-back/);
  assert.ok(!read('partials/footer').includes('home-arrivals.js'));
});

test('the rail uses safe gallery URLs and escapes product text even inside attributes', () => {
  const product = {...item,category_name:'Kleding',gallery_image_2:'/uploads/back.webp',gallery_image_3:'javascript:alert(1)',description:'"><img src=x onerror=alert(1)>'};
  const html = render('en',[product,item],false);
  assert.match(html,/arrival-clothing/);
  assert.match(html,/data-second="\/uploads\/back.webp" data-third=""/);
  assert.match(html,/data-summary="&#34;&gt;&lt;img/);
  assert.doesNotMatch(html,/javascript:|<img src=x|data-rail-play/);
  assert.match(html,/data-rail-forward/);
});

test('all six storefront languages include named controls and localised photo advice for every manager upload', () => {
  const help = read('partials/photo-help');
  const controls = new Set();
  for (const locale of ['nl','en','fr','ar','ckb','kmr']) {
    const html = render(locale,[item,{...item,slug:'second',gallery_image_3:'/uploads/side.webp'}]);
    assert.match(html,/data-third="\/uploads\/side.webp"/);
    assert.equal((html.match(/data-third=/g)||[]).length,2);
    assert.match(html,/data-rail-play/);
    const label = html.match(/data-rail-forward aria-label="([^"]+)"/)[1];
    controls.add(label);
    assert.ok(html.includes('class="rail-window" dir="'+(['ckb','kmr','ar'].includes(locale)?'rtl':'ltr')+'"'));
    for (const photoKind of ['product','logo','category','story','hero','spotlight']) {
      const advice = ejs.render(help,{locale,photoKind,pageText:key=>pageText(locale,key)});
      assert.match(advice,/px[\s\S]*JPG \/ PNG \/ WebP/);
      assert.ok(advice.includes('data-photo-help="'+photoKind+'"'));
      assert.doesNotMatch(advice,/undefined/);
      if (photoKind==='product') assert.ok(advice.includes(pageText(locale,'New in the shop')));
    }
  }
  assert.equal(controls.size,6);
});

test('photo styles are independent of category and cover, and never injected as markup', () => {
  const cases=[
    [item,'cutout'],
    [{...item,image_url:'/uploads/front.jpg'},'card'],
    [{...item,arrival_photo_style:'card',category_name:'Kleding'},'card'],
    [{...item,arrival_photo_style:'cutout',category_name:'Accessories'},'cutout'],
    [{...item,arrival_photo_style:'"><script>bad()</script>'},'cutout']
  ];
  for (const [product,choice] of cases){
    const html=render('nl',[product]);
    assert.ok(html.includes('data-presentation="'+choice+'"'));
    assert.ok(html.includes('src="'+product.image_url+'"'));
    assert.ok(!html.includes('bad()'));
  }
});

test('photo picker has two labelled alternatives and one saved selection in every locale', () => {
  const form=read('admin/product-form');
  const picker=form.slice(form.indexOf('<%\n const presentationLabels'),form.indexOf('<% const photoCopy='));
  for(const locale of ['nl','en','fr','ar','ckb','kmr']){
    for(const style of ['card','cutout']){
      const html=ejs.render(picker,{locale,product:item,arrivalPhotoStyle:style,safeImageUrl:url=>url});
      assert.equal((html.match(/name="arrivalPhotoStyle"/g)||[]).length,2);
      assert.equal((html.match(/ checked/g)||[]).length,1);
      assert.ok(html.includes('value="'+style+'" checked'));
      assert.equal((html.match(/data-style-photo src="\/uploads\/front.webp"/g)||[]).length,2);
      assert.match(html,/PNG.+WebP/);
    }
  }
});
