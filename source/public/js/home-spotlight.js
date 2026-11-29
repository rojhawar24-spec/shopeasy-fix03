(()=>{'use strict';
const root=document.querySelector('[data-spotlight]');
if(!root)return;
const slides=[...root.querySelectorAll('[data-spotlight-slide]')];
const controls=root.querySelector('[data-spotlight-controls]');
if(slides.length<2||!controls)return;
const dots=[...root.querySelectorAll('[data-spotlight-go]')],count=root.querySelector('[data-spotlight-count]'),live=root.querySelector('[data-spotlight-live]');
const prev=root.querySelector('[data-spotlight-prev]'),next=root.querySelector('[data-spotlight-next]'),toggle=root.querySelector('[data-spotlight-toggle]');
const pauseIcon=root.querySelector('[data-spotlight-pause-icon]'),playIcon=root.querySelector('[data-spotlight-play-icon]');
if(!prev||!next||dots.length!==slides.length)return;
const interval=Number(root.dataset.interval);
const auto=[5000,8000,10000,15000,20000].includes(interval)&&!!toggle;
const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
let index=0,timer=null,paused=!auto||motion.matches,hovered=false,focusBlocked=false,inView=true;
const clear=()=>{if(timer!==null){window.clearTimeout(timer);timer=null;}};
const syncToggle=()=>{
  if(!toggle)return;
  toggle.setAttribute('aria-label',paused?root.dataset.playLabel:root.dataset.pauseLabel);
  toggle.title=paused?root.dataset.playLabel:root.dataset.pauseLabel;
  if(pauseIcon)pauseIcon.hidden=paused;
  if(playIcon)playIcon.hidden=!paused;
};
const preload=()=>{const image=slides[(index+1)%slides.length].querySelector('img');if(image)image.loading='eager';};
const schedule=()=>{clear();if(auto&&!paused&&!hovered&&!focusBlocked&&inView&&!document.hidden)timer=window.setTimeout(()=>{timer=null;show(index+1,false);},interval);};
function show(target,manual){
  if(manual){paused=true;focusBlocked=false;syncToggle();}
  const wanted=(target+slides.length)%slides.length;
  slides[index].hidden=true;dots[index].removeAttribute('aria-current');
  index=wanted;slides[index].hidden=false;dots[index].setAttribute('aria-current','true');
  if(count)count.textContent=String(index+1).padStart(2,'0')+' / '+String(slides.length).padStart(2,'0');
  if(manual&&live)live.textContent=root.dataset.countLabel+' '+(index+1)+' '+root.dataset.ofLabel+' '+slides.length+': '+slides[index].dataset.spotlightTitle;
  preload();schedule();
}
prev.addEventListener('click',()=>show(index-1,true));
next.addEventListener('click',()=>show(index+1,true));
dots.forEach((dot,i)=>dot.addEventListener('click',()=>show(i,true)));
toggle?.addEventListener('click',()=>{paused=!paused;focusBlocked=false;syncToggle();schedule();});
root.addEventListener('mouseenter',()=>{hovered=true;clear();});
root.addEventListener('mouseleave',()=>{hovered=false;schedule();});
root.addEventListener('focusin',event=>{
  if(event.target===toggle){focusBlocked=true;clear();return;}
  paused=true;focusBlocked=false;syncToggle();clear();
});
root.addEventListener('focusout',event=>{
  if(!root.contains(event.relatedTarget)){if(focusBlocked){paused=true;syncToggle();}focusBlocked=false;schedule();}
});
document.addEventListener('visibilitychange',schedule);
motion.addEventListener?.('change',event=>{if(event.matches){paused=true;syncToggle();clear();}});
if('IntersectionObserver' in window)new IntersectionObserver(entries=>{inView=entries[0]?.isIntersecting===true;schedule();},{threshold:.2}).observe(root);
controls.hidden=false;syncToggle();preload();schedule();
})();
