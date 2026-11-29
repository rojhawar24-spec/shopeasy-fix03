(() => {
 'use strict';
 const story=document.querySelector('[data-story-studio]');
 if(story){
   const select=story.querySelector('#storyProductSelect'),link=story.querySelector('#storyLinkInput'),linkLabel=story.querySelector('[data-story-custom-link]'),card=story.querySelector('[data-story-product-preview]');
   if(select&&link&&linkLabel&&card){
     const name=card.querySelector('[data-story-product-name]'),price=card.querySelector('[data-story-product-price]'),image=card.querySelector('[data-story-product-image]');
     const sync=()=>{const option=select.selectedOptions[0],linked=Boolean(select.value);link.disabled=linked;linkLabel.hidden=linked;card.hidden=!linked;if(!linked)return;name.textContent=option?.dataset.productName||option?.textContent||'';price.textContent=option?.dataset.productPrice||'';const src=option?.dataset.productImage;if(src){image.src=src;image.hidden=false;}else{image.removeAttribute('src');image.hidden=true;}};
     select.addEventListener('change',sync);sync();
   }
   const starts=story.querySelector('[name="publishedAt"]'),ends=story.querySelector('[name="expiresAt"]');
   if(starts&&ends){
     const dates=()=>{ends.setCustomValidity(starts.value&&ends.value&&ends.value<=starts.value?'Expiry must be after publication.':'');};
     starts.addEventListener('input',dates);ends.addEventListener('input',dates);dates();
   }
 }
 const form=document.querySelector('[data-design-form]');
 if(!form)return;
 const primary=form.querySelector('[name="brandPrimary"]'),accent=form.querySelector('[name="brandAccent"]'),font=form.querySelector('[name="font"]'),sample=form.querySelector('[data-design-sample]'),status=form.querySelector('[data-design-contrast]'),reset=form.querySelector('[data-design-reset]');
 if(!primary||!accent||!font||!sample||!status||!reset)return;
 const safe=value=>/^#[0-9a-f]{6}$/i.test(value);
 const lum=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4)).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
 const fonts={inter:'Inter,system-ui,sans-serif',system:'system-ui,sans-serif',editorial:'Georgia,serif'};
 const sync=()=>{if(!safe(primary.value)||!safe(accent.value))return;const ratio=1.05/(lum(primary.value)+.05);sample.style.setProperty('--preview-primary',primary.value);sample.style.setProperty('--preview-accent',accent.value);sample.style.setProperty('--preview-font',fonts[font.value]||fonts.inter);status.textContent='White text contrast: '+ratio.toFixed(2)+':1 · '+(ratio>=4.5?'Meets minimum 4.5:1':'Choose a darker primary colour (minimum 4.5:1).');primary.setCustomValidity(ratio>=4.5?'':'Choose a darker primary colour.');};
 for(const input of [primary,accent,font]){input.addEventListener('input',sync);input.addEventListener('change',sync);}
 reset.hidden=false;reset.addEventListener('click',()=>{primary.value='#244c40';accent.value='#d8b68a';font.value='inter';sync();});sync();
})();
