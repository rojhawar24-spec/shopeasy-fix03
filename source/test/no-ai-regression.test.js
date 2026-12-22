import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('AI is retired from every header and shop search presentation',()=>{
 const header=read('views/partials/header.ejs'),shop=read('views/shop.ejs'),manager=read('views/admin/settings.ejs');
 for(const template of [header,shop,manager,read('views/admin/appearance.ejs'),read('views/home.ejs')]){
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
 assert.match(route,/const productQuery=\{search,category,sort,onlyActive:true,minPriceCents:filters\.minPriceCents,maxPriceCents:filters\.maxPriceCents,inStockOnly:filters\.inStockOnly,now:new Date\(\)\}/);
 assert.match(route,/countProducts\(productQuery\)/);
 assert.match(route,/listProducts\(\{\.\.\.productQuery,limit:pageSize\+1,offset\}\)/);
 assert.match(route,/boundedPage/);
 assert.match(server,/app\.get\('\/api\/search',searchLimiter/);
 assert.match(server,/selectRelatedDiscoveryProducts\(/);
 assert.doesNotMatch(route,/\bfetch\s*\(/);
});

test('all storefront and Manager EJS templates compile and contain no retired AI references',()=>{
 const removed=/\b(?:aiEnabled|aiModeRequested|aiSearchUsed|aiProviderReady|ai_enabled|aiService|aiToggle|aiModeSetting|dbAiEnabled)\b|data-ai-ask|ai-input|ai-answer|\/api\/ai\/|\/ai-assistant|shop-ai-mode|AI shopping assistant|OPTIONAL AI/;
 const views=new URL('../views/',import.meta.url);
 let checked=0;
 function walk(folder){
   for(const entry of readdirSync(folder,{withFileTypes:true})){
     const child=new URL(entry.name+(entry.isDirectory()?'/':''),folder);
     if(entry.isDirectory())walk(child);
     else if(entry.isFile()&&entry.name.endsWith('.ejs')){
       const source=readFileSync(child,'utf8');
       assert.doesNotMatch(source,removed,child.pathname);
       assert.doesNotThrow(()=>ejs.compile(source,{filename:child.pathname}),child.pathname);
       checked++;
     }
   }
 }
 walk(views);
 assert.ok(checked>=60,'all templates must be scanned');
});
test('retired homepage form and browser handler are absent while original homepage sections remain',()=>{
 const home=read('views/home.ejs'),app=read('public/js/app.js');
 assert.doesNotMatch(home,/aiEnabled|ai-card|data-ai-ask|ai-input|ai-answer/);
 assert.doesNotMatch(app,/data-ai-ask|ai-input|ai-answer|\/api\/ai\/search-assistant/);
 assert.doesNotThrow(()=>new Function(app));
 assert.match(home,/id="featured"/);
 assert.match(home,/id="new-arrivals"/);
 assert.match(home,/data-home-category-rail/);
 assert.match(app,/data-price-input/);
 assert.match(read('views/partials/footer.ejs'),/\/js\/app\.js\?v=2027-r29\.fix03/);
});

test('current operator documentation reflects retired assistant and contains no broken links to its removed implementation',()=>{
 for(const file of ['ARCHITECTURE.md','MANAGER-GUIDE.md','README.md','FEATURES-AND-LIMITATIONS.md','API-REFERENCE.md']){
   assert.doesNotMatch(read(file),/\]\((?:AI-INTEGRATION\.md|src\/services\/ai\.js)(?:#[^)]*)?\)|configured AI HTTP endpoint|Settings → Optional AI|Renders the assistant when requested/,file);
 }
 assert.match(read('API-REFERENCE.md'),/Retired page; redirects with HTTP 303 to/);
 assert.match(read('API-REFERENCE.md'),/Retired endpoint; returns HTTP 410/);
 assert.match(read('MANAGER-GUIDE.md'),/The shopping assistant has been removed/);
});
