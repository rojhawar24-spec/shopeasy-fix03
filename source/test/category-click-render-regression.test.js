import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const shopView = fs.readFileSync(new URL('../views/shop.ejs', import.meta.url), 'utf8');
const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');

// Tiny EJS-tag evaluation harness for a dependency-free template smoke check.
// It deliberately does NOT replace a test with the real EJS package/server.
// Stubbed includes and empty products isolate the category view's own locals.
function evaluateShopView(view, data) {
  const pieces = view.split(/(<%[-=#]?[\s\S]*?%>)/g);
  let js = 'const output=[]; with (data) {\n';
  for (const piece of pieces) {
    if (!piece.startsWith('<%')) { js += `output.push(${JSON.stringify(piece)});\n`; continue; }
    const body = piece.slice(2, -2);
    if (body.startsWith('#')) continue;
    if (body.startsWith('=') || body.startsWith('-')) {
      js += `output.push(String((${body.slice(1).trim()}) ?? ''));\n`;
    } else {
      js += `${body}\n`;
    }
  }
  js += '} return output.join("");';
  return Function('data', js)(data);
}

const common = {
  include: () => '',
  // Translation is tested separately; this harness isolates category/AI control flow.
  customerText: value => String(value),
  escapeHtml: value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),
  safeImageUrl: value => value,
  locale: 'nl',
  appearance: {filterChips: true},
  products: [],
  categories: [
    {id:1,slug:'kleding',name:'Kleding',parent_id:null},
    {id:2,slug:'jassen',name:'Jassen',parent_id:1,product_count:0}
  ],
  search: '', category: '', sort: 'featured', page: 1, hasPrev:false, hasNext:false,
  minPrice:'',maxPrice:'',inStockOnly:false,priceRangeInvalid:false,
  resultCount:0, securityNotice:null,added:false,cartError:null
};

test('category and shop routes render the shared view without retired AI locals',()=>{
  const block=server.slice(server.indexOf("app.get('/category/:slug'"),server.indexOf("app.get('/api/search'",server.indexOf("app.get('/shop'")));
  assert.ok(block.includes("render(res,'shop'"));
  assert.doesNotMatch(block,/\b(?:aiSearchUsed|aiEnabled|expandCatalogSearch)\b/);
  assert.doesNotMatch(shopView,/\b(?:aiSearchUsed|aiEnabled)\b/);
});

test('category link renders category heading, child category and empty result without AI variable crash', () => {
  const page = evaluateShopView(shopView, {
    ...common,
    category:'kleding',
    categoryInfo:{id:1,slug:'kleding',name:'Kleding',description:'Kleding & meer',image_url:''},
    categoryPath:[{id:1,slug:'kleding',name:'Kleding'}],
    childCategories:[{id:2,slug:'jassen',name:'Jassen',image_url:'',product_count:0}],
    // aiSearchUsed intentionally omitted to simulate legacy /category locals
  });
  assert.match(page, /<h1(?: data-no-translate)?>Kleding<\/h1>/);
  assert.match(page, /href="\/category\/jassen"/);
  assert.match(page, /No products found/);
  assert.doesNotMatch(page, /AI expanded your search/);
});

test('category pages expose every subcategory without a huge parent banner', () => {
  const children=Array.from({length:15},(_,i)=>({id:i+2,slug:'child-'+i,name:'Child '+i,image_url:'/uploads/child.webp',product_count:i}));
  const page=evaluateShopView(shopView,{...common,category:'kleding',categoryInfo:{id:1,slug:'kleding',name:'Kleding',image_url:'/uploads/parent.webp'},categoryPath:[],childCategories:children});
  for(const child of children)assert.ok(page.includes('/category/'+child.slug+'\"'));
  assert.match(page,/home-category-rail/);
  assert.doesNotMatch(page,/category-context-image|\/uploads\/parent\.webp/);
});

test('legacy AI flags cannot display an assistant disclosure in the shop',()=>{
  for(const enabled of [false,true]){
    const page=evaluateShopView(shopView,{...common,locale:'en',aiEnabled:enabled,aiSearchUsed:enabled,categoryInfo:null,categoryPath:[],childCategories:[]});
    assert.doesNotMatch(page,/AI expanded your search|shop-ai-mode|data-ai-ask/);
    assert.match(page,/No products found/);
  }
});

test('category pagination preserves category route and query filters', () => {
  const page = evaluateShopView(shopView, {
    ...common,
    category:'kleding',search:'warm',page:2,hasPrev:true,hasNext:true,
    aiSearchUsed:false,
    categoryInfo:{id:1,slug:'kleding',name:'Kleding',image_url:''},
    categoryPath:[], childCategories:[],
    products:[{id:6,slug:'winterjas',name:'Winterjas'}]
  });
  assert.match(page, /href="\/category\/kleding\?page=1&category=kleding/);
  assert.match(page, /href="\/category\/kleding\?page=3&category=kleding/);
});

test('category and ordinary shop templates render without any obsolete AI locals',()=>{
  for(const categoryInfo of [null,{id:1,slug:'kleding',name:'Kleding'}]){
    assert.doesNotThrow(()=>evaluateShopView(shopView,{...common,category:categoryInfo?'kleding':'',categoryInfo,categoryPath:[],childCategories:[]}));
  }
});

test('Sorani category navigation accepts Unicode slugs and displays child links', () => {
  const parentSlug='جل-وبەرگ';
  const childSlug='ژێر-پۆل';
  const page = evaluateShopView(shopView, {
    ...common, locale:'ckb', category:parentSlug,
    categories:[{id:10,slug:parentSlug,name:'جلوبەرگ',parent_id:null},
      {id:11,slug:childSlug,name:'پۆلی منداڵان',parent_id:10}],
    categoryInfo:{id:10,slug:parentSlug,name:'جلوبەرگ',image_url:''},
    categoryPath:[], childCategories:[{id:11,slug:childSlug,name:'پۆلی منداڵان',product_count:0,image_url:''}]
  });
  assert.match(page, /جلوبەرگ/);
  assert.ok(page.includes(`/category/${encodeURIComponent(childSlug)}`));
});
