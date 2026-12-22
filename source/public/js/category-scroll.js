(()=>{'use strict';
// HOME CATEGORY RAIL START
// Only the homepage category browser is enhanced by this code.
function setupHomeCategoryRail(rail){
  const section=rail.closest('.home-category-section');
  const controls=section?.querySelector('[data-home-category-controls]');
  const left=controls?.querySelector('[data-home-category-left]');
  const right=controls?.querySelector('[data-home-category-right]');
  const progress=section?.querySelector('[data-home-category-progress]');
  if(!section||!controls||!left||!right)return;
  const entries=[...rail.querySelectorAll('.home-category-entry')];
  if(entries.length<2)return;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const rtl=()=>getComputedStyle(rail).direction==='rtl';
  const bounds=()=>{const overflow=Math.max(0,rail.scrollWidth-rail.clientWidth);return rtl()?{min:-overflow,max:0,overflow}:{min:0,max:overflow,overflow};};
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const isDisabled=button=>button.getAttribute('aria-disabled')==='true';
  const setDisabled=(button,value)=>button.setAttribute('aria-disabled',String(value));
  let queued=false,drag=null,suppressClick=false,target=null;
  function update(){
    queued=false;
    const {min,max,overflow}=bounds();
    const available=overflow>2;
    if(!available&&controls.contains(document.activeElement))section.querySelector('.home-category-all')?.focus();
    controls.hidden=!available;
    rail.tabIndex=available?0:-1;
    const x=clamp(rail.scrollLeft,min,max);
    if(target!==null&&Math.abs(x-target)<=2)target=null;
    setDisabled(left,!available||x<=min+2);
    setDisabled(right,!available||x>=max-2);
    if(progress){
      progress.hidden=!available;
      progress.max=100;
      progress.value=rail.scrollWidth>0?Math.min(100,100*(Math.abs(x)+rail.clientWidth)/rail.scrollWidth):100;
    }
    rail.setAttribute('data-category-ready','');
  }
  function schedule(){if(!queued){queued=true;window.requestAnimationFrame(update);}}
  function scrollTo(value,instant=false){
    const {min,max}=bounds(),destination=clamp(value,min,max);
    const behavior=instant||motion.matches||document.body?.dataset.motion==='off'?'auto':'smooth';
    target=behavior==='smooth'?destination:null;
    rail.scrollTo({left:destination,behavior});
  }
  function move(direction){
    if(isDisabled(direction<0?left:right))return;
    const step=Math.abs(entries[1].getBoundingClientRect().left-entries[0].getBoundingClientRect().left);
    if(!Number.isFinite(step)||step<=0)return;
    const page=step*Math.max(1,Math.floor((rail.clientWidth+1)/step)-1);
    scrollTo((target??rail.scrollLeft)+direction*page);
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
  // Touch and trackpad keep native scrolling. Mouse drag starts only after
  // a deliberate horizontal gesture; an ordinary click still opens its category.
  rail.addEventListener('pointerdown',event=>{
    suppressClick=false;target=null;
    if(event.pointerType!=='mouse'||event.button!==0||event.isPrimary===false||bounds().overflow<=2)return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,start:rail.scrollLeft,moving:false};
  });
  rail.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    if(event.buttons===0){finishDrag(event);return;}
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.moving){
      if(Math.abs(dy)>7&&Math.abs(dy)>Math.abs(dx)){drag=null;return;}
      if(Math.abs(dx)<7||Math.abs(dx)<Math.abs(dy))return;
      drag.moving=true;
      rail.setAttribute('data-category-dragging','');
      rail.setPointerCapture?.(event.pointerId);
      scrollTo(rail.scrollLeft,true);
    }
    event.preventDefault();
    scrollTo(drag.start-dx,true);
  },{passive:false});
  function finishDrag(event){
    if(!drag||event.pointerId!==drag.id)return;
    const wasMoving=drag.moving;drag=null;
    if(!wasMoving)return;
    suppressClick=true;
    rail.removeAttribute('data-category-dragging');
    if(rail.hasPointerCapture?.(event.pointerId))rail.releasePointerCapture(event.pointerId);
    schedule();
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])rail.addEventListener(name,finishDrag);
  rail.addEventListener('pointerleave',()=>{if(drag&&!drag.moving)drag=null;});
  rail.addEventListener('dragstart',event=>event.preventDefault());
  rail.addEventListener('click',event=>{
    if(!suppressClick||event.detail===0)return;
    suppressClick=false;event.preventDefault();event.stopPropagation();
  },true);
  rail.addEventListener('wheel',()=>{target=null;},{passive:true});
  rail.addEventListener('scrollend',()=>{target=null;schedule();});
  rail.addEventListener('scroll',schedule,{passive:true});
  const resize=()=>{target=null;schedule();};
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(resize);observer.observe(rail);
    for(const entry of entries)observer.observe(entry);
  }else window.addEventListener('resize',resize,{passive:true});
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