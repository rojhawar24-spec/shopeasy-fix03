(() => {
 'use strict';
 const story=document.querySelector('[data-story-studio]');
 if(story){
   const file=story.querySelector('[data-studio-file]');
   const photo=document.querySelector('[data-studio-photo]');
   const video=document.querySelector('[data-studio-video]');
   const output=story.querySelector('[data-studio-filename]');
   const title=document.querySelector('[data-studio-title]');
   const body=document.querySelector('[data-studio-body]');
   const stored=video.getAttribute('src');
   const original=photo.getAttribute('src');
   let reader;
   const release=()=>{reader?.abort();reader=null;};
   const text=()=>{title.textContent=story.elements.title.value||title.dataset.empty;body.textContent=story.elements.body.value;};
   story.elements.title.addEventListener('input',text);
   story.elements.body.addEventListener('input',text);
   function invalid(){
     file.setCustomValidity(file.dataset.error);
     output.textContent=file.dataset.error;
   }
   function choose(){
     video.pause();
     video.onerror=null;
     photo.onerror=null;
     release();
     file.setCustomValidity('');
     output.textContent='';
     const f=file.files[0];
     const clip=f ? f.type==='video/mp4' : !!stored;
     if(f && (!['image/jpeg','image/webp','image/png','video/mp4'].includes(f.type)||!f.size||f.size>2097152)){
       invalid();return;
     }
     if(f){
       output.textContent=f.name;
       // Both media types are bounded to 2 MiB. WebKit can reject local blob previews.
       reader=new FileReader();
       reader.onload=()=>{if(file.files[0]===f)(clip?video:photo).src=reader.result;};
       reader.onerror=()=>{if(file.files[0]===f)invalid();};
       reader.readAsDataURL(f);
     }
     photo.hidden=clip;
     video.hidden=!clip;
     if(clip){
       video.muted=true;
       video.onloadedmetadata=()=>{
         if(!f)return;
         const w=video.videoWidth,h=video.videoHeight;
         if(!w||!h||w*h>1920*1080||Math.max(w,h)>1920)return invalid();
         output.textContent=f.name+' · '+w+' × '+h+' px · '+Math.round(video.duration)+' s';
       };
       if(f)video.onerror=invalid;
       else video.src=stored;
     }else{
       video.removeAttribute('src');video.load();
       if(f){
         photo.onerror=invalid;
         photo.onload=()=>{if(!file.validationMessage)output.textContent=f.name+' · '+photo.naturalWidth+' × '+photo.naturalHeight+' px';};
       }else {
         photo.onload=null;
         const value=story.elements.imageUrl.value.trim();
         photo.src=/^(?:https:\/\/|\/(?!\/))/.test(value)?value:original;
       }
     }
   }
   file.addEventListener('change',choose);
   story.elements.imageUrl.addEventListener('change',()=>{if(!file.files.length)choose();});
   window.addEventListener('pagehide',release);
   window.addEventListener('pageshow',e=>{if(e.persisted)choose();});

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
 const sync=()=>{if(!safe(primary.value)||!safe(accent.value))return;const ratio=1.05/(lum(primary.value)+.05);sample.style.setProperty('--preview-primary',primary.value);sample.style.setProperty('--preview-accent',accent.value);sample.style.setProperty('--preview-font',fonts[font.value]||fonts.inter);const copy=status.dataset||{};status.textContent=(copy.contrastTemplate||'White text contrast: {ratio}:1').replace('{ratio}',ratio.toFixed(2))+' · '+(ratio>=4.5?(copy.contrastPass||'Meets minimum 4.5:1'):(copy.contrastFail||'Choose a darker primary colour (minimum 4.5:1).'));primary.setCustomValidity(ratio>=4.5?'':(copy.contrastInvalid||'Choose a darker primary colour.'));};
 for(const input of [primary,accent,font]){input.addEventListener('input',sync);input.addEventListener('change',sync);}
 reset.hidden=false;reset.addEventListener('click',()=>{primary.value='#244c40';accent.value='#d8b68a';font.value='inter';sync();});sync();
})();

/* Scoped record filtering and safe form interaction for Manager operations. */
(() => {
 'use strict';
 document.querySelectorAll('[data-record-list]').forEach(root=>{
   const tools=root.querySelector('[data-record-tools]'),query=root.querySelector('[data-record-query]'),filter=root.querySelector('[data-record-filter]'),reset=root.querySelector('[data-record-reset]'),count=root.querySelector('[data-record-count]');
   if(!tools||!query||!reset||!count)return;
   const rows=[...root.querySelectorAll('[data-record-row]')];
   const normalize=value=>String(value||'').trim().normalize('NFKC').toLocaleLowerCase();
   const sync=()=>{
     const term=normalize(query.value),type=filter?.value||'';
     let visible=0;
     for(const row of rows){
       const match=(!type||row.dataset.recordType===type)&&(!term||normalize(row.dataset.recordText||row.textContent).includes(term));
       row.hidden=!match;if(match)visible++;
     }
     count.textContent=tools.dataset.showing+' '+visible+' '+tools.dataset.of+' '+rows.length+(rows.length&&!visible?' · '+tools.dataset.empty:'');
   };
   tools.hidden=false;query.addEventListener('input',sync);filter?.addEventListener('change',sync);
   reset.addEventListener('click',()=>{query.value='';if(filter)filter.value='';sync();query.focus();});sync();
 });
 const lang=String(document.documentElement.lang||'en').split('-')[0];
 const copy=({
  en:['The passwords do not match.','Due date must be on or after the issue date.','Type SEND PEPPOL exactly before sending.'],
  nl:['De wachtwoorden komen niet overeen.','De vervaldatum mag niet voor de factuurdatum liggen.','Typ exact SEND PEPPOL om te verzenden.'],
  fr:['Les mots de passe ne correspondent pas.','L’échéance doit être égale ou postérieure à la date de facture.','Tapez exactement SEND PEPPOL pour envoyer.'],
  ckb:['وشە نهێنییەکان وەک یەک نین.','بەرواری وادە دەبێت هاوشێوە یان دواتر لە بەرواری فاکتور بێت.','بۆ ناردن بە وردی SEND PEPPOL بنووسە.'],
  kmr:['پەیڤێن نهێنی وەک ئێک نینن.','مێژووا وادەیێ نابیت بەری مێژووا فاکتورێ بیت.','ژ بۆ هنارتنێ SEND PEPPOL بنڤیسە.'],
  ar:['كلمتا المرور غير متطابقتين.','يجب ألا يسبق تاريخ الاستحقاق تاريخ الفاتورة.','اكتب SEND PEPPOL بالضبط للإرسال.']
 })[lang]||['The passwords do not match.','Due date must be on or after the issue date.','Type SEND PEPPOL exactly before sending.'];
 document.querySelectorAll('[data-password-match]').forEach(form=>{
   const first=form.elements.namedItem(form.dataset.passwordMatch),second=form.elements.namedItem('confirmPassword');
   if(!first||!second)return;
   const sync=()=>second.setCustomValidity(second.value&&first.value!==second.value?copy[0]:'');
   first.addEventListener('input',sync);second.addEventListener('input',sync);sync();
 });
 const peppol=document.querySelector('[data-peppol-form]');
 if(peppol){
   const issue=peppol.elements.namedItem('issueDate'),due=peppol.elements.namedItem('dueDate'),confirmation=peppol.elements.namedItem('confirmation');
   if(issue&&due){
     const sync=()=>due.setCustomValidity(issue.value&&due.value&&due.value<issue.value?copy[1]:'');
     issue.addEventListener('input',sync);due.addEventListener('input',sync);sync();
   }
   if(confirmation){
     peppol.addEventListener('submit',event=>{
       if(event.submitter?.value==='send'&&confirmation.value!=='SEND PEPPOL'){
         event.preventDefault();confirmation.setCustomValidity(copy[2]);confirmation.reportValidity();confirmation.setCustomValidity('');
       }
     });
   }
 }
 document.querySelectorAll('[data-manager-ops-submit]').forEach(form=>{
   let locked=false;
   const restore=()=>{locked=false;form.removeAttribute('aria-busy');};
   form.addEventListener('submit',event=>{
     if(event.defaultPrevented)return;
     if(locked){event.preventDefault();return;}
     locked=true;form.setAttribute('aria-busy','true');
     // Keep the clicked submitter enabled so its name/value is serialized.
     queueMicrotask(()=>{if(event.defaultPrevented)restore();});
   });
   window.addEventListener('pageshow',event=>{if(event.persisted)restore();});
 });
})();

/* Privacy actions: help the manager choose one target without replacing server checks. */
(() => {
 'use strict';
 document.querySelectorAll('[data-privacy-identity]').forEach(form=>{
  const id=form.elements.namedItem('customerId'),email=form.elements.namedItem('email');
  if(!id||!email)return;
  const message=({en:'Enter exactly one customer ID or email address.',nl:'Vul precies één klant-ID of e-mailadres in.',fr:'Saisissez un seul identifiant client ou une adresse e-mail.',ckb:'تەنها یەک ناسنامەی کڕیار یان ئیمەیڵ بنووسە.',kmr:'ب تنێ ئێک ناسنامەیا کریاری یان ئیمێلەک بنڤیسە.',ar:'أدخل معرّف عميل واحداً أو بريداً إلكترونياً واحداً.'})[String(document.documentElement.lang||'en').split('-')[0]]||'Enter exactly one customer ID or email address.';
  const sync=()=>id.setCustomValidity(Boolean(id.value.trim())===Boolean(email.value.trim())?message:'');
  id.addEventListener('input',sync);email.addEventListener('input',sync);sync();
  if(form.hasAttribute('data-privacy-action')){
    const mode=form.elements.namedItem('privacyMode'),policy=form.elements.namedItem('retentionPolicyReference'),ack=form.elements.namedItem('retentionAcknowledged');
    if(mode&&policy&&ack){
      const update=()=>{const minimize=mode.value==='minimize-retain-financial';policy.required=minimize;ack.required=minimize;};
      mode.addEventListener('change',update);update();
    }
  }
 });
})();
