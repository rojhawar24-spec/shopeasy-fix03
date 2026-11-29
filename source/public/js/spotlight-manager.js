// Manager-only local product search and pre-publication photo preview.
(() => {
  const root=document.querySelector('[data-spotlight-manager]');
  if(!root)return;
  const cards=[...root.querySelectorAll('[data-spotlight-slot]')];
  const cleanups=[];
  cards.forEach(card=>{
    const select=card.querySelector('[data-slot-product]'),file=card.querySelector('[data-slot-file]'),cover=card.querySelector('[data-slot-use-cover]'),img=card.querySelector('[data-slot-preview-img]'),empty=card.querySelector('[data-slot-empty]'),name=card.querySelector('[data-slot-name]'),price=card.querySelector('[data-slot-price]'),feedback=card.querySelector('[data-slot-feedback]');
    const choices=[...select.options];
    let objectUrl='';
    const release=()=>{if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl='';}};
    function update(){
      release();
      const option=select.selectedOptions[0];
      const selected=Boolean(option?.value);
      const chosen=file.files?.[0];
      const valid=chosen&&['image/jpeg','image/png','image/webp'].includes(chosen.type)&&chosen.size>0&&chosen.size<=2*1024*1024;
      file.setCustomValidity(chosen&&!valid?'JPG / PNG / WebP · max 2 MiB':'');
      const keepCustom=card.dataset.customPhoto&&!cover?.checked&&(!card.dataset.originalProduct||card.dataset.originalProduct===option?.value);
      let src=keepCustom?card.dataset.customPhoto:option?.dataset.image||'';
      if(valid){objectUrl=URL.createObjectURL(chosen);src=objectUrl;}
      if(src){img.src=src;img.hidden=false;empty.hidden=true;}else{img.removeAttribute('src');img.hidden=true;empty.hidden=false;}
      name.textContent=selected?option.dataset.name:root.dataset.chooseText;
      price.textContent=selected?option.dataset.price:'';
      if(chosen&&!valid)feedback.textContent=file.validationMessage;
      else feedback.textContent=selected?'✓ '+option.dataset.name:root.dataset.chooseText;
    }
    select.addEventListener('change',update);
    file.addEventListener('change',()=>{if(cover&&file.files.length)cover.checked=false;update();});
    cover?.addEventListener('change',()=>{if(cover.checked)file.value='';update();});
    card.spotlightFilter=query=>{
      const selected=select.value;
      choices.forEach(option=>{
        const match=!query||(option.dataset.name||option.textContent).toLocaleLowerCase().includes(query);
        option.hidden=Boolean(option.value&&option.value!==selected&&!match);
      });
    };
    cleanups.push(release);
  });
  const search=root.querySelector('[data-spotlight-search]');
  search?.addEventListener('input',()=>{const q=search.value.trim().toLocaleLowerCase();cards.forEach(card=>card.spotlightFilter(q));});
  window.addEventListener('pagehide',()=>cleanups.forEach(fn=>fn()),{once:true});
})();
