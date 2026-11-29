import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('AI is retired from every header and shop search presentation',()=>{
 const header=read('views/partials/header.ejs'),shop=read('views/shop.ejs'),manager=read('views/admin/settings.ejs');
 for(const template of [header,shop,manager,read('views/admin/appearance.ejs')]){
   assert.doesNotMatch(template,/aiModeRequested|aiEnabled|aiSearchUsed|aiProviderReady|shop-ai-mode|search-ai-disclosure|AI shopping assistant|AI mode|AI_BASE_URL/);
 }
 assert.match(header,/action="\/shop"/);
 assert.match(header,/data-search-results/);
 assert.match(shop,/name="search"/);
 assert.match(shop,/categoryFilterHref/);
 assert.match(manager,/featureAutocompleteEnabled/);
 assert.match(manager,/featureRelatedProductsEnabled/);
});
test('retired server feature cannot be activated by old configuration or manager form input',()=>{
 const server=read('src/server.js');
 assert.doesNotMatch(server,/aiService|aiModeSetting|aiModeRequested|aiEnabled|aiSearchUsed|aiToggle|ai_enabled|AI_API_KEY|expandCatalogSearch|optionalAiShopSearchLimiter|searchAlternatives|aiProductSearchLimiter/);
 assert.match(server,/app\.get\('\/ai-assistant',\(req,res\)=>\{res\.set\('Cache-Control','no-store'\);return res\.redirect\(303,'\/shop'\);\}\);/);
 assert.match(server,/app\.post\('\/api\/ai\/search-assistant',\(req,res\)=>\{res\.set\('Cache-Control','private, no-store'\);return res\.status\(410\)\.json/);
 assert.equal(existsSync(new URL('../src/services/ai.js',import.meta.url)),false);
 assert.equal(existsSync(new URL('../views/ai-assistant.ejs',import.meta.url)),false);
 assert.doesNotMatch(read('.env.example'),/^AI_[A-Z_]+=.*$/m);
 assert.doesNotMatch(read('src/db.js'),/ai_enabled/);
});
test('ordinary catalogue search and autocomplete retain the database-backed query path and filters',()=>{
 const server=read('src/server.js'),start=server.indexOf("app.get('/shop',async(req,res)=>{"),end=server.indexOf("app.get('/api/search',",start);
 assert.ok(start>=0&&end>start);
 const route=server.slice(start,end);
 assert.match(route,/cleanText\(req\.query\.search,80\)/);
 assert.match(route,/const productQuery=\{search,category,sort,onlyActive:true,minPriceCents:filters\.minPriceCents,maxPriceCents:filters\.maxPriceCents,inStockOnly:filters\.inStockOnly\}/);
 assert.match(route,/countProducts\(productQuery\)/);
 assert.match(route,/listProducts\(\{\.\.\.productQuery,limit:pageSize\+1,offset\}\)/);
 assert.match(route,/boundedPage/);
 assert.match(server,/app\.get\('\/api\/search',searchLimiter/);
 assert.match(server,/selectRelatedDiscoveryProducts\(/);
 assert.doesNotMatch(route,/\bfetch\s*\(/);
});
