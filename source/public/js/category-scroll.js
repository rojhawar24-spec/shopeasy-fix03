(()=>{'use strict';
// HOME CATEGORY RAIL START
// Native scroll with physical left/right controls; the category order follows
// the document direction. No automatic movement or duplicate category links.
function setupHomeCategoryRail(rail){
  const section=rail.closest('.home-category-section');
  const controls=section?.querySelector('[data-home-category-controls]');
  const left=controls?.querySelector('[data-home-category-left]');
  const right=controls?.querySelector('[data-home-category-right]');
  if(!section||!controls||!left||!right)return;
  const entries=[...rail.querySelectorAll('.home-category-entry')];
  if(entries.length<2)return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const rtl=()=>getComputedStyle(rail).direction==='rtl';
  const bounds=()=>{const overflow=Math.max(0,rail.scrollWidth-rail.clientWidth);return rtl()?{min:-overflow,max:0,overflow}:{min:0,max:overflow,overflow};};
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const isDisabled=button=>button.getAttribute('aria-disabled')==='true';
  const setDisabled=(button,value)=>button.setAttribute('aria-disabled',String(value));
  let queued=false;
  function update(){
    queued=false;
    const {min,max,overflow}=bounds();
    const available=overflow>2;
    if(!available&&controls.contains(document.activeElement))section.querySelector('.home-category-all')?.focus();
    controls.hidden=!available;
    rail.tabIndex=available?0:-1;
    const x=clamp(rail.scrollLeft,min,max);
    setDisabled(left,!available||x<=min+2);
    setDisabled(right,!available||x>=max-2);
    rail.setAttribute('data-category-ready','');
  }
  function schedule(){if(!queued){queued=true;window.requestAnimationFrame(update);}}
  function scrollTo(target){
    const {min,max}=bounds();
    rail.scrollTo({left:clamp(target,min,max),behavior:motion.matches||document.body?.dataset.motion==='off'?'auto':'smooth'});
  }
  function move(direction){
    if(isDisabled(direction<0?left:right))return;
    const stride=Math.abs(entries[1].getBoundingClientRect().left-entries[0].getBoundingClientRect().left);
    if(!Number.isFinite(stride)||stride<=0)return;
    const page=stride*Math.max(1,Math.floor((rail.clientWidth+1)/stride)-1);
    scrollTo(rail.scrollLeft+direction*page);
  }
  left.addEventListener('click',()=>move(-1));
  right.addEventListener('click',()=>move(1));
  rail.addEventListener('keydown',event=>{
    if(event.target!==rail||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();move(event.key==='ArrowLeft'?-1:1);
    }else if(event.key==='Home'||event.key==='End'){
      event.preventDefault();const {min,max}=bounds();
      const first=rtl()?max:min,last=rtl()?min:max;
      scrollTo(event.key==='Home'?first:last);
    }
  });
  rail.addEventListener('scroll',schedule,{passive:true});
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(schedule);observer.observe(rail);
    for(const entry of entries)observer.observe(entry);
  }else window.addEventListener('resize',schedule,{passive:true});
  update();
}
for(const rail of document.querySelectorAll('[data-home-category-rail]'))setupHomeCategoryRail(rail);
// HOME CATEGORY RAIL END
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const lang=document.documentElement.lang.split('-')[0];
const labels={nl:['Scroll naar links','Scroll naar rechts'],fr:['Défiler à gauche','Défiler à droite'],ckb:['بۆ چەپ','بۆ ڕاست'],ar:['التمرير لليسار','التمرير لليمين'],kmr:['بەرەڤ چەپێ','بەرەڤ راستێ'],en:['Scroll left','Scroll right']}[lang]||['Scroll left','Scroll right'];
for(const rail of document.querySelectorAll('.shop-category-rail>.chips,.home-product-rail')){
  const heading=rail.closest('.home-category-section')?.querySelector('.home-category-heading')||rail.closest('#featured')?.querySelector('.section-head')||rail.closest('.shop-category-toolbar');
  if(!heading)continue;
  const controls=document.createElement('div');controls.className='category-scroll-controls';controls.hidden=true;
  const buttons=[-1,1].map((direction,i)=>{
    const b=document.createElement('button');b.type='button';b.className='category-scroll-arrow';b.setAttribute('aria-label',labels[i]);
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),icon=document.createElementNS(ns,'path');
    for(const [name,value] of Object.entries({viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,value);
    icon.setAttribute('d',direction<0?'m15 6-6 6 6 6':'m9 6 6 6-6 6');svg.append(icon);b.append(svg);
    b.addEventListener('click',()=>rail.scrollBy({left:direction*Math.max(120,rail.clientWidth*.8),behavior:reduced.matches?'auto':'smooth'}));controls.append(b);return b;
  });
  heading.append(controls);let queued=false;
  const update=()=>{queued=false;const overflow=Math.max(0,rail.scrollWidth-rail.clientWidth);controls.hidden=overflow<3;const rtl=getComputedStyle(rail).direction==='rtl';const x=rail.scrollLeft;const min=rtl?-overflow:0,max=rtl?0:overflow;buttons[0].disabled=x<=min+2;buttons[1].disabled=x>=max-2;};
  const schedule=()=>{if(!queued){queued=true;requestAnimationFrame(update)}};
  rail.addEventListener('scroll',schedule,{passive:true});
  if(window.ResizeObserver){const observer=new ResizeObserver(schedule);observer.observe(rail);for(const child of rail.children)observer.observe(child)}else window.addEventListener('resize',schedule,{passive:true});
  update();
}
})();