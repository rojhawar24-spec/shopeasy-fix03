(() => {
 'use strict';
 const controls=document.querySelector('[data-category-filters]');
 const error=document.querySelector('[data-category-error]');
 if(error)error.focus();
 if(!controls)return;
 const search=controls.querySelector('[data-category-search]'),filter=controls.querySelector('[data-category-filter]'),reset=controls.querySelector('[data-category-reset]'),results=controls.querySelector('[data-category-results]'),empty=document.querySelector('[data-category-empty]');
 const cards=Array.from(document.querySelectorAll('[data-category-card]'));
 if(!search||!filter||!reset||!results||!empty)return;
 const normalize=value=>String(value||'').normalize('NFKC').toLocaleLowerCase().trim();
 const sync=()=>{
   const q=normalize(search.value),state=filter.value;let count=0;
   for(const card of cards){
     const visible=(state==='all'||card.dataset.categoryVisible===state)&&normalize(card.dataset.categorySearchText).includes(q);
     card.hidden=!visible;if(visible)count++;
   }
   results.textContent=count+' / '+cards.length;empty.hidden=count!==0;
 };
 search.addEventListener('input',sync);filter.addEventListener('change',sync);reset.addEventListener('click',()=>{search.value='';filter.value='all';sync();search.focus();});controls.hidden=false;sync();
})();