import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const products=read('views/admin/products.ejs');
const form=read('views/admin/product-form.ejs');
const categories=read('views/admin/categories.ejs');
const server=read('src/server.js');
const start=products.indexOf('<% const productTableCopy=');
const end=products.indexOf('%>',start)+2;
assert.ok(start>=0&&end>start);
const block=products.slice(start,end);
const copy=locale=>JSON.parse(ejs.render(block+'<%- JSON.stringify(productTableCopy) %>',{locale}));
for(const locale of ['en','nl','fr','ckb','kmr','ar']){
  test('localized accessible product table guidance: '+locale,()=>{
    const result=copy(locale);
    assert.equal(result.length,2);
    assert.ok(result.every(v=>typeof v==='string'&&v.trim()));
    if(locale!=='en')assert.notEqual(result[0],copy('en')[0]);
    assert.match(products,/aria-describedby="product-table-scroll-hint"/);
    assert.match(products,/id="product-table-scroll-hint"/);
  });
}
test('product and category inputs preserve mixed direction and field names',()=>{
  for(const name of ['name','shortDescription','description','tags'])assert.ok(form.includes('name="'+name+'" dir="auto"'));
  for(const name of ['sku','imageUrl','galleryImageUrls'])assert.ok(form.includes('name="'+name+'" dir="ltr" spellcheck="false"'));
  assert.match(products,/name="search"\s+dir="auto"/);
  assert.match(categories,/data-category-search dir="auto"/);
  assert.match(categories,/name="name" dir="auto"/);
  assert.match(categories,/name="description" dir="auto"/);
  assert.match(categories,/name="imageUrl" dir="ltr" spellcheck="false"/);
});
test('existing manager-only catalogue mutation and stock contracts remain intact',()=>{
  for(const route of ['/admin/products/save','/admin/products/restock','/admin/products/archive','/admin/products/restore','/admin/products/delete','/admin/categories/save','/admin/categories/delete']){
    assert.ok(server.includes("app.post('"+route+"',requireManager"),route);
  }
  assert.match(form,/name="inventoryFingerprint"/);
  assert.match(form,/name="_csrf"/);
  assert.match(categories,/name="_csrf"/);
  assert.match(server,/MAX_ADDITIONAL_GALLERY_UPLOADS/);
  assert.match(categories,/if\(!Number\(c.child_count\)\)/);
  assert.match(products,/productHasHistory/);
  assert.match(products,/productHasReservations/);
});
test('catalogue styles use accessible sizing, focus and reduced motion',()=>{
  for(const file of ['manager-products-easy.css','manager-categories-easy.css']){
    const css=read('public/css/'+file);
    assert.match(css,/min-block-size:44px/);
    assert.match(css,/:focus-visible/);
    assert.match(css,/prefers-reduced-motion:reduce/);
    assert.match(css,/overflow-wrap:anywhere/);
  }
  assert.doesNotMatch(read('views/partials/admin-nav.ejs'),/\/admin\/license/);
});
test('previously missing styles are included in shipped asset compression and CSS build fixtures',()=>{
  const compression=read('src/static-asset-compression.js');
  const fixture=read('test/design-css-generation.test.js');
  for(const name of ['storefront-11c.css','customer-11d.css']){
    assert.ok(compression.includes('"/css/'+name+'"'));
    assert.ok(fixture.includes('"'+name+'"'));
  }
});
