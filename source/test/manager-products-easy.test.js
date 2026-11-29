import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('product list keeps every mutation and adds a direct edit and public preview',()=>{
 const view=read('views/admin/products.ejs');
 for(const route of ['/admin/products/restock','/admin/products/archive','/admin/products/restore','/admin/products/delete'])assert.ok(view.includes('action="'+route+'"'));
 assert.match(view,/manager-product-status-tabs/);
 assert.match(view,/manager-product-more/);
 assert.match(view,/encodeURIComponent\(p.slug\)/);
 assert.match(view,/productHasHistory/);
});
test('editor groups promotions separately without renaming or losing submitted fields',()=>{
 const view=read('views/admin/product-form.ejs');
 for(const name of ['name','sku','categoryId','shortDescription','description','tags','price','costPrice','stock','reorderLevel','hasVariants','image','galleryImages','imageUrl','galleryImageUrls','salePrice','automaticDiscountPercent','saleStart','saleEnd','newArrivalMode','newArrivalDays','active','featured'])assert.ok(view.includes('name="'+name+'"'),name);
 assert.match(view,/id="product-promotions"[\s\S]*name="salePrice"/);
 assert.match(view,/data-product-error-summary/);
});
test('custom duration is required only when custom is selected',()=>{
 const mode={value:'automatic',addEventListener(_,fn){this.update=fn;}},days={},custom={querySelector:()=>days};
 const form={querySelector:s=>s.includes('newArrivalMode')?mode:s==='[data-custom-arrival-days]'?custom:null,addEventListener(){}};
 vm.runInNewContext(read('public/js/manager-products-easy.js'),{document:{querySelector:()=>form}});
 assert.equal(custom.hidden,true);assert.equal(days.disabled,true);
 mode.value='custom';mode.update();assert.equal(custom.hidden,false);assert.equal(days.required,true);assert.equal(days.disabled,false);
 mode.value='forever';mode.update();assert.equal(custom.hidden,true);assert.equal(days.required,false);
});