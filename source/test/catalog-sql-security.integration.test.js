import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCatalogSort } from '../src/shop-filters.js';

// The standard test launcher allocates a separate SQLite file for each worker.
// Never allow this mutating integration test to run against a store database.
if(process.env.NODE_ENV!=='test'||!process.env.SHOPEASY_TEST_ROOT||
   !process.env.DATABASE_URL?.startsWith('file:')||process.env.VERCEL==='1'||process.env.SHOP_DB_BACKEND){
  throw new Error('Run catalogue SQL security tests using scripts/run-tests.mjs only.');
}
const store=await import('../src/db.js');
const {getRow}=await import('../src/database.js');
after(()=>store.default.close());
async function item(name,slug,price,active=true){
  return store.adminCreateOrUpdateProduct({name,slug,sku:'TEST-'+slug,shortDescription:'',description:'',
    imageUrl:'',galleryImages:[],priceCents:price,costPriceCents:100,salePriceCents:null,
    automaticDiscountPercent:0,stock:5,reorderLevel:1,categoryId:null,tags:'',featured:false,active,variants:[]});
}
const first=await item("O'Neil 100% cotton_underlay",'sql-a',1000);
const second=await item('Plain cotton shirt','sql-b',2000);
const archived=await item('Archived private listing','sql-c',3000,false);
const ids=rows=>rows.map(row=>Number(row.id));

test('catalogue sort accepts only explicit strings and rejects inherited properties and structured values',async()=>{
  for(const key of ['featured','newest','price_low','price_high','name'])assert.equal(normalizeCatalogSort(key),key);
  const expected=ids(await store.listProducts({sort:'featured'}));
  for(const key of ['constructor','__proto__','toString','unexpected',['price_low'],{value:'newest'},null,undefined]){
    assert.equal(normalizeCatalogSort(key),'featured');
    assert.deepEqual(ids(await store.listProducts({sort:key})),expected);
  }
  assert.deepEqual(ids(await store.listProducts({sort:'price_low'})),[first,second]);
  assert.deepEqual(ids(await store.listProducts({sort:'price_high'})),[second,first]);
});

test('public search treats quotes, percent and underscore as literal bound input',async()=>{
  for(const [search,expected] of [["O'Neil",[first]],['100%',[first]],['cotton_underlay',[first]],['cotton',[first,second]],["O'Neil'unknown",[]],['%', [first]],['_',[first]],['Archived private listing',[]]]){
    const query={search,sort:'price_low',onlyActive:true};
    assert.deepEqual(ids(await store.listProducts(query)),expected);
    assert.equal(await store.countProducts(query),expected.length);
  }
  assert.deepEqual(ids(await store.listProducts({category:"missing'category"})),[]);
  assert.equal(Number((await getRow('SELECT COUNT(*) AS n FROM products')).n),3);
  assert.ok(archived>0);
});
