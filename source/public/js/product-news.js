(()=>{'use strict';
const root=document.querySelector('[data-product-news]');
if(!root)return;
const q=s=>root.querySelector(s),viewport=q('[data-news-viewport]'),track=q('[data-news-track]'),group=q('[data-news-group]'),controls=q('[data-news-controls]'),prev=q('[data-news-prev]'),next=q('[data-news-next]'),toggle=q('[data-news-toggle]');
const cards=group?[...group.querySelectorAll('[data-news-card]')]:[];
if(!viewport||!track||!group||!controls||!prev||!next||cards.length<2)return;
const pauseIcon=q('[data-news-pause-icon]'),playIcon=q('[data-news-play-icon]');
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
const motion=root.dataset.motion==='on'&&!!toggle;
const speed=42; // CSS pixels per second; positive scroll = cards move left.
let active=motion&&!reduced.matches,hovered=false,focused=false,visible=typeof IntersectionObserver!=='function',override=false;
let frame=null,last=null,position=0,period=0,copy=null;
const max=()=>Math.max(0,viewport.scrollWidth-viewport.clientWidth);
const wrap=value=>period>0?((value%period)+period)%period:Math.max(0,Math.min(max(),value));
const canRun=()=>motion&&active&&!reduced.matches&&visible&&!document.hidden&&period>0&&(override||(!hovered&&!focused));
function stop(){
  if(frame!==null){cancelAnimationFrame(frame);frame=null;}
  last=null;
}
function buildLoop(){
  const wanted=motion&&!reduced.matches;
  const previousPeriod=period,previousPosition=viewport.scrollLeft;
  if(wanted&&!copy){
    // One visual copy is sufficient: the original group is never narrower
    // than its viewport. Only the original group is exposed to keyboard/AT.
    copy=group.cloneNode(true);
    copy.removeAttribute('data-news-group');
    copy.setAttribute('data-news-visual-copy','');
    copy.setAttribute('aria-hidden','true');
    for(const card of copy.querySelectorAll('[data-news-card]'))card.tabIndex=-1;
    copy.addEventListener('mousedown',event=>{
      if(event.button===0&&event.target.closest('a'))event.preventDefault();
    });
    track.appendChild(copy);
  }else if(!wanted&&copy){
    copy.remove();copy=null;
  }
  period=copy?copy.getBoundingClientRect().left-group.getBoundingClientRect().left:0;
  if(!Number.isFinite(period)||period<=0||max()+1<period){
    period=0;
    if(copy){copy.remove();copy=null;}
  }
  if(period&&previousPeriod)viewport.scrollLeft=wrap(previousPosition);
  else viewport.scrollLeft=Math.max(0,Math.min(max(),previousPosition));
}
function sync(){
  const available=period>0||max()>2;
  if(!available&&controls.contains(document.activeElement))root.querySelector('.product-discovery-all')?.focus();
  controls.hidden=!available;
  if(toggle){
    toggle.hidden=reduced.matches||period<=0;
    // The control represents the persistent autoplay choice, not a transient
    // hover, focus, visibility or animation-frame state.
    const running=active&&!reduced.matches;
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
    // Wrap into the pixel-identical next group without reversing or a gap.
    position=wrap(position+speed*Math.min(Math.max(0,time-last),64)/1000);
    viewport.scrollLeft=position;
  }
  last=time;frame=requestAnimationFrame(tick);
}
function schedule(){
  sync();
  if(!canRun()){stop();return;}
  if(frame!==null)return;
  position=wrap(viewport.scrollLeft);
  viewport.scrollLeft=position;
  last=null;frame=requestAnimationFrame(tick);
}
function suspendForManual(){
  active=false;override=false;stop();sync();
}
function move(step){
  suspendForManual();
  let current=viewport.scrollLeft;
  if(period){
    current=wrap(current);
    if(step<0&&current<=3)current=period;
    viewport.scrollLeft=current;
  }
  const edge=viewport.getBoundingClientRect().left,limit=max();
  const positions=[0,...[...track.querySelectorAll('[data-news-card]')].map(card=>Math.max(0,Math.min(limit,card.getBoundingClientRect().left-edge+current))),limit].sort((a,b)=>a-b);
  const target=step>0?(positions.find(n=>n>current+3)??0):([...positions].reverse().find(n=>n<current-3)??limit);
  viewport.scrollTo({left:target,behavior:reduced.matches?'auto':'smooth'});
}
prev.addEventListener('click',()=>move(-1));
next.addEventListener('click',()=>move(1));
toggle?.addEventListener('click',()=>{
  if(!motion||reduced.matches||period<=0)return;
  // Cancel an outstanding animation frame and any native smooth navigation
  // before making the explicit choice. Every click flips the choice once.
  stop();
  viewport.scrollTo({left:viewport.scrollLeft,behavior:'auto'});
  active=!active;
  override=active;
  schedule();
});
// Only hovering actual moving products suspends the rail temporarily.
// The stationary controls never change the action before a click.
viewport.addEventListener('pointerenter',event=>{if(event.pointerType==='touch')return;hovered=true;override=false;schedule();});
viewport.addEventListener('pointerleave',()=>{hovered=false;schedule();});
root.addEventListener('focusin',event=>{
  focused=viewport.contains(event.target);
  if(focused)override=false;
  schedule();
});
root.addEventListener('focusout',event=>{
  if(!viewport.contains(event.relatedTarget)){focused=false;schedule();}
});
viewport.addEventListener('pointerdown',event=>{if(event.pointerType==='touch'||event.pointerType==='pen')suspendForManual();},{passive:true});
viewport.addEventListener('wheel',event=>{if(Math.abs(event.deltaX)>Math.abs(event.deltaY)||event.shiftKey)suspendForManual();},{passive:true});
document.addEventListener('visibilitychange',schedule);
const motionChanged=()=>{stop();if(reduced.matches){active=false;override=false;}buildLoop();schedule();};
if(reduced.addEventListener)reduced.addEventListener('change',motionChanged);else reduced.addListener?.(motionChanged);
if(typeof IntersectionObserver==='function')new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting);schedule();},{threshold:.1}).observe(viewport);
const resize=()=>{stop();buildLoop();schedule();};
if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(viewport);else window.addEventListener('resize',resize);
buildLoop();root.setAttribute('data-news-ready','');schedule();
})();
