(() => {
 'use strict';
 document.querySelector('[data-promotion-error]')?.focus();
 const coupon=document.querySelector('[data-coupon-currency]');
 if(coupon){
   const type=coupon.querySelector('select[name="type"]'),value=coupon.querySelector('[data-coupon-value]'),hint=coupon.querySelector('[data-coupon-hint]');
   const currency=coupon.dataset.couponCurrency;
   const min=coupon.querySelector('input[name="minSubtotal"]')?.step||'0.01';
   const sync=()=>{if(!type||!value)return;const percent=type.value==='percent';value.min=percent?'1':min;value.step=percent?'1':min;if(percent)value.max='100';else value.removeAttribute('max');};
   type?.addEventListener('change',sync);sync();
 }
 const filter=document.querySelector('[data-promotion-filter]'),search=document.querySelector('[data-coupon-search]'),empty=document.querySelector('[data-coupon-empty]');
 const cards=[...document.querySelectorAll('[data-coupon-card]')];
 if(filter&&search&&empty&&cards.length){
   filter.hidden=false;
   search.addEventListener('input',()=>{let visible=0;const q=search.value.trim().toLocaleLowerCase();for(const card of cards){card.hidden=!card.dataset.code.toLocaleLowerCase().includes(q);if(!card.hidden)visible++;}empty.hidden=visible!==0;});
 }
 const bundle=document.querySelector('[data-bundle-editor]');
 if(!bundle)return;
 const products=[...bundle.querySelectorAll('[data-bundle-product]')],percent=bundle.querySelector('[data-bundle-percent]'),find=bundle.querySelector('[data-bundle-search]'),wrap=bundle.querySelector('[data-bundle-search-wrap]');
 const enabled=bundle.querySelector('input[name="enabled"]');
 if(products.length!==2||!percent||!enabled)return;
 const update=()=>{
   const hasSelection=products.some(select=>select.value)||Boolean(percent.value)||enabled.checked;
   for(const select of products){
     select.required=hasSelection;
     const other=products.find(item=>item!==select),option=select.selectedOptions[0];
     for(const candidate of select.options){if(candidate.dataset.name)candidate.disabled=Boolean(other.value&&candidate.value===other.value&&candidate.value!==select.value);}
     select.setCustomValidity(select.value&&select.value===other.value?'Choose two different products.':'');
     const container=select.closest('.manager-bundle-product'),image=container?.querySelector('[data-bundle-image]'),name=container?.querySelector('[data-bundle-name]'),price=container?.querySelector('[data-bundle-price]');
     if(option?.dataset.name){
       if(name)name.textContent=option.dataset.name;if(price)price.textContent=option.dataset.price||'';
       if(image){if(option.dataset.image){image.src=option.dataset.image;image.hidden=false;}else{image.removeAttribute('src');image.hidden=true;}}
     }else{
       if(name)name.textContent=option?.textContent?.trim()||'Choose a product';if(price)price.textContent='';
       if(image){image.removeAttribute('src');image.hidden=true;}
     }
   }
   percent.required=hasSelection;
 };
 products.forEach(select=>select.addEventListener('change',update));percent.addEventListener('input',update);enabled.addEventListener('change',update);
 if(find&&wrap){
   wrap.hidden=false;
   find.addEventListener('input',()=>{const q=find.value.trim().toLocaleLowerCase();for(const select of products){for(const option of select.options){option.hidden=Boolean(option.value&&option.value!==select.value&&option.dataset.name&&!option.dataset.name.toLocaleLowerCase().includes(q));}}});
 }
 update();
})();