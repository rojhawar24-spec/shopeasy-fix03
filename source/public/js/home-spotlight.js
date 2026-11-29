(()=>{'use strict';
const root=document.querySelector('[data-spotlight]');
if(!root)return;
const slides=[...root.querySelectorAll('[data-spotlight-slide]')];
const q=selector=>root.querySelector(selector);
const controls=q('[data-spotlight-controls]');
if(slides.length<2||!controls)return;
const dots=[...root.querySelectorAll('[data-spotlight-go]')],count=q('[data-spotlight-count]'),live=q('[data-spotlight-live]');
const prev=q('[data-spotlight-prev]'),next=q('[data-spotlight-next]'),toggle=q('[data-spotlight-toggle]');
const pauseIcon=q('[data-spotlight-pause-icon]'),playIcon=q('[data-spotlight-play-icon]'),progress=q('[data-spotlight-progress]'),status=q('[data-spotlight-status]');
if(!prev||!next||dots.length!==slides.length)return;
const interval=Number(root.dataset.interval);
const auto=[5000,7000,8000,10000,15000,20000].includes(interval)&&!!toggle;
const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
let index=0, timer=null, ticker=null, startedAt=0, remaining=interval;
let enabled=auto&&!motion.matches, hovered=false, focused=false, override=false;
const now=()=>performance.now();
const blocked=()=>document.hidden||(!override&&(hovered||focused));
const running=()=>auto&&enabled&&!blocked();
function stopClock(){
  if(timer!==null){
    remaining=Math.max(0,remaining-(now()-startedAt));
    window.clearTimeout(timer);timer=null;
  }
  if(ticker!==null){window.clearInterval(ticker);ticker=null;}
}
function drawProgress(){
  if(progress)progress.value=Math.max(0,Math.min(interval,interval-remaining+(timer!==null?now()-startedAt:0)));
}
function sync(){
  const active=running();
  // Make both transient suspension and explicit pause discoverable. Explicit
  // Play overrides hover/focus until the next interaction, not page visibility.
  if(toggle){
    const label=active?root.dataset.pauseLabel:root.dataset.playLabel;
    toggle.setAttribute('aria-label',label);
    toggle.title=label;
    pauseIcon?.toggleAttribute('hidden',!active);
    playIcon?.toggleAttribute('hidden',active);
  }
  if(status)status.textContent=!auto?root.dataset.manualLabel:active?root.dataset.runningLabel:enabled&&blocked()?root.dataset.hoverLabel:root.dataset.pausedLabel;
  root.dataset.playback=active?'playing':'paused';
  drawProgress();
}
function preload(){
  const image=slides[(index+1)%slides.length].querySelector('img');
  if(image)image.loading='eager';
}
function schedule(){
  stopClock();
  if(running()){
    startedAt=now();
    timer=window.setTimeout(()=>{
      timer=null;
      remaining=interval;
      show(index+1,false);
    },Math.max(1,remaining));
    if(progress)ticker=window.setInterval(drawProgress,100);
  }
  sync();
}
function show(target,manual){
  stopClock();
  const wanted=(target+slides.length)%slides.length;
  slides[index].hidden=true;
  dots[index].removeAttribute('aria-current');
  index=wanted;
  slides[index].hidden=false;
  dots[index].setAttribute('aria-current','true');
  if(count)count.textContent=String(index+1).padStart(2,'0')+' / '+String(slides.length).padStart(2,'0');
  if(manual){
    // Navigation does not permanently disable automatic rotation.
    override=false;
    if(live)live.textContent=root.dataset.countLabel+' '+(index+1)+' '+root.dataset.ofLabel+' '+slides.length+': '+slides[index].dataset.spotlightTitle;
  }
  remaining=interval;
  preload();
  schedule();
}
prev.addEventListener('click',()=>show(index-1,true));
next.addEventListener('click',()=>show(index+1,true));
dots.forEach((dot,i)=>dot.addEventListener('click',()=>show(i,true)));
toggle?.addEventListener('click',()=>{
  if(running()){enabled=false;override=false;}
  else{enabled=true;override=true;if(remaining<=0)remaining=interval;}
  schedule();
});
root.addEventListener('mouseenter',()=>{hovered=true;override=false;schedule();});
root.addEventListener('mouseleave',()=>{hovered=false;override=false;schedule();});
root.addEventListener('focusin',event=>{
  // A mouse/touch click on stable controls must not leave the carousel stuck.
  // Keyboard navigation and focused product links still suspend rotation.
  if(event.target===toggle)return;
  focused=event.target.matches(':focus-visible')||slides.includes(event.target);
  override=false;
  schedule();
});
root.addEventListener('focusout',event=>{
  if(!root.contains(event.relatedTarget)){focused=false;override=false;schedule();}
});
root.addEventListener('keydown',event=>{
  if(event.key!=='Tab'&&event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
  focused=true;override=false;schedule();
});
document.addEventListener('visibilitychange',schedule);
motion.addEventListener?.('change',event=>{
  if(event.matches){enabled=false;override=false;schedule();}
});
controls.hidden=false;
if(toggle)toggle.hidden=false;
if(progress)progress.hidden=false;
preload();
schedule();
})();
