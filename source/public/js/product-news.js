(()=>{'use strict';
const root=document.querySelector('[data-product-news]');
if(!root)return;
const q=s=>root.querySelector(s),viewport=q('[data-news-viewport]'),controls=q('[data-news-controls]'),prev=q('[data-news-prev]'),next=q('[data-news-next]'),toggle=q('[data-news-toggle]');
const cards=[...root.querySelectorAll('[data-news-card]')];
if(!viewport||!controls||!prev||!next||cards.length<2)return;
const pauseIcon=q('[data-news-pause-icon]'),playIcon=q('[data-news-play-icon]');
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
const motion=root.dataset.motion==='on'&&!!toggle;
const speed=42; // CSS pixels per second, independent of display refresh rate.
let active=motion&&!reduced.matches,hovered=false,focused=false,visible=typeof IntersectionObserver!=='function',override=false;
let frame=null,last=null,position=0,direction=1;
const max=()=>Math.max(0,viewport.scrollWidth-viewport.clientWidth);
const canRun=()=>motion&&active&&!reduced.matches&&visible&&!document.hidden&&max()>2&&(override||(!hovered&&!focused));
function stop(){
  if(frame!==null){cancelAnimationFrame(frame);frame=null;}
  last=null;
}
function sync(){
  const overflow=max()>2;
  controls.hidden=!overflow;
  if(toggle){
    toggle.hidden=reduced.matches;
    const running=active&&(override||(!hovered&&!focused));
    const label=running?root.dataset.pauseLabel:root.dataset.playLabel;
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
    pauseIcon?.toggleAttribute('hidden',!running);
    playIcon?.toggleAttribute('hidden',running);
  }
  root.dataset.newsPlayback=canRun()?'playing':'paused';
}
function tick(time){
  frame=null;
  if(!canRun()){last=null;sync();return;}
  if(last!==null){
    const limit=max();
    position=Math.max(0,Math.min(limit,position+direction*speed*Math.min(time-last,64)/1000));
    if(position>=limit){direction=-1;position=limit;}
    else if(position<=0){direction=1;position=0;}
    viewport.scrollLeft=position;
  }
  last=time;
  frame=requestAnimationFrame(tick);
}
function schedule(){
  sync();
  if(!canRun()){stop();return;}
  if(frame!==null)return;
  position=Math.min(max(),Math.max(0,viewport.scrollLeft));
  if(position>=max()-1)direction=-1;
  else if(position<=1)direction=1;
  last=null;frame=requestAnimationFrame(tick);
}
function suspendForManual(){
  active=false;override=false;stop();sync();
}
function move(step){
  suspendForManual();
  const current=viewport.scrollLeft,edge=viewport.getBoundingClientRect().left,limit=max();
  const positions=[0,...cards.map(card=>Math.max(0,Math.min(limit,card.getBoundingClientRect().left-edge+current))),limit].sort((a,b)=>a-b);
  const target=step>0?(positions.find(n=>n>current+3)??0):([...positions].reverse().find(n=>n<current-3)??limit);
  viewport.scrollTo({left:target,behavior:reduced.matches?'auto':'smooth'});
}
prev.addEventListener('click',()=>move(-1));
next.addEventListener('click',()=>move(1));
toggle?.addEventListener('click',()=>{
  if(active&&(override||(!hovered&&!focused))){active=false;override=false;}
  else{active=true;override=true;}
  schedule();
});
root.addEventListener('pointerenter',event=>{if(event.pointerType==='touch')return;hovered=true;override=false;schedule();});
root.addEventListener('pointerleave',()=>{hovered=false;override=false;schedule();});
root.addEventListener('focusin',event=>{if(event.target===toggle)return;focused=true;override=false;schedule();});
root.addEventListener('focusout',event=>{if(!root.contains(event.relatedTarget)){focused=false;override=false;schedule();}});
viewport.addEventListener('pointerdown',event=>{if(event.pointerType==='touch'||event.pointerType==='pen')suspendForManual();},{passive:true});
viewport.addEventListener('wheel',event=>{if(Math.abs(event.deltaX)>Math.abs(event.deltaY)||event.shiftKey)suspendForManual();},{passive:true});
document.addEventListener('visibilitychange',schedule);
const motionChanged=()=>{if(reduced.matches){active=false;override=false;}schedule();};
if(reduced.addEventListener)reduced.addEventListener('change',motionChanged);else reduced.addListener?.(motionChanged);
if(typeof IntersectionObserver==='function')new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);schedule();},{threshold:.1}).observe(viewport);
const resize=()=>{stop();schedule();};
if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(viewport);else window.addEventListener('resize',resize);
root.setAttribute('data-news-ready','');schedule();
})();
