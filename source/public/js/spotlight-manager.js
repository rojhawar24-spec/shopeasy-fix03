// Manager-only local product search and pre-publication photo preview.
(() => {
  const root=document.querySelector('[data-spotlight-manager]');
  if(!root)return;
  const cards=[...root.querySelectorAll('[data-spotlight-slot]')];
  const cleanups=[];
  cards.forEach(card=>{
    const select=card.querySelector('[data-slot-product]'),file=card.querySelector('[data-slot-file]'),cover=card.querySelector('[data-slot-use-cover]'),img=card.querySelector('[data-slot-preview-img]'),empty=card.querySelector('[data-slot-empty]'),name=card.querySelector('[data-slot-name]'),price=card.querySelector('[data-slot-price]'),feedback=card.querySelector('[data-slot-feedback]');
    const choices=[...select.options];
    const originallyDisabled=new Set(choices.filter(option=>option.disabled));
    let objectUrl='';
    const release=()=>{if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl='';}};
    function update(){
      release();
      const option=select.selectedOptions[0];
      const selected=Boolean(option?.value);
      const chosen=file.files?.[0];
      const valid=chosen&&['image/jpeg','image/png','image/webp'].includes(chosen.type)&&chosen.size>0&&chosen.size<=2*1024*1024;
      file.setCustomValidity(chosen&&!valid?root.dataset.fileHint||'JPG / PNG / WebP · max 2 MiB':'');
      const keepCustom=card.dataset.customPhoto&&!cover?.checked&&(!card.dataset.originalProduct||card.dataset.originalProduct===option?.value);
      let src=keepCustom?card.dataset.customPhoto:option?.dataset.image||'';
      if(valid){objectUrl=URL.createObjectURL(chosen);src=objectUrl;}
      if(src){img.src=src;img.hidden=false;empty.hidden=true;}else{img.removeAttribute('src');img.hidden=true;empty.hidden=false;}
      name.textContent=selected?option.dataset.name:root.dataset.chooseText;
      price.textContent=selected?option.dataset.price:'';
      if(chosen&&!valid)feedback.textContent=file.validationMessage;
      else feedback.textContent=selected?'✓ '+option.dataset.name:root.dataset.chooseText;
    }
    img.addEventListener('error',()=>{img.hidden=true;empty.hidden=false;});
    select.addEventListener('change',update);
    file.addEventListener('change',()=>{if(cover&&file.files.length)cover.checked=false;update();});
    cover?.addEventListener('change',()=>{if(cover.checked)file.value='';update();});
    card.spotlightFilter=query=>{
      const selected=select.value;
      choices.forEach(option=>{
        const match=!query||(option.dataset.name||option.textContent).toLocaleLowerCase().includes(query);
        option.hidden=Boolean(option.value&&option.value!==selected&&!match);
        option.disabled=originallyDisabled.has(option)||option.hidden;
      });
    };
    cleanups.push(release);
  });
  const search=root.querySelector('[data-spotlight-search]');
  const searchStatus=root.querySelector('[data-spotlight-search-status]');
  const filter=()=>{
    const q=search.value.trim().toLocaleLowerCase();
    cards.forEach(card=>card.spotlightFilter(q));
    const products=new Set();
    cards.forEach(card=>[...card.querySelector('[data-slot-product]').options].forEach(option=>{
      if(option.value&&(!q||(option.dataset.name||option.textContent).toLocaleLowerCase().includes(q)))products.add(option.value);
    }));
    if(searchStatus)searchStatus.textContent=products.size?root.dataset.searchLabel+' · '+products.size:root.dataset.noResults;
  };
  search?.addEventListener('input',filter);
  if(search)filter();
  window.addEventListener('pagehide',event=>{if(!event.persisted)cleanups.forEach(fn=>fn());});
})();

/* Local storefront preview. Does not publish or send requests. */
(() => {
  'use strict';
  const form=document.querySelector('[data-branding-form]');
  if(!form)return;
  const locale=form.querySelector('[data-branding-locale]');
  const preview=form.querySelector('[data-branding-preview]');
  const input=form.querySelector('[name="storeName"]');
  if(locale&&preview&&input){
    const sync=()=>{
      const option=locale.selectedOptions[0];
      if(!option)return;
      const code=option.value;
      preview.dir=option.dataset.dir==='rtl'?'rtl':'ltr';
      preview.lang=code==='kmr'?'kmr-Arab':code;
      preview.querySelector('[data-branding-preview-name]').textContent=input.value;
      for(const field of ['Eyebrow','Title','Accent','Description']){
        const source=form.elements.namedItem('hero'+field+'_'+code);
        const target=preview.querySelector('[data-branding-preview-'+field.toLowerCase()+']');
        if(source&&target)target.textContent=source.value;
      }
    };
    locale.addEventListener('change',sync);
    form.addEventListener('input',sync);
    sync();
  }
  const file=form.querySelector('[data-branding-file]'),remove=form.querySelector('[data-branding-remove]'),photo=form.querySelector('[data-branding-photo]'),empty=form.querySelector('[data-branding-photo-empty]'),status=form.querySelector('[data-branding-photo-status]');
  if(!file||!remove||!photo||!empty||!status)return;
  const original=photo.getAttribute('src')||'',initialStatus=status.textContent;
  let url='';
  const release=()=>{if(url){URL.revokeObjectURL(url);url='';}};
  const syncPhoto=()=>{
    release();
    const chosen=file.files?.[0];
    const valid=chosen&&['image/jpeg','image/png','image/webp'].includes(chosen.type)&&chosen.size>0&&chosen.size<=2*1024*1024;
    file.setCustomValidity(chosen&&!valid?form.dataset.heroFileHint:'');
    if(valid)url=URL.createObjectURL(chosen);
    const src=remove.checked?'':url||original;
    if(src){photo.src=src;photo.hidden=false;empty.hidden=true;}
    else{photo.removeAttribute('src');photo.hidden=true;empty.hidden=false;}
    empty.textContent=remove.checked?form.dataset.heroRemove:form.dataset.heroEmpty;
    status.textContent=chosen&&!valid?file.validationMessage:remove.checked?form.dataset.heroRemove:valid?form.dataset.heroNew:initialStatus;
  };
  file.addEventListener('change',()=>{if(file.files.length)remove.checked=false;syncPhoto();});
  remove.addEventListener('change',()=>{if(remove.checked)file.value='';syncPhoto();});
  photo.addEventListener('error',()=>{photo.hidden=true;empty.hidden=false;empty.textContent=form.dataset.heroEmpty;});
  window.addEventListener('pagehide',event=>{if(!event.persisted)release();});
  syncPhoto();
})();
