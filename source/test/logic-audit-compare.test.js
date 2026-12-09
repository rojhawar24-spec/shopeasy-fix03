import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const code=read('public/js/retail-2027.js');
const server=read('src/server.js');
function fixture(locale='en',stored=[]){
 function el(){return {textContent:'',hidden:false,open:false,dataset:{},children:[],listeners:{},attributes:{},setAttribute(n,v){this.attributes[n]=v;},querySelector(){return null;},append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=nodes;},addEventListener(n,fn){this.listeners[n]=fn;},focus(){this.focused=true;},showModal(){this.open=true;},close(){this.open=false;this.listeners.close?.();}};}
 const nodes={};for(const key of ['tray','list','count','open','note','dialog','close','status','columns'])nodes['[data-compare-'+key+']']=el();
 let saved=stored,fetchImpl,requested;
 const document={documentElement:{lang:locale},createElement:()=>el(),querySelector:s=>nodes[s]||null,querySelectorAll:()=>[],addEventListener(n,fn){this[n]=fn;}};
 const context={document,sessionStorage:{getItem:k=>JSON.stringify(saved),setItem(k,v){saved=JSON.parse(v);}},URLSearchParams,AbortController,setTimeout:()=>1,clearTimeout(){},fetch:(url,opts)=>{requested={url,opts};return fetchImpl(url,opts);}};
 // Run only the compare block and its exact production helpers and localized copy.
 const prefix=code.slice(code.indexOf('  const safeSession'),code.indexOf('  // HOME ARRIVALS START'));
 const copy=code.slice(code.indexOf('  const retailLocale='),code.indexOf("  const quickView=q("));
 const compare=code.slice(code.indexOf('  // Explicit compare action'),code.indexOf('  // Retire only'));
 vm.runInNewContext(prefix+copy+compare,context);
 const get=key=>nodes['[data-compare-'+key+']'];
 const add=(slug,name=slug)=>document.click({target:{closest:()=>({dataset:{compareUrl:'/product/'+slug,compareName:name,comparePrice:'old'}})}});
 return {get,add,open:()=>get('open').listeners.click(),respond(data){fetchImpl=async()=>({ok:true,json:async()=>data});},fail(){fetchImpl=async()=>{throw Error('offline');}},get saved(){return saved;},get requested(){return requested;}};
}
test('comparison fetches current public prices and never uses cached prices',async()=>{
 const f=fixture('en',[{url:'/product/shirt',name:'Shirt',price:'€ 20',image:'/assets/old.png'}]);
 assert.equal(Object.hasOwn(f.saved[0],'price'),false);
 f.respond({results:[{slug:'shirt',name:'Shirt',price:'€ 15',image:'/assets/new.png'}]});
 await f.open();assert.ok(f.requested.url.includes('slug=shirt'));
 assert.equal(f.requested.opts.cache,'no-store');
 assert.equal(f.get('columns').children[0].children[2].textContent,'€ 15');
});
test('failed or missing products never show a stale price',async()=>{
 const f=fixture('en',[{url:'/product/shirt',name:'Shirt',price:'€ 20'}]);
 f.fail();await f.open();assert.equal(f.get('columns').children.length,0);assert.equal(f.get('status').hidden,false);
 f.get('dialog').close();f.respond({results:[]});await f.open();
 assert.equal(f.get('columns').children[0].children[1].textContent,'Product unavailable');
});
test('removing a product clears the maximum-selection error in every locale',()=>{
 for(const locale of ['en','nl','fr','ar','ckb','kmr']){
  const f=fixture(locale);f.add('one');f.add('two');f.add('three');f.add('four');
  assert.ok(f.get('note').textContent);if(locale!=='en')assert.notEqual(f.get('note').textContent,'Choose up to three products. Remove one first.');
  f.get('list').children[0].listeners.click();assert.equal(f.get('note').textContent,'');assert.equal(f.saved.length,2);
 }
});
test('compare server route is bounded, rate-limited, no-store and filters archived products',()=>{
 const route=server.slice(server.indexOf("app.get('/api/compare'"),server.indexOf("app.get('/product/:slug'"));
 assert.match(route,/searchLimiter/);assert.match(route,/private, no-store/);assert.match(route,/requested.length>3/);assert.match(route,/p&&p.active&&p.slug===slugs\[index\]/);
});
