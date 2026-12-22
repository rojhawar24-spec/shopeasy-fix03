import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';

const source=readFileSync(new URL('../views/product.ejs',import.meta.url),'utf8');
const detail=source.slice(source.indexOf('<div class="product-copy '),source.indexOf('<% const visibleArrivals='));
function render(stock,related=[],enabled=true,locale='nl'){
  const product={id:4,name:'Terra',category_name:'Garden & Outdoor',category_slug:'garden',
    short_description:'Planter',description:'<script>sample</script>',price_cents:1295,available_stock:stock};
  return ejs.render(detail,{
    product, isManager:false,isLoggedIn:true,featureWishlistEnabled:true,wishlistIds:new Set([4]),
    featureRelatedProductsEnabled:enabled,relatedProducts:related,locale,currency:'EUR',
    productStockCopy:['in','out','choose','{count}','combo','unavailable','empty'],
    app:{locals:{effectivePrice:p=>p.price_cents}},customerText:x=>x,pageText:x=>x,
    formatPrice:()=> '€12.95',shippingDisplay:{hasDestinationRules:true,rulesValid:true},
    variants:[],variantClientData:'[]',csrf:'test'
  });
}

test('sold-out pages keep real wishlist and product details without offering a purchase',()=>{
  for(const locale of ['nl','en','ckb','kmr','ar','fr']){
    const html=render(0,[{id:7}],true,locale);
    assert.match(html,/href="#related-products-title"/);
    assert.doesNotMatch(html,/action="\/cart\/add"|data-product-quantity|data-variant-submit/);
    assert.match(html,/data-wishlist-toggle/);
    assert.match(html,/data-detail-copy hidden/);
    assert.match(html,/href="\/shipping-returns"/);
    assert.match(html,/&lt;script&gt;sample/);
  }
});
test('unavailable recommendations never produce a broken anchor',()=>{
  for(const html of [render(0),render(0,[{id:7}],false)]){
    assert.match(html,/class="btn detail-alternatives" href="\/shop"/);
    assert.doesNotMatch(html,/href="#related-products-title"/);
  }
});
test('in-stock pages preserve the cart endpoint, quantity limits, and disclosure controls',()=>{
  for(const stock of [1,9,140]){
    const html=render(stock);
    assert.match(html,/method="post" action="\/cart\/add"/);
    assert.match(html,new RegExp('min="1" max="'+Math.min(stock,99)+'"'));
    assert.equal((html.match(/<summary>/g)||[]).length,3);
    assert.match(html,/<details class="detail-note" open>/);
    assert.doesNotMatch(html,/detail-alternatives/);
  }
});
