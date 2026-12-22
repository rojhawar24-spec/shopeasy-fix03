import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const js=read('public/js/category-scroll.js'),css=read('public/css/home-spotlight.css'),home=read('views/home.ejs');
const start=js.indexOf('// HOME CATEGORY RAIL START'),end=js.indexOf('// HOME CATEGORY RAIL END');
const script=js.slice(start,end);

function fixture({count=20,width=840,stride=150,rtl=false,reduced=false,managerMotion=true}={}){
 class Element{
  constructor(){this.events={};this.attrs=new Map();this.hidden=false;this.tabIndex=0;}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
  setAttribute(k,v){this.attrs.set(k,v);}
  removeAttribute(k){this.attrs.delete(k);}
  getAttribute(k){return this.attrs.get(k)||null;}
  fire(name,props={}){for(const fn of this.events[name]||[])fn({target:this,preventDefault(){},...props});}
  contains(node){return node===this;}
 }
 const left=new Element(),right=new Element(),controls=new Element(),section=new Element(),all=new Element(),rail=new Element(),progress=new Element();
 const doc={body:{dataset:{motion:managerMotion?'on':'off'}},activeElement:null,querySelectorAll:()=>[rail]};
 controls.hidden=true;controls.querySelector=s=>s.includes('left')?left:right;
 controls.contains=node=>node===left||node===right||node===controls;
 section.querySelector=s=>s==='.home-category-all'?all:s==='[data-home-category-progress]'?progress:controls;
 all.focus=()=>{doc.activeElement=all};
 const entries=Array.from({length:count},(_,i)=>({getBoundingClientRect:()=>({left:(rtl?-1:1)*i*stride-rail.scrollLeft})}));
 Object.assign(rail,{clientWidth:width,scrollLeft:0,lastScroll:null,querySelectorAll:()=>entries,closest:()=>section});
 Object.defineProperty(rail,'scrollWidth',{get:()=>Math.max(rail.clientWidth,count*stride-12)});
 rail.scrollTo=options=>{rail.lastScroll=options;const limit=rail.scrollWidth-rail.clientWidth;rail.scrollLeft=Math.max(rtl?-limit:0,Math.min(rtl?0:limit,options.left));rail.fire('scroll');};
 let observer,frames=[];
 class RO{constructor(fn){observer=fn;}observe(){}}
 const win={matchMedia:()=>({matches:reduced}),requestAnimationFrame:fn=>frames.push(fn),addEventListener(){}};
 runInNewContext(script,{window:win,document:doc,getComputedStyle:()=>({direction:rtl?'rtl':'ltr'}),ResizeObserver:RO});
 const flush=()=>{const pending=frames;frames=[];for(const f of pending)f();};
 const click=button=>{button.fire('click');flush()};
 return{rail,left,right,controls,doc,all,progress,click,flush,resize:()=>{observer?.();flush();},frames:()=>frames.length,entries};
}
test('many categories scroll in whole-card steps to both boundaries without leaving the row',()=>{
 const f=fixture();
 assert.equal(f.controls.hidden,false);assert.equal(f.left.getAttribute('aria-disabled'),'true');assert.equal(f.right.getAttribute('aria-disabled'),'false');
 f.click(f.right);assert.equal(f.rail.scrollLeft,600);assert.equal(f.rail.lastScroll.behavior,'smooth');
 f.click(f.left);assert.equal(f.rail.scrollLeft,0);
 for(let i=0;i<20;i++)f.click(f.right);
 assert.equal(f.rail.scrollLeft,f.rail.scrollWidth-f.rail.clientWidth);
 assert.equal(f.right.getAttribute('aria-disabled'),'true');assert.equal(f.left.getAttribute('aria-disabled'),'false');
 const old=f.rail.lastScroll;f.click(f.right);assert.equal(f.rail.lastScroll,old);
 assert.equal(f.entries.length,20);
});
test('few categories hide the controls on desktop and resize activates them on mobile',()=>{
 const f=fixture({count:4,width:900});
 assert.equal(f.controls.hidden,true);assert.equal(f.rail.tabIndex,-1);
 f.rail.clientWidth=320;f.resize();assert.equal(f.controls.hidden,false);assert.equal(f.rail.tabIndex,0);
 f.click(f.right);assert.equal(f.rail.scrollLeft,150);
 f.doc.activeElement=f.right;f.rail.clientWidth=900;f.rail.scrollLeft=0;f.resize();
 assert.equal(f.controls.hidden,true);assert.equal(f.doc.activeElement,f.all);
 const one=fixture({count:1});assert.equal(one.controls.hidden,true);
});
test('RTL physical arrows and keyboard Home/End reach the correct logical boundaries',()=>{
 const f=fixture({rtl:true});
 assert.equal(f.right.getAttribute('aria-disabled'),'true');assert.equal(f.left.getAttribute('aria-disabled'),'false');
 f.click(f.left);assert.equal(f.rail.scrollLeft,-600);
 f.click(f.right);assert.equal(f.rail.scrollLeft,0);
 let handled=false;
 f.rail.fire('keydown',{key:'End',preventDefault(){handled=true;}});f.flush();
 assert.ok(handled);assert.equal(f.rail.scrollLeft,-(f.rail.scrollWidth-f.rail.clientWidth));
 f.rail.fire('keydown',{key:'Home'});f.flush();assert.equal(f.rail.scrollLeft,0);
});
test('native touch/trackpad scroll updates boundaries; motion preferences are respected',()=>{
 for(const opt of [{reduced:true},{managerMotion:false}]){
  const f=fixture(opt);f.click(f.right);assert.equal(f.rail.lastScroll.behavior,'auto');
 }
 const f=fixture({width:320});
 f.rail.scrollLeft=100;f.rail.fire('scroll');f.rail.fire('scroll');assert.equal(f.frames(),1);f.flush();
 assert.equal(f.left.getAttribute('aria-disabled'),'false');
 f.rail.fire('keydown',{target:{},key:'End',preventDefault(){throw Error('Do not intercept focused category links')}});
 assert.equal(f.rail.scrollLeft,100);
});
test('mouse dragging scrolls without opening a link, ordinary clicks remain available',()=>{
 const f=fixture({width:320});
 const input={pointerType:'mouse',button:0,buttons:1,pointerId:7,isPrimary:true,clientX:240,clientY:75};
 f.rail.fire('pointerdown',input);f.rail.fire('pointermove',{...input,clientX:237});
 assert.equal(f.rail.scrollLeft,0);
 f.rail.fire('pointermove',{...input,clientX:105});
 assert.equal(f.rail.scrollLeft,135);assert.equal(f.rail.attrs.has('data-category-dragging'),true);
 f.rail.fire('pointerup',{...input,buttons:0});
 assert.equal(f.rail.attrs.has('data-category-dragging'),false);
 let blocked=false;
 f.rail.fire('click',{detail:1,preventDefault(){blocked=true;},stopPropagation(){}});
 assert.ok(blocked);
 f.rail.fire('pointerdown',input);f.rail.fire('pointerup',{...input,buttons:0});
 f.rail.fire('click',{detail:1,preventDefault(){throw Error('Normal click must open category');}});
 f.rail.fire('pointerdown',input);f.rail.fire('pointermove',{...input,clientX:100});f.rail.fire('pointercancel',input);
 f.rail.fire('click',{detail:0,preventDefault(){throw Error('Keyboard link activation must remain enabled');}});
});
test('native touch is not captured, progress follows the rail, and RTL mouse drag has the correct physical direction',()=>{
 const f=fixture({width:320});
 const old=f.progress.value;
 f.rail.fire('pointerdown',{pointerType:'touch',pointerId:5,button:0,clientX:200,clientY:50});
 f.rail.fire('pointermove',{pointerType:'touch',pointerId:5,buttons:1,clientX:20,clientY:50});
 assert.equal(f.rail.scrollLeft,0);
 f.click(f.right);assert.ok(f.progress.value>old);
 const r=fixture({rtl:true,width:320});
 const input={pointerType:'mouse',button:0,buttons:1,pointerId:2,clientX:100,clientY:50};
 r.rail.fire('pointerdown',input);r.rail.fire('pointermove',{...input,clientX:220});
 assert.equal(r.rail.scrollLeft,-120);
});
test('category markup renders every active root exactly once and has six translated control sets',()=>{
 const begin=home.indexOf('<% if (categories && categories.some(c=>!c.parent_id))'),finish=home.indexOf('<% if (products.length || !newProducts.length)',begin);
 const fragment=home.slice(begin,finish);
 const render=(count,locale)=>ejs.render(fragment,{locale,categories:[...Array.from({length:count},(_,i)=>({id:i+1,parent_id:null,slug:'category-'+i,name:'Category '+i,image_url:'/uploads/category.webp'})),{id:100,parent_id:1,slug:'child',name:'Child'}],safeImageUrl:s=>s,pageText:s=>s});
 for(const locale of ['en','nl','fr','ar','ckb','kmr']){
  assert.equal(render(0,locale).trim(),'');
  assert.equal((render(1,locale).match(/class="home-category-entry"/g)||[]).length,1);
  assert.doesNotMatch(render(1,locale),/data-home-category-controls/);
  const html=render(30,locale);
  assert.equal((html.match(/class="home-category-entry"/g)||[]).length,30);
  assert.equal((html.match(/href="\/category\/category-\d+"/g)||[]).length,30);
  assert.doesNotMatch(html,/href="\/category\/child"/);
  assert.match(html,/data-home-category-controls hidden/);
  assert.match(html,/aria-controls="home-category-rail"/);
 }
 assert.match(render(2,'kmr'),/ب گۆر پۆلان بکڕە/);
 assert.match(render(2,'nl'),/Categorieën naar rechts/);
});
test('category styling is strictly isolated and navigation uses edge arrows, progress and native scrolling',()=>{
 const category=css.slice(css.indexOf('/* Homepage category browser:'));
 assert.match(category,/flex:0 0 var\(--category-tile\)/);
 assert.match(category,/--category-tile:clamp\(118px,37vw,154px\)/);
 assert.match(category,/home-category-rail\[data-category-ready\]\{scrollbar-width:none\}/);
 assert.match(category,/inline-size:44px;block-size:44px/);
 assert.match(category,/object-fit:contain/);
 assert.match(category,/data-home-category-left\]\{left:0/);
 assert.match(category,/data-home-category-right\]\{right:0/);
 assert.match(category,/home-category-progress/);
 assert.match(script,/pointermove/);
 assert.doesNotMatch(script,/setInterval|setTimeout|cloneNode/);
 assert.match(js,/querySelectorAll\('\.shop-category-rail>\.chips,\.home-product-rail'\)/);
 assert.match(read('views/partials/footer.ejs'),/\/js\/category-scroll\.js\?v=3/);
});
