import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('catalogue pagination reads one extra row in the same query',()=>{
 const s=read('src/server.js');
 for(const route of ["app.get('/category/:slug'","app.get('/shop',"]){
  const start=s.indexOf(route);const end=s.indexOf("app.get(",start+8);
  const code=s.slice(start,end);
  assert.match(code,/limit:pageSize\+1,offset/);
  assert.match(code,/pageRows\.slice\(0,pageSize\)/);
  assert.match(code,/hasNext=pageRows\.length>pageSize/);
  assert.equal((code.match(/listProducts\(/g)||[]).length,1);
  assert.equal((code.match(/listStorefrontCategories\(/g)||[]).length,1);
  assert.match(code,/Promise\.all\(\[countProducts\(productQuery\),listStorefrontCategories\(/);
  assert.match(code,/onlyCategoriesWithActiveAncestors\(categoryRows\)/);
  assert.match(code,/inStockOnly:filters\.inStockOnly,now:new Date\(\)/);
  assert.doesNotMatch(code,/listCategories\(/);
 }
});
test('homepage and product data fetches overlap without caching private data',()=>{
 const s=read('src/server.js');
 const home=s.slice(s.indexOf("app.get('/',"),s.indexOf("app.get('/category/:slug'"));
 const parallel=home.slice(home.indexOf('await Promise.all(['),home.indexOf('const newIds='));
 assert.match(home,/featuredProducts,latestProducts,newProducts,categories,heroSettings,spotlight\]=await Promise\.all/);
 assert.match(parallel,/loadSpotlightSettings\(\)/);
 assert.match(parallel,/sort:'featured'/);
 assert.match(parallel,/sort:'newest'/);
 assert.match(parallel,/listHomepageCategories\(\)/);
 const db=read('src/db.js');
 const categoryRead=db.slice(db.indexOf('export async function listHomepageCategories('),db.indexOf('export async function getCategoryBySlug('));
 assert.match(categoryRead,/c\.active=1 AND c\.parent_id IS NULL/);
 assert.doesNotMatch(categoryRead,/COUNT\(|JOIN products|product_count|child_count/);
 assert.match(home,/spotlightSlides=makeSpotlightSlides\(spotlight\.slots,heroImage,latestProducts\.filter\(hasRealProductImage\)\)/);
 assert.match(s,/listProducts\(\{onlyActive:true,newOnly:true,sort:'newest',limit:5,offset:0\}\)/);
 assert.match(s,/managerProduct,arrivalCandidates,approvedRating\]=await Promise\.all/);
 const productRoute=s.slice(s.indexOf("app.get('/product/:slug'"),s.indexOf("app.get('/wishlist'"));
 const parallelBlock=productRoute.slice(productRoute.indexOf('await Promise.all(['),productRoute.indexOf('const deliveryCountries='));
 assert.match(parallelBlock,/listProducts\(\{onlyActive:true,newOnly:true,inStockOnly:true,sort:'newest',limit:7,offset:0\}\)\.catch\(\(\)=>\[\]\)/);
 assert.match(productRoute,/selectNewDiscoveryProducts\(arrivalCandidates,product\)/);
 assert.match(productRoute,/selectRelatedDiscoveryProducts\(relatedCandidates,\[\],product,newArrivalPreview\)/);
 assert.match(productRoute,/const \[availableCandidates,generalCandidates\]=await Promise\.all/);
 assert.match(parallelBlock,/res\.locals\.appearance\?\.reviews\?reviewSummary\(product\.id\)/);
 assert.equal((productRoute.match(/reviewSummary\(/g)||[]).length,1);
 assert.doesNotMatch(productRoute,/reviewData|visibleReviews\(|userCanReview\(/);
 assert.match(s,/private, no-store, max-age=0/);
});
test('constant transaction setup retains local search path and UTC',()=>{
 assert.ok(read('postgres/adapter.mjs').includes("SET LOCAL search_path = pg_catalog, shopeasy, extensions; SET LOCAL TIME ZONE 'UTC'"));
});


test('only the homepage collection uses the existing wrapping catalogue grid instead of a horizontal rail',()=>{
 const home=read('views/home.ejs');
 const start=home.indexOf('<section id="featured" class="container section">');
 const end=home.indexOf('</section>',start);
 assert.ok(start>=0&&end>start,'collection section exists');
 const collection=home.slice(start,end);
 assert.match(collection,/class="product-grid product-grid-signature"/);
 assert.doesNotMatch(collection,/home-product-rail/);
 assert.match(collection,/products\.forEach\(p=>\{/);
 assert.match(collection,/include\('partials\/product-card',\{p:p\}\)/);
 assert.match(collection,/href="\/shop"/);
 const foundation=read('public/css/design-foundation.min.css');
 const polish=read('public/css/design-polish.min.css');
 assert.match(foundation,/\.product-grid,\.shop-grid\{display:grid/);
 assert.match(polish,/#featured \.product-grid-signature\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(polish,/:is\(#featured,\.shop-editorial\) \.product-grid-signature\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(polish,/:is\(#featured,\.shop-editorial\) \.product-grid-signature\{grid-template-columns:minmax\(0,1fr\)\}/);
 assert.match(home,/data-home-category-rail/);
 assert.match(home,/id="new-arrivals"/);
 assert.match(read('public/js/category-scroll.js'),/querySelectorAll\('\.shop-category-rail>\.chips,\.home-product-rail'\)/);
});

test('catalogue category reads only count direct children and keep the ancestor graph',()=>{
 const db=read('src/db.js');
 const readCategories=db.slice(db.indexOf('export async function listStorefrontCategories('),db.indexOf('export async function listHomepageCategories('));
 assert.match(readCategories,/c\.active=1 AND c\.parent_id=\?/);
 assert.match(readCategories,/pr\.category_id=c\.id AND pr\.active=1/);
 assert.doesNotMatch(readCategories,/child_count|parent_name/);
 assert.match(readCategories,/FROM categories c ORDER BY/);
});
test('product detail and autocomplete reuse the request currency without extra settings reads',()=>{
 const s=read('src/server.js');
 const catalogue=s.indexOf("app.get('/category/:slug'");
 for(const [begin,end] of [["app.get('/api/search'","app.get('/api/compare'"],["app.get('/product/:slug'","app.get('/wishlist'"]]){
   const start=s.indexOf(begin,catalogue);
   const route=s.slice(start,s.indexOf(end,start+1));
   assert.match(route,/const currency=res\.locals\.currency\|\|DEFAULT_STORE_CURRENCY/);
   assert.doesNotMatch(route,/getSetting\('currency'/);
 }
});
