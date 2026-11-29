import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/js/product-news.js',import.meta.url),'utf8');
function fixture({count=3,reduced=false,motion=true,width=700,scrollWidth=1100}={}){
 class Element{
  constructor(dataset={}){this.dataset=dataset;this.listeners={};this.hidden=false;this.attrs=new Map();}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
  fire(name,props={}){for(const fn of this.listeners[name]||[])fn({target:this,relatedTarget:null,...props});}
  setAttribute(k,v){this.attrs.set(k,v);}
  toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k);}
 }
 const root=new Element({motion:motion?'on':'off',pauseLabel:'Pause',playLabel:'Play'});
 const viewport=Object.assign(new Element(),{scrollWidth,clientWidth:width,scrollLeft:0,getBoundingClientRect:()=>({left:0}),scrollTo({left}){this.scrollLeft=left;}});
 const cards=Array.from({length:count},(_,i)=>Object.assign(new Element(),{getBoundingClientRect:()=>({left:i*350-viewport.scrollLeft})}));
 const nodes={viewport,controls:new Element(),prev:new Element(),next:new Element(),toggle:motion?new Element():null,'pause-icon':new Element(),'play-icon':new Element()};
 root.querySelector=s=>nodes[s.slice('[data-news-'.length,-1)]||null;
 root.querySelectorAll=()=>cards;
 root.contains=e=>e===root||cards.includes(e)||Object.values(nodes).filter(Boolean).includes(e);
 const doc=new Element();doc.hidden=false;doc.querySelector=()=>root;
 const preference=new Element();preference.matches=reduced;
 let clock=0,id=0,observe,resize;const frames=new Map();
 class IO{constructor(fn){observe=fn;}observe(){}}
 class RO{constructor(fn){resize=fn;}observe(){}}
 const raf=fn=>{frames.set(++id,fn);return id;};
 const advance=ms=>{for(let elapsed=0;elapsed<ms;elapsed+=16){clock+=Math.min(16,ms-elapsed);const pending=[...frames];frames.clear();for(const [,fn]of pending)fn(clock);}};
 runInNewContext(source,{document:doc,window:{matchMedia:()=>preference},requestAnimationFrame:raf,cancelAnimationFrame:i=>frames.delete(i),IntersectionObserver:IO,ResizeObserver:RO});
 return{root,viewport,cards,nodes,doc,preference,frames,advance,show:visible=>observe?.([{isIntersecting:visible}]),resize:()=>resize?.()};
}
test('real script moves automatically in both directions without duplicate DOM cards or timers',()=>{
 const f=fixture();f.advance(3000);assert.equal(f.viewport.scrollLeft,0);
 f.show(true);f.advance(1000);assert.ok(f.viewport.scrollLeft>35&&f.viewport.scrollLeft<45);
 f.advance(10000);const atEnd=f.viewport.scrollLeft;assert.ok(atEnd<400&&atEnd>300);
 f.advance(1000);assert.ok(f.viewport.scrollLeft<atEnd);assert.equal(f.cards.length,3);assert.equal(f.frames.size,1);
});
test('hover, keyboard focus, page visibility and offscreen pause then resume',()=>{
 const f=fixture();f.show(true);f.advance(1000);const pos=f.viewport.scrollLeft;
 f.root.fire('pointerenter',{pointerType:'mouse'});f.advance(5000);assert.equal(f.viewport.scrollLeft,pos);
 f.root.fire('pointerleave');f.advance(1000);assert.ok(f.viewport.scrollLeft>pos);
 f.root.fire('focusin',{target:f.cards[0]});const focus=f.viewport.scrollLeft;f.advance(3000);assert.equal(f.viewport.scrollLeft,focus);
 f.root.fire('focusout');f.advance(1000);assert.ok(f.viewport.scrollLeft>focus);
 f.doc.hidden=true;f.doc.fire('visibilitychange');const hidden=f.viewport.scrollLeft;f.advance(2000);assert.equal(f.viewport.scrollLeft,hidden);
 f.doc.hidden=false;f.doc.fire('visibilitychange');f.show(false);f.advance(2000);assert.equal(f.viewport.scrollLeft,hidden);
 f.show(true);f.advance(1000);assert.ok(f.viewport.scrollLeft>hidden);
});
test('manual navigation, explicit play/pause, touch and double click',()=>{
 const f=fixture();f.show(true);f.nodes.next.fire('click');assert.equal(f.viewport.scrollLeft,350);f.advance(5000);assert.equal(f.viewport.scrollLeft,350);
 f.nodes.prev.fire('click');assert.equal(f.viewport.scrollLeft,0);
 f.nodes.toggle.fire('click');f.advance(1000);assert.ok(f.viewport.scrollLeft>35);
 f.nodes.toggle.fire('click');const paused=f.viewport.scrollLeft;f.advance(5000);assert.equal(f.viewport.scrollLeft,paused);
 f.nodes.toggle.fire('click');f.nodes.toggle.fire('click');assert.equal(f.frames.size,0);
 f.nodes.toggle.fire('click');f.advance(1000);f.viewport.fire('pointerdown',{pointerType:'touch'});const touch=f.viewport.scrollLeft;f.advance(5000);assert.equal(f.viewport.scrollLeft,touch);
});
test('reduced motion, manager motion setting, one product and nonoverflowing viewport',()=>{
 for(const opts of [{reduced:true},{motion:false},{count:1},{scrollWidth:700}]){
  const f=fixture(opts);f.show(true);f.advance(10000);assert.equal(f.viewport.scrollLeft,0);assert.equal(f.frames.size,0);
 }
 const f=fixture({reduced:true});f.show(true);f.nodes.next.fire('click');assert.equal(f.viewport.scrollLeft,350);
});
