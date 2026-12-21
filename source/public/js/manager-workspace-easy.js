(() => {
  'use strict';
  const nav=document.querySelector('[data-manager-nav]');
  if(!nav)return;
  const toggle=nav.querySelector('[data-manager-nav-toggle]'),search=nav.querySelector('[data-manager-nav-search]'),query=nav.querySelector('[data-manager-nav-query]'),clear=nav.querySelector('[data-manager-nav-clear]'),empty=nav.querySelector('[data-manager-nav-empty]');
  if(!toggle||!search||!query||!clear||!empty||typeof window.matchMedia!=='function')return;
  const groups=[...nav.querySelectorAll('.admin-nav-group')];
  const mobile=window.matchMedia('(max-width: 1279px)');
  const norm=value=>String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase().trim();
  const filter=()=>{
    const terms=norm(query.value).split(/\s+/).filter(Boolean);
    let matches=0;
    for(const group of groups){
      const label=group.querySelector('.admin-nav-label')?.textContent||'';
      let visible=0;
      for(const link of group.querySelectorAll('a[href]')){
        const value=norm(link.textContent+' '+link.getAttribute('href')+' '+label);
        link.hidden=!terms.every(term=>value.includes(term));
        if(!link.hidden){visible++;matches++;}
      }
      group.hidden=visible===0;
    }
    clear.hidden=!query.value;
    empty.hidden=matches!==0;
  };
  const setOpen=open=>{
    if(!open){query.value='';filter();}
    nav.dataset.mobileClosed=open?'false':'true';
    toggle.setAttribute('aria-expanded',String(open));
  };
  const resize=()=>{
    const active=document.activeElement;
    const focusInside=active&&nav.contains?.(active)&&active!==nav&&active!==toggle;
    toggle.hidden=!mobile.matches;
    search.hidden=false;
    setOpen(!mobile.matches);
    if(mobile.matches&&focusInside)toggle.focus();
    else if(!mobile.matches&&active===toggle)query.focus();
  };
  toggle.addEventListener('click',()=>{
    const open=nav.dataset.mobileClosed==='true';
    setOpen(open);
    if(open)query.focus();else toggle.focus();
  });
  query.addEventListener('input',filter);
  clear.addEventListener('click',()=>{query.value='';filter();query.focus();});
  nav.addEventListener('keydown',event=>{if(event.key==='Escape'&&mobile.matches&&nav.dataset.mobileClosed==='false'){event.preventDefault();setOpen(false);toggle.focus();}});
  if(typeof mobile.addEventListener==='function')mobile.addEventListener('change',resize);
  else if(typeof mobile.addListener==='function')mobile.addListener(resize);
  resize();filter();
})();

// Only large catalogues need server-side paging. Keep unsaved form edits,
// image uploads and the currently selected options across searches.
(() => {
  const form=document.querySelector('[data-catalogue-picker]');
  if(!form?.hasAttribute?.('data-catalogue-picker'))return;
  const input=form.elements.pick;
  const prev=form.querySelector('[data-picker-prev]'),next=form.querySelector('[data-picker-next]');
  const selects=[...document.querySelectorAll('[data-slot-product], [data-bundle-product], #storyProductSelect')];
  const occupied=new Set(selects.map(s=>s.closest('[data-spotlight-slot]')?.dataset.originalProduct).filter(Boolean));
  const alert=form.querySelector('[data-picker-error]');
  let term=input.value;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(form.getAttribute('aria-busy')==='true')return;
    const search=input.value.trim();
    const page=search===term&&event.submitter?.name==='pickPage'?event.submitter.value:'1';
    const params=new URLSearchParams({pick:search,pickPage:page});
    form.setAttribute('aria-busy','true');
    alert.hidden=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch('/admin/products/picker?'+params,{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(!Array.isArray(data.items)||search!==input.value.trim())return;
      for(const select of selects){
        const keep=select.value;
        const story=select.id==='storyProductSelect';
        const slot=select.closest('[data-spotlight-slot]');
        for(const option of [...select.options]){
          if(option.value&&option.value!==keep)option.remove();
        }
        for(const item of data.items){
          if(item.id===keep)continue;
          const option=new Option(item.name+' · '+item.sku+' · '+item.price,item.id);
          if(story)Object.assign(option.dataset,{productName:item.name,productImage:item.image,productPrice:item.price});
          else Object.assign(option.dataset,{name:item.name,image:item.image,price:item.price});
          if(slot)option.disabled=occupied.has(item.id)&&item.id!==slot.dataset.originalProduct;
          if(select.hasAttribute('data-bundle-product'))option.disabled=selects.some(other=>other!==select&&other.value===item.id);
          select.add(option);
        }
      }
      term=search;
      form.querySelector('[data-picker-number]').textContent=data.page;
      form.querySelector('[data-picker-count]').textContent=data.items.length;
      prev.value=String(data.page-1);
      next.value=String(data.page+1);
      prev.disabled=data.page===1;
      next.disabled=!data.more;
    } catch {
      alert.textContent=form.dataset.error;
      alert.hidden=false;
    } finally {
      clearTimeout(timer);
      form.removeAttribute('aria-busy');
    }
  });
})();
