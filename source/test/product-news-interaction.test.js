import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../public/js/product-news.js',import.meta.url),'utf8');

function fixture({count=3,reduced=false,motion=true,width=700,groupWidth=1050}={}){
 class Element{
  constructor(dataset={}){this.dataset=dataset;this.listeners={};this.hidden=false;this.attrs=new Map();this.tabIndex=0;}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
  fire(name,props={}){for(const fn of this.listeners[name]||[])fn({target:this,relatedTarget:null,...props});}
  setAttribute(k,v){this.attrs.set(k,v);}
  removeAttribute(k){this.attrs.delete(k);}
  toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k);}
  contains(e){return this===e;}
 }
 const root=new Element({motion:motion?'on':'off',pauseLabel:'Pause',playLabel:'Play'});
 let copy=null;
 const actualWidth=()=>Math.max(viewport.clientWidth,groupWidth);
 const period=()=>actualWidth()+12;
 const viewport=Object.assign(new Element(),{clientWidth:width,scrollLeft:0,getBoundingClientRect:()=>({left:0}),scrollTo({left}){this.scrollLeft=left;}});
 Object.defineProperty(viewport,'scrollWidth',{get:()=>actualWidth()+(copy?period():0)});
 const makeCards=isCopy=>Array.from({length:count},(_,i)=>Object.assign(new Element(),{getBoundingClientRect:()=>({left:(isCopy?period():0)+i*(actualWidth()+12)/count-viewport.scrollLeft})}));
 const cards=makeCards(false);
 const group=Object.assign(new Element(),{querySelectorAll:()=>cards,getBoundingClientRect:()=>({left:-viewport.scrollLeft}),cloneNode(){
   const copies=makeCards(true);
   return Object.assign(new Element(),{querySelectorAll:()=>copies,getBoundingClientRect:()=>({left:period()-viewport.scrollLeft}),remove(){copy=null;}});
 }});
 const track=Object.assign(new Element(),{appendChild(node){copy=node;},querySelectorAll:()=>[...cards,...(copy?copy.querySelectorAll():[])]});
 viewport.contains=e=>e===viewport||cards.includes(e)||Boolean(copy&&copy.querySelectorAll().includes(e));
 const nodes={viewport,track,group,controls:new Element(),prev:new Element(),next:new Element(),toggle:motion?new Element():null,'pause-icon':new Element(),'play-icon':new Element()};
 root.querySelector=s=>nodes[s.slice('[data-news-'.length,-1)]||null;
 root.contains=e=>e===root||cards.includes(e)||Object.values(nodes).filter(Boolean).includes(e);
 const doc=new Element();doc.hidden=false;doc.querySelector=()=>root;
 const preference=new Element();preference.matches=reduced;
 let clock=0,id=0,observe,resize;const frames=new Map();
 class IO{constructor(fn){observe=fn;}observe(){}}
 class RO{constructor(fn){resize=fn;}observe(){}}
 const raf=fn=>{frames.set(++id,fn);return id;};
 const advance=ms=>{for(let elapsed=0;elapsed<ms;elapsed+=16){clock+=Math.min(16,ms-elapsed);const pending=[...frames];frames.clear();for(const [,fn]of pending)fn(clock);}};
 runInNewContext(source,{document:doc,window:{matchMedia:()=>preference},requestAnimationFrame:raf,cancelAnimationFrame:i=>frames.delete(i),IntersectionObserver:IO,ResizeObserver:RO});
 return{root,viewport,cards,nodes,doc,preference,frames,advance,period,copy:()=>copy,show:visible=>observe?.([{isIntersecting:visible}]),resize:()=>resize?.()};
}
test('real script moves only left indefinitely across multiple identical seams, including a wide desktop',()=>{
 for(const width of [320,700,1400]){
  const f=fixture({width});f.advance(3000);assert.equal(f.viewport.scrollLeft,0);
  f.show(true);f.advance(1000);assert.ok(f.viewport.scrollLeft>35&&f.viewport.scrollLeft<45);
  let wraps=0,previous=f.viewport.scrollLeft;
  for(let i=0;i<2200;i++){
   f.advance(100);const next=f.viewport.scrollLeft;
   if(next<previous)wraps++;
   const delta=(next-previous+f.period())%f.period();
   assert.ok(Math.abs(delta-4.2)<.01,'forward-only movement, including seam');
   previous=next;
  }
  assert.ok(wraps>=3);assert.equal(f.frames.size,1);
  assert.equal(f.cards.length,3);assert.equal(f.copy().attrs.get('aria-hidden'),'true');
  assert.equal(f.copy().attrs.has('data-news-visual-copy'),true);
  assert.ok(f.copy().querySelectorAll().every(card=>card.tabIndex===-1));
  assert.ok(f.cards.every(card=>card.tabIndex===0));
 }
});
test('hover, keyboard focus, page visibility and offscreen pause then resume',()=>{
 const f=fixture();f.show(true);f.advance(1000);const pos=f.viewport.scrollLeft;
 f.viewport.fire('pointerenter',{pointerType:'mouse'});f.advance(5000);assert.equal(f.viewport.scrollLeft,pos);
 assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Pause');
 f.viewport.fire('pointerleave');f.advance(1000);assert.ok(f.viewport.scrollLeft>pos);
 f.root.fire('focusin',{target:f.cards[0]});const focus=f.viewport.scrollLeft;f.advance(3000);assert.equal(f.viewport.scrollLeft,focus);
 f.root.fire('focusout');f.advance(1000);assert.ok(f.viewport.scrollLeft>focus);
 f.doc.hidden=true;f.doc.fire('visibilitychange');const hidden=f.viewport.scrollLeft;f.advance(2000);assert.equal(f.viewport.scrollLeft,hidden);
 f.doc.hidden=false;f.doc.fire('visibilitychange');f.show(false);f.advance(2000);assert.equal(f.viewport.scrollLeft,hidden);
 f.show(true);f.advance(1000);assert.ok(f.viewport.scrollLeft>hidden);
});
test('manual navigation, explicit play/pause, touch and double click',()=>{
 const f=fixture();f.show(true);f.nodes.next.fire('click');const next=f.viewport.scrollLeft;assert.ok(next>300);f.advance(5000);assert.equal(f.viewport.scrollLeft,next);
 f.nodes.prev.fire('click');assert.equal(f.viewport.scrollLeft,0);
 f.nodes.toggle.fire('click');f.advance(1000);assert.ok(f.viewport.scrollLeft>35);
 f.nodes.toggle.fire('click');const paused=f.viewport.scrollLeft;f.advance(5000);assert.equal(f.viewport.scrollLeft,paused);
 f.nodes.toggle.fire('click');f.nodes.toggle.fire('click');assert.equal(f.frames.size,0);
 f.nodes.toggle.fire('click');f.advance(1000);f.viewport.fire('pointerdown',{pointerType:'touch'});const touch=f.viewport.scrollLeft;f.advance(5000);assert.equal(f.viewport.scrollLeft,touch);
});
test('reduced motion, manager motion setting and one product do not clone or animate',()=>{
 for(const opts of [{reduced:true},{motion:false},{count:1}]){
  const f=fixture(opts);f.show(true);f.advance(10000);assert.equal(f.viewport.scrollLeft,0);assert.equal(f.frames.size,0);assert.equal(f.copy(),null);
 }
 const f=fixture({reduced:true});f.show(true);f.nodes.next.fire('click');assert.equal(f.viewport.scrollLeft,350);
});
test('resizing and reduced-motion changes never create additional copies or animation loops',()=>{
 const f=fixture();f.show(true);f.advance(5000);const original=f.copy();
 f.viewport.clientWidth=1600;f.resize();assert.equal(f.copy(),original);f.advance(1000);assert.equal(f.frames.size,1);
 f.preference.matches=true;f.preference.fire('change');assert.equal(f.copy(),null);assert.equal(f.frames.size,0);
 f.preference.matches=false;f.preference.fire('change');assert.ok(f.copy());assert.equal(f.frames.size,0);
 f.nodes.toggle.fire('click');f.advance(1000);assert.equal(f.frames.size,1);
});

test('hover on stationary controls cannot flip the pause action before clicking',()=>{
 const f=fixture();f.show(true);f.advance(1000);
 assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Pause');
 const start=f.viewport.scrollLeft;
 f.root.fire('pointerenter',{pointerType:'mouse',target:f.nodes.toggle});
 f.root.fire('focusin',{target:f.nodes.toggle});
 f.advance(1000);assert.ok(f.viewport.scrollLeft>start);
 f.nodes.toggle.fire('click');const paused=f.viewport.scrollLeft;
 assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Play');
 assert.equal(f.root.dataset.newsPlayback,'paused');
 f.advance(5000);assert.equal(f.viewport.scrollLeft,paused);
 f.nodes.toggle.fire('click');
 assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Pause');
 assert.equal(f.root.dataset.newsPlayback,'playing');
 f.advance(1000);assert.ok(f.viewport.scrollLeft>paused);
});
test('temporary hover and keyboard focus do not override the explicit pause choice',()=>{
 const f=fixture();f.show(true);f.advance(1000);
 f.viewport.fire('pointerenter',{pointerType:'mouse'});
 f.root.fire('focusin',{target:f.cards[0]});
 assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Pause');
 f.nodes.toggle.fire('click');const paused=f.viewport.scrollLeft;
 assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Play');
 f.viewport.fire('pointerleave');
 f.root.fire('focusout',{relatedTarget:f.nodes.toggle});
 f.root.fire('focusin',{target:f.nodes.toggle});
 f.show(false);f.show(true);f.resize();
 f.advance(5000);assert.equal(f.viewport.scrollLeft,paused);
 assert.equal(f.frames.size,0);
 f.nodes.toggle.fire('click');f.advance(1000);
 assert.ok(f.viewport.scrollLeft>paused);
 assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Pause');
});
test('rapid repeated clicks preserve the original direction, position and a single frame loop',()=>{
 const f=fixture();f.show(true);f.advance(2000);const pos=f.viewport.scrollLeft;
 for(let i=0;i<20;i++)f.nodes.toggle.fire('click');
 assert.equal(f.frames.size,1);
 assert.ok(Math.abs(f.viewport.scrollLeft-pos)<.00001);
 f.advance(1000);assert.ok(f.viewport.scrollLeft>pos);
 f.nodes.toggle.fire('click');
 assert.equal(f.frames.size,0);assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Play');
});
test('explicit resume from a temporarily hovered rail starts immediately and the next click stops',()=>{
 const f=fixture();f.show(true);f.advance(1000);f.viewport.fire('pointerenter',{pointerType:'mouse'});
 f.nodes.toggle.fire('click');assert.equal(f.nodes.toggle.attrs.get('aria-label'),'Play');
 f.nodes.toggle.fire('click');const resumed=f.viewport.scrollLeft;
 f.advance(1000);assert.ok(f.viewport.scrollLeft>resumed);
 f.nodes.toggle.fire('click');const paused=f.viewport.scrollLeft;
 f.advance(5000);assert.equal(f.viewport.scrollLeft,paused);
});
