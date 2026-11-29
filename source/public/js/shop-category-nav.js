(()=>{'use strict';
// A separate shop-only controller; no homepage or product carousel changes.
function setup(root){
  const rail=root.querySelector('[data-shop-category-chips]');
  const left=root.querySelector('[data-shop-category-left]');
  const right=root.querySelector('[data-shop-category-right]');
  if(!rail||!left||!right)return;
  const chips=[...rail.querySelectorAll('.chip')];
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const rtl=()=>getComputedStyle(rail).direction==='rtl';
  const bounds=()=>{const overflow=Math.max(0,rail.scrollWidth-rail.clientWidth);return rtl()?{min:-overflow,max:0}:{min:0,max:overflow};};
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  let queued=false,target=null,drag=null,suppressClick=false;
  function setDisabled(button,value){button.setAttribute('aria-disabled',String(value));}
  function update(){
    queued=false;
    // Compare intrinsic content width with the entire available navigation width,
    // not the narrower viewport after arrows appear. This prevents oscillation.
    const overflow=rail.scrollWidth>root.clientWidth+2;
    root.dataset.overflow=String(overflow);
    if(!overflow&&(document.activeElement===left||document.activeElement===right)){
      (rail.querySelector('[aria-current="true"]')||chips[0])?.focus();
    }
    left.hidden=right.hidden=!overflow;
    rail.tabIndex=overflow?0:-1;
    const {min,max}=bounds(),x=clamp(rail.scrollLeft,min,max);
    if(target!==null&&Math.abs(target-x)<=2)target=null;
    setDisabled(left,!overflow||x<=min+2);
    setDisabled(right,!overflow||x>=max-2);
    root.setAttribute('data-shop-category-ready','');
  }
  function schedule(){if(!queued){queued=true;window.requestAnimationFrame(update);}}
  function scrollTo(value,instant=false){
    const {min,max}=bounds(),next=clamp(value,min,max);
    const behavior=instant||reduced.matches||document.body?.dataset.motion==='off'?'auto':'smooth';
    target=behavior==='smooth'?next:null;
    rail.scrollTo({left:next,behavior});
    schedule();
  }
  function move(direction){
    if((direction<0?left:right).getAttribute('aria-disabled')==='true')return;
    scrollTo((target??rail.scrollLeft)+direction*Math.max(120,rail.clientWidth*.78));
  }
  function reveal(chip,instant=true){
    if(!chip)return;
    const box=rail.getBoundingClientRect(),item=chip.getBoundingClientRect();
    let delta=0;
    if(item.left<box.left+3&&item.right>box.right-3)delta=0;
    else if(item.left<box.left+3)delta=item.left-box.left-3;
    else if(item.right>box.right-3)delta=item.right-box.right+3;
    if(Math.abs(delta)>1)scrollTo(rail.scrollLeft+delta,instant);
  }
  left.addEventListener('click',()=>move(-1));
  right.addEventListener('click',()=>move(1));
  rail.addEventListener('keydown',event=>{
    if(event.target!==rail||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    const {min,max}=bounds();
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();move(event.key==='ArrowLeft'?-1:1);
    }else if(event.key==='Home'||event.key==='End'){
      event.preventDefault();scrollTo(event.key==='Home'?(rtl()?max:min):(rtl()?min:max));
    }
  });
  rail.addEventListener('focusin',event=>{const chip=event.target.closest?.('.chip');if(chip)reveal(chip);});
  // Preserve native touch/trackpad scrolling and category link activation.
  rail.addEventListener('pointerdown',event=>{
    suppressClick=false;target=null;
    if(event.pointerType!=='mouse'||event.button!==0||event.isPrimary===false||root.dataset.overflow!=='true')return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,start:rail.scrollLeft,moving:false};
  });
  rail.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    if(event.buttons===0){finish(event);return;}
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.moving){
      if(Math.abs(dy)>7&&Math.abs(dy)>Math.abs(dx)){drag=null;return;}
      if(Math.abs(dx)<7||Math.abs(dx)<Math.abs(dy))return;
      drag.moving=true;root.setAttribute('data-dragging','');rail.setPointerCapture?.(event.pointerId);
    }
    event.preventDefault();scrollTo(drag.start-dx,true);
  },{passive:false});
  function finish(event){
    if(!drag||drag.id!==event.pointerId)return;
    const moving=drag.moving;drag=null;
    if(!moving)return;
    suppressClick=true;root.removeAttribute('data-dragging');
    if(rail.hasPointerCapture?.(event.pointerId))rail.releasePointerCapture(event.pointerId);
    schedule();
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])rail.addEventListener(name,finish);
  rail.addEventListener('pointerleave',()=>{if(drag&&!drag.moving)drag=null;});
  rail.addEventListener('dragstart',event=>event.preventDefault());
  rail.addEventListener('click',event=>{
    if(suppressClick&&event.detail!==0){suppressClick=false;event.preventDefault();event.stopPropagation();}
  },true);
  rail.addEventListener('wheel',()=>{target=null;},{passive:true});
  rail.addEventListener('scrollend',()=>{target=null;schedule();});
  rail.addEventListener('scroll',schedule,{passive:true});
  const resize=()=>{target=null;schedule();};
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(resize);observer.observe(root);observer.observe(rail);for(const chip of chips)observer.observe(chip);
  }else window.addEventListener('resize',resize,{passive:true});
  update();
  reveal(rail.querySelector('[aria-current="true"]'));
  schedule();
}
for(const root of document.querySelectorAll('[data-shop-category-navigation]'))setup(root);
})();
