import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('../public/js/home-spotlight.js',import.meta.url),'utf8');

function fixture({reduced=false,interval=7000,length=3}={}){
  class Element {
    constructor(dataset={}){this.dataset=dataset;this.hidden=false;this.attrs=new Map();this.listeners={};this.textContent='';this.value=0;}
    addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
    fire(name,props={}){for(const fn of this.listeners[name]||[])fn({target:this,relatedTarget:null,...props});}
    setAttribute(k,v){this.attrs.set(k,v);}
    removeAttribute(k){this.attrs.delete(k);}
    toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k);}
    matches(){return !!this.keyboard;}
    querySelector(){return this.image;}
  }
  const slides=Array.from({length},(_,i)=>{const s=new Element({spotlightTitle:'Photo '+i});s.hidden=i!==0;s.image={loading:'lazy'};return s;});
  const dots=slides.map(()=>new Element());if(dots[0])dots[0].setAttribute('aria-current','true');
  const root=new Element({interval:String(interval),pauseLabel:'Pause',playLabel:'Play',countLabel:'Photo',ofLabel:'of',runningLabel:'Running',pausedLabel:'Paused',hoverLabel:'Browsing',manualLabel:'Manual'});
  const el=Object.fromEntries(['controls','count','live','prev','next','toggle','pause-icon','play-icon','progress','status'].map(k=>[k,new Element()]));
  if(interval===0)el.toggle=null;
  root.querySelector=s=>el[s.slice('[data-spotlight-'.length,-1)]||null;
  root.querySelectorAll=s=>s.includes('slide')?slides:dots;
  root.contains=e=>e===root||Object.values(el).includes(e)&&e!==null||slides.includes(e)||dots.includes(e);
  const doc=new Element();doc.hidden=false;doc.querySelector=()=>root;
  const motion=new Element();motion.matches=reduced;
  let clock=0,id=0;const timers=new Map();
  function add(fn,ms,repeat=false){const key=++id;timers.set(key,{fn,at:clock+ms,ms,repeat});return key;}
  function advance(ms){const end=clock+ms;while(true){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;const [k,t]=next;clock=t.at;if(t.repeat)t.at+=t.ms;else timers.delete(k);t.fn();}clock=end;}
  const win={matchMedia:()=>motion,setTimeout:add,clearTimeout:i=>timers.delete(i),setInterval:(fn,ms)=>add(fn,ms,true),clearInterval:i=>timers.delete(i)};
  runInNewContext(script,{document:doc,window:win,performance:{now:()=>clock}});
  return {root,slides,dots,el,doc,motion,advance,index:()=>slides.findIndex(s=>!s.hidden),count:()=>slides.filter(s=>!s.hidden).length};
}
test('real carousel script advances at 7 seconds, wraps and keeps exactly one active slide',()=>{
 const f=fixture();assert.equal(f.index(),0);f.advance(6999);assert.equal(f.index(),0);f.advance(1);assert.equal(f.index(),1);assert.equal(f.count(),1);f.advance(14000);assert.equal(f.index(),0);assert.equal(f.el.count.textContent,'01 / 03');
});
test('hover suspends and leaving resumes from remaining time; Play works while hovered',()=>{
 const f=fixture();f.advance(3000);f.root.fire('mouseenter');assert.equal(f.root.dataset.playback,'paused');f.advance(10000);assert.equal(f.index(),0);f.root.fire('mouseleave');f.advance(3999);assert.equal(f.index(),0);f.advance(1);assert.equal(f.index(),1);
 f.root.fire('mouseenter');assert.equal(f.el.toggle.attrs.get('aria-label'),'Play');f.el.toggle.fire('click');f.advance(7000);assert.equal(f.index(),2);
});
test('manual next, previous and dot selection never permanently disable auto rotation',()=>{
 const f=fixture();f.el.next.fire('click');assert.equal(f.index(),1);f.advance(7000);assert.equal(f.index(),2);f.el.prev.fire('click');assert.equal(f.index(),1);f.dots[0].fire('click');assert.equal(f.index(),0);f.advance(7000);assert.equal(f.index(),1);
});
test('explicit pause remains paused until play; double click creates no duplicate timers',()=>{
 const f=fixture();f.advance(2000);f.el.toggle.fire('click');f.advance(18000);assert.equal(f.index(),0);f.el.toggle.fire('click');f.el.toggle.fire('click');f.advance(10000);assert.equal(f.index(),0);f.el.toggle.fire('click');f.advance(5000);assert.equal(f.index(),1);assert.equal(f.count(),1);
});
test('keyboard focus and inactive tabs suspend then resume; reduced motion and manual mode start paused',()=>{
 const f=fixture();f.root.fire('focusin',{target:f.slides[0]});f.advance(10000);assert.equal(f.index(),0);f.root.fire('focusout');f.advance(7000);assert.equal(f.index(),1);f.doc.hidden=true;f.doc.fire('visibilitychange');f.advance(20000);assert.equal(f.index(),1);f.doc.hidden=false;f.doc.fire('visibilitychange');f.advance(7000);assert.equal(f.index(),2);
 const r=fixture({reduced:true});r.advance(30000);assert.equal(r.index(),0);r.el.toggle.fire('click');r.advance(7000);assert.equal(r.index(),1);
 const m=fixture({interval:0});m.advance(30000);assert.equal(m.index(),0);m.el.next.fire('click');assert.equal(m.index(),1);
});
test('one slide or no slides exits safely',()=>{for(const length of [0,1]){const f=fixture({length});f.advance(10000);assert.equal(f.count(),length);}});
