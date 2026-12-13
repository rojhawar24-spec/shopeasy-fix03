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
