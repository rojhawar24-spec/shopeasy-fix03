import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('public/js/shop-category-nav.js');
function fixture({count=13,width=760,rtl=false,selected=0,reduced=false,managerMotion=true}={}){
 class Element{
  constructor(){this.dataset={};this.events={};this.attrs=new Map();this.hidden=true;this.tabIndex=0;}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
  setAttribute(k,v){this.attrs.set(k,v);}
  getAttribute(k){return this.attrs.get(k)||null;}
  removeAttribute(k){this.attrs.delete(k);}
  fire(name,props={}){for(const fn of this.events[name]||[])fn({target:this,preventDefault(){},stopPropagation(){},...props});}
 }
 const root=new Element(),rail=new Element(),left=new Element(),right=new Element();
 root.clientWidth=width;rail.scrollLeft=0;
 Object.defineProperty(rail,'clientWidth',{get:()=>root.clientWidth-(left.hidden?0:104)});
 Object.defineProperty(rail,'scrollWidth',{get:()=>Math.max(rail.clientWidth,count*120+6)});
 const limit=()=>rail.scrollWidth-rail.clientWidth;
 const chips=Array.from({length:count},(_,i)=>Object.assign(new Element(),{
   getBoundingClientRect(){const x=(rtl?rail.clientWidth-114-i*120:3+i*120)-rail.scrollLeft;return {left:x,right:x+110};},
   closest(){return this;},
   focus(){doc.activeElement=this;}
 }));
 root.querySelector=s=>s.includes('chips')?rail:s.includes('left')?left:right;
 rail.querySelectorAll=()=>chips;rail.querySelector=()=>chips[selected]||null;
 rail.getBoundingClientRect=()=>({left:0,right:rail.clientWidth});
 rail.scrollTo=options=>{rail.lastScroll=options;rail.scrollLeft=Math.max(rtl?-limit():0,Math.min(rtl?0:limit(),options.left));rail.fire('scroll');};
 const doc={body:{dataset:{motion:managerMotion?'on':'off'}},activeElement:null,querySelectorAll:()=>[root]};
 let observer,frames=[];
 class RO{constructor(fn){observer=fn;}observe(){}}
 const win={matchMedia:()=>({matches:reduced}),requestAnimationFrame:fn=>frames.push(fn),addEventListener(){}};
 runInNewContext(source,{window:win,document:doc,getComputedStyle:()=>({direction:rtl?'rtl':'ltr'}),ResizeObserver:RO});
 const flush=()=>{for(const fn of frames.splice(0))fn();};
 flush();
 const click=button=>{button.fire('click');flush();};
 return{root,rail,left,right,chips,doc,click,flush,limit,resize:()=>{observer?.();flush();},frames:()=>frames.length};
}
test('both physical arrows work and the far boundaries are clamped',()=>{
 const f=fixture();
 assert.equal(f.left.hidden,false);assert.equal(f.right.hidden,false);
 assert.equal(f.left.getAttribute('aria-disabled'),'true');
 f.click(f.right);assert.ok(f.rail.scrollLeft>0);assert.equal(f.rail.lastScroll.behavior,'smooth');
 f.click(f.left);assert.equal(f.rail.scrollLeft,0);
 for(let i=0;i<30;i++)f.click(f.right);
 assert.equal(f.rail.scrollLeft,f.limit());assert.equal(f.right.getAttribute('aria-disabled'),'true');
 for(let i=0;i<30;i++)f.click(f.left);assert.equal(f.rail.scrollLeft,0);
});
test('selected category is brought into view without vertically scrolling the page',()=>{
 for(const rtl of [false,true]){
  const f=fixture({selected:12,rtl});
  const rect=f.chips[12].getBoundingClientRect();
  assert.ok(rect.left>=-1&&rect.right<=f.rail.clientWidth+1);
  assert.ok(rtl?f.rail.scrollLeft<0:f.rail.scrollLeft>0);
  assert.equal(f.rail.lastScroll.behavior,'auto');
 }
});
test('controls disappear when all categories fit and reappear after resize',()=>{
 const f=fixture({count:4,width:900});
 assert.equal(f.left.hidden,true);assert.equal(f.rail.tabIndex,-1);
 f.root.clientWidth=320;f.resize();assert.equal(f.right.hidden,false);assert.equal(f.rail.tabIndex,0);
 f.click(f.right);assert.ok(f.rail.scrollLeft>0);
 f.doc.activeElement=f.right;f.root.clientWidth=900;f.rail.scrollLeft=0;f.resize();
 assert.equal(f.left.hidden,true);assert.equal(f.right.hidden,true);assert.equal(f.doc.activeElement,f.chips[0]);
 const one=fixture({count:1,width:320});assert.equal(one.left.hidden,true);
});
test('RTL arrows, keyboard and reduced motion preserve correct navigation',()=>{
 const f=fixture({rtl:true,reduced:true});
 assert.equal(f.right.getAttribute('aria-disabled'),'true');
 f.click(f.left);assert.ok(f.rail.scrollLeft<0);assert.equal(f.rail.lastScroll.behavior,'auto');
 f.rail.fire('keydown',{key:'End'});f.flush();assert.equal(f.rail.scrollLeft,-f.limit());
 f.rail.fire('keydown',{key:'Home'});f.flush();assert.equal(f.rail.scrollLeft,0);
 const m=fixture({managerMotion:false});m.click(m.right);assert.equal(m.rail.lastScroll.behavior,'auto');
});
test('deliberate mouse drag does not navigate away, ordinary click and touch are unchanged',()=>{
 const f=fixture(),input={pointerType:'mouse',button:0,buttons:1,pointerId:1,isPrimary:true,clientX:240,clientY:20};
 f.rail.fire('pointerdown',input);f.rail.fire('pointermove',{...input,clientX:238});assert.equal(f.rail.scrollLeft,0);
 f.rail.fire('pointermove',{...input,clientX:100});assert.equal(f.rail.scrollLeft,140);
 assert.equal(f.root.attrs.has('data-dragging'),true);
 f.rail.fire('pointerup',{...input,buttons:0});
 assert.equal(f.root.attrs.has('data-dragging'),false);
 let blocked=false;
 f.rail.fire('click',{detail:1,preventDefault(){blocked=true;}});assert.ok(blocked);
 f.rail.fire('pointerdown',input);f.rail.fire('pointerup',{...input,buttons:0});
 f.rail.fire('click',{detail:1,preventDefault(){throw Error('ordinary click blocked');}});
 f.rail.fire('pointerdown',{...input,pointerType:'touch'});
 f.rail.fire('pointermove',{...input,pointerType:'touch',clientX:40});assert.equal(f.rail.scrollLeft,140);
});
test('only shop category navigation receives the new assets, links and selected state remain server-rendered',()=>{
 const view=read('views/shop.ejs'),home=read('views/home.ejs'),css=read('public/css/shop-category-nav.css');
 assert.match(view,/data-shop-category-navigation dir="ltr"/);
 assert.match(view,/data-shop-category-left/);assert.match(view,/data-shop-category-right/);
 assert.match(view,/categoryFilterHref\(c.slug\)/);assert.match(view,/categoryFilterHref\(''\)/);
 assert.match(view,/aria-current="true"/);assert.match(view,/visibleCategories.forEach/);
 assert.match(view,/shop-category-more-panel/);
 assert.doesNotMatch(home,/data-shop-category-navigation/);
 assert.match(css,/\[data-shop-category-ready\] \.chips\{scrollbar-width:none/);
 assert.match(css,/grid-template-columns:auto minmax\(0,1fr\) auto/);
 assert.match(css,/inline-size:44px;block-size:44px/);
 assert.match(css,/data-shop-category-navigation\] \[data-shop-category-left\]\{grid-column:1\}/);
 assert.match(css,/data-shop-category-navigation\] \[data-shop-category-right\]\{grid-column:3\}/);
 assert.match(read('views/partials/header.ejs'),/if\(path==='\/shop'\|\|String\(path\|\|''\)\.startsWith\('\/category\/'\)\).*\/css\/shop-category-nav\.css/);
 assert.match(read('views/partials/footer.ejs'),/if\(path==='\/shop'\|\|String\(path\|\|''\)\.startsWith\('\/category\/'\)\).*\/js\/shop-category-nav\.js/);
 assert.doesNotMatch(source,/setInterval|cloneNode|localStorage|sessionStorage/);
});
