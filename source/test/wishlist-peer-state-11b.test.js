import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../public/js/app.js',import.meta.url),'utf8');
const start=source.indexOf("  document.querySelectorAll('[data-wishlist-toggle]')");
const end=source.indexOf("\n  const priceInput",start);
assert.ok(start>=0&&end>start,'Wishlist handler boundaries');
function setup(){
  let requests=[],redirect='';
  const count={textContent:0};
  const make=(id)=> {
    const icon={textContent:'♡'};
    const feedback={item:null};
    const scope={querySelector:()=>feedback.item,matches:()=>true,append(node){feedback.item=node;node.remove=()=>{feedback.item=null;};}};
    const button={dataset:{productId:id,productName:'Test',wishlistAddLabel:'Voeg Test toe',wishlistRemoveLabel:'Verwijder Test'},disabled:false,attrs:{'aria-pressed':'false','aria-label':'Voeg Test toe'},icon,feedback,saved:false,querySelector:()=>icon,closest:()=>scope,setAttribute(name,value){this.attrs[name]=String(value);},addEventListener(_,callback){this.click=callback;}};
    button.classList={toggle(_,value){button.saved=value;}};
    return button;
  };
  const buttons=[make('1'),make('1'),make('2')];
  const document={querySelectorAll:s=>s==='[data-wishlist-toggle]'?buttons:s==='[data-wishlist-count]'?[count]:[],createElement:()=>({dataset:{},setAttribute(){}})};
  const window={location:{pathname:'/product/test',search:'?lang=nl',assign(value){redirect=value;}},ShopEasyI18n:{translate:value=>value}};
  const fetch=(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}));
  vm.runInNewContext(source.slice(start,end),{document,window,fetch,URLSearchParams,csrf:'test-csrf'});
  return {buttons,count,requests,redirect:()=>redirect};
}
const response=(body,ok=true,status=200)=>({ok,status,redirected:false,json:async()=>body});
test('same product peers lock once and synchronize on successful save/remove',async()=>{
  const f=setup(),[a,b,c]=f.buttons;
  const first=a.click();
  assert.ok(a.disabled&&b.disabled&&!c.disabled);
  await b.click();
  assert.equal(f.requests.length,1);
  assert.equal(f.requests[0].url,'/wishlist/toggle');
  assert.equal(f.requests[0].options.body.get('_csrf'),'test-csrf');
  f.requests[0].resolve(response({saved:true,count:1}));await first;
  for(const peer of [a,b]){assert.equal(peer.saved,true);assert.equal(peer.attrs['aria-pressed'],'true');assert.equal(peer.attrs['aria-label'],'Verwijder Test');assert.equal(peer.icon.textContent,'♥');assert.equal(peer.disabled,false);}
  assert.equal(c.saved,false);assert.equal(f.count.textContent,1);
  const second=b.click();f.requests[1].resolve(response({saved:false,count:0}));await second;
  for(const peer of [a,b]){assert.equal(peer.attrs['aria-label'],'Voeg Test toe');assert.equal(peer.saved,false);assert.equal(peer.icon.textContent,'♡');}
  assert.equal(f.count.textContent,0);
});
test('failed request preserves state and releases peer controls',async()=>{
  const f=setup(),[a,b]=f.buttons;
  const pending=a.click();f.requests[0].resolve(response({error:'Unavailable'},false,503));await pending;
  for(const peer of [a,b]){assert.equal(peer.saved,false);assert.equal(peer.disabled,false);assert.equal(peer.attrs['aria-label'],'Voeg Test toe');}
  assert.match(a.feedback.item.textContent,/Could not update wishlist/);
  assert.equal(f.count.textContent,0);
});
test('unauthenticated request keeps local return path and unlocks controls',async()=>{
  const f=setup(),[a,b]=f.buttons;
  const pending=a.click();f.requests[0].resolve(response({},false,401));await pending;
  assert.equal(f.redirect(),'/login?next=%2Fproduct%2Ftest%3Flang%3Dnl');
  assert.equal(a.disabled,false);assert.equal(b.disabled,false);
});
test('previously disabled peer stays disabled',async()=>{
  const f=setup(),[a,b]=f.buttons;b.disabled=true;
  const pending=a.click();f.requests[0].resolve(response({saved:true,count:1}));await pending;
  assert.equal(a.disabled,false);assert.equal(b.disabled,true);
});
