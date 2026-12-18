import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { validCheckoutFields } from '../src/services/checkout-access.js';
const source=fs.readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
const read=(start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return source.slice(a,b);};
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function navFixture(preview=false){
 const queries=[];
 const code=read('let categoryNavCache=','function categoryTree(');
 const nav=vm.runInNewContext('(()=>{'+code+';return {getCategoryNav,invalidateCategoryNav};})()',{
  isPostgresPreview:preview,listNavigationCategories(){const query=deferred();queries.push(query);return query.promise;}
 });
 return {...nav,queries};
}
const category=(id,name)=>({id,name,active:1,parent_id:null});
test('parallel local catalogue reads share one pending database query',async()=>{
 const f=navFixture(),first=f.getCategoryNav(),second=f.getCategoryNav();
 await Promise.resolve();assert.equal(f.queries.length,1);
 f.queries[0].resolve([category(1,'Current')]);
 assert.equal((await first)[0].name,'Current');assert.equal((await second)[0].name,'Current');
 assert.equal((await f.getCategoryNav())[0].name,'Current');assert.equal(f.queries.length,1);
});
test('a late pre-invalidation result cannot restore obsolete categories',async()=>{
 const f=navFixture(),old=f.getCategoryNav();await Promise.resolve();
 f.invalidateCategoryNav();const fresh=f.getCategoryNav();await Promise.resolve();assert.equal(f.queries.length,2);
 f.queries[1].resolve([category(1,'New')]);assert.equal((await fresh)[0].name,'New');
 f.queries[0].resolve([category(1,'Old')]);assert.equal((await old)[0].name,'New');
 assert.equal((await f.getCategoryNav())[0].name,'New');
});
test('failed local navigation query can retry and preview does not cache across requests',async()=>{
 const f=navFixture(),first=f.getCategoryNav();await Promise.resolve();
 f.queries[0].reject(Error('temporary failure'));await assert.rejects(first,/temporary failure/);
 const second=f.getCategoryNav();await Promise.resolve();assert.equal(f.queries.length,2);
 f.queries[1].resolve([category(1,'Recovered')]);assert.equal((await second)[0].name,'Recovered');
 const preview=navFixture(true);const a=preview.getCategoryNav(),b=preview.getCategoryNav();assert.equal(preview.queries.length,2);
 preview.queries[0].resolve([category(1,'One')]);preview.queries[1].resolve([category(1,'Two')]);
 assert.equal((await a)[0].name,'One');assert.equal((await b)[0].name,'Two');
});
function response(){
 const record={status:200,headers:{}};const res={locals:{featureAutocompleteEnabled:true},headersSent:false,status(code){record.status=code;return this;},set(k,v){record.headers[k]=v;return this;},json(body){record.body=body;return this;},render(){throw Error('API must not render HTML');}};
 return {res,record};
}
function loadRoute(code,context){let handler;const app={get(_path,...args){handler=args.at(-1);},post(_path,...args){handler=args.at(-1);}};vm.runInNewContext(code,{app,...context});assert.ok(handler);return handler;}
test('both autocomplete routes reject repeated query fields without a catalogue lookup',async()=>{
 const anchors=["if(isPostgresPreview) app.get('/api/search'","\napp.get('/api/search'"];
 for(const anchor of anchors){
  const start=source.indexOf(anchor),end=source.indexOf('\n});',start);assert.ok(start>=0&&end>start);
  let queries=0;const handler=loadRoute(source.slice(start,end+4),{isPostgresPreview:true,searchLimiter(){},getSetting:async()=> '1',cleanText:(v,n)=>String(v??'').trim().slice(0,n),listProducts:async()=>{queries++;return [];}});
  const {res,record}=response();await handler({query:{q:['one','two']}},res);
  assert.equal(record.status,400);assert.equal(queries,0);assert.equal(record.headers['Cache-Control'],'private, no-store');
  const blank=response();await handler({query:{}},blank.res);assert.equal(blank.record.body.results.length,0);
 }
});
test('malformed checkout destination is rejected before pricing or session mutation',async()=>{
 const code=read("app.post('/checkout-price'", "\napp.get('/checkout'");
 let reads=0;
 const handler=loadRoute(code,{validCheckoutFields,checkoutPriceLimiter(){},storeLaunchConfig:async()=>{reads++;throw Error('unexpected lookup');}});
 for(const body of [undefined,{shippingCountry:'Belgium',shippingCity:'x'.repeat(101)},{shippingCountry:['Belgium'],shippingCity:'Brussels'},{shippingCountry:'Belgium',shippingCity:['Brussels']},{shippingCountry:'Belgium',shippingCity:'Brussels',shippingPostalCode:['1000']}]){
  const {res,record}=response();await handler({body},res);assert.equal(record.status,400);
 }
 assert.equal(reads,0);
});
test('API 404 and early request failures use JSON without requiring EJS locals',()=>{
 const handlers=[],logs=[];const app={use(fn){handlers.push(fn);}};
 const code=read('function isJsonRequestPath(req)', '\nasync function bootstrapManager()');
 vm.runInNewContext(code,{app,isPostgresPreview:true,logOperationalFailure:(...args)=>logs.push(args)});
 const [notFound,,errorHandler]=handlers;
 let nextCalls=0;const next=()=>nextCalls++;
 const a=response();notFound({path:'/api/missing'},a.res,next);assert.equal(a.record.status,404);
 for(const [path,error,status] of [['/api/search',Error('private database details'),500],['/checkout-price',{type:'entity.parse.failed'},400],['/api/compare/',{status:413},413]]){
  const r=response();errorHandler(error,{path},r.res,next);assert.equal(r.record.status,status);assert.equal(r.record.headers['Cache-Control'],'private, no-store');assert.ok(!r.record.body.error.includes('private database details'));
 }
 const started=response();started.res.headersSent=true;errorHandler(Error('stream'),{path:'/api/search'},started.res,next);assert.equal(nextCalls,1);
 assert.equal(logs.length,1);
});
test('hosted account database overload returns actionable 503 without leaking private errors',()=>{
 const handlers=[],logs=[];const app={use(fn){handlers.push(fn);}};
 const code=read('function isJsonRequestPath(req)', '\nasync function bootstrapManager()');
 vm.runInNewContext(code,{app,isPostgresPreview:true,logOperationalFailure:(...args)=>logs.push(args)});
 const errorHandler=handlers.at(-1),next=()=>{throw Error('must not fall through');};
 const error=Object.assign(Error('private connection details'),{code:'53300'});
 const csrf=response();errorHandler(error,{path:'/session/csrf'},csrf.res,next);
 assert.equal(csrf.record.status,503);assert.equal(csrf.record.headers['Cache-Control'],'private, no-store');assert.ok(!csrf.record.body.error.includes('private connection details'));
 for(const path of ['/login','/register']){
  const r=response();r.res.render=(view,body)=>{r.record.view=view;r.record.body=body;return r.res;};
  errorHandler(error,{path},r.res,next);
  assert.equal(r.record.status,503);assert.equal(r.record.view,'error');assert.equal(r.record.headers['Cache-Control'],'private, no-store');
  assert.equal(r.record.body.actionUrl,'/login');assert.ok(!r.record.body.message.includes('private connection details'));
 }
 assert.equal(logs.length,3);
});
test('settings read-back schedules all keys before waiting and still rejects mismatches',async()=>{
 const start=source.indexOf('await Promise.all(settingsEntries.map(async');
 const end=source.indexOf("\n    failureStage='write-audit-event'",start);assert.ok(start>=0&&end>start);
 const verify=vm.runInNewContext('(async(settingsEntries,getSetting)=>{'+source.slice(start,end)+'})',{});
 const calls=[],a=deferred(),b=deferred();
 const pending=verify([['one','A'],['two','B']],key=>{calls.push(key);return key==='one'?a.promise:b.promise;});
 assert.equal(calls.join(','),'one,two');a.resolve('A');b.resolve('wrong');
 await assert.rejects(pending,/SETTINGS_READBACK_MISMATCH/);
 await verify([['one','A'],['two','B']],async key=>key==='one'?'A':'B');
});
