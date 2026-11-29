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
  assert.equal((code.match(/listCategories\(/g)||[]).length,1);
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
 assert.match(parallel,/listCategories\(\{activeOnly:true\}\)/);
 assert.match(home,/spotlightSlides=makeSpotlightSlides\(spotlight\.slots,heroImage,latestProducts\.filter\(hasRealProductImage\)\)/);
 assert.match(s,/listProducts\(\{onlyActive:true,newOnly:true,sort:'newest',limit:5,offset:0\}\)/);
 assert.match(s,/managerProduct,arrivalCandidates\]=await Promise\.all/);
 const productRoute=s.slice(s.indexOf("app.get('/product/:slug'"),s.indexOf("app.get('/wishlist'"));
 const parallelBlock=productRoute.slice(productRoute.indexOf('await Promise.all(['),productRoute.indexOf('const deliveryCountries='));
 assert.match(parallelBlock,/listProducts\(\{onlyActive:true,newOnly:true,inStockOnly:true,sort:'newest',limit:7,offset:0\}\)\.catch\(\(\)=>\[\]\)/);
 assert.match(productRoute,/selectNewDiscoveryProducts\(arrivalCandidates,product\)/);
 assert.match(productRoute,/selectRelatedDiscoveryProducts\(relatedCandidates,\[\],product,newArrivalPreview\)/);
 assert.match(productRoute,/const \[availableCandidates,generalCandidates\]=await Promise\.all/);
 assert.doesNotMatch(productRoute,/reviewData|visibleReviews\(|reviewSummary\(|userCanReview\(/);
 assert.match(s,/private, no-store, max-age=0/);
});
test('constant transaction setup retains local search path and UTC',()=>{
 assert.ok(read('postgres/adapter.mjs').includes("SET LOCAL search_path = pg_catalog, shopeasy, extensions; SET LOCAL TIME ZONE 'UTC'"));
});
