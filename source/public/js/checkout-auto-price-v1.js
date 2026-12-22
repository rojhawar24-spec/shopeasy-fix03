(()=>{'use strict';
const form=document.querySelector('form[data-auto-price="1"]');
if(!form)return;
const button=form.querySelector('.checkout-place-order'),label=button?.querySelector('.checkout-place-label'),amount=button?.querySelector('.checkout-place-total'),status=document.getElementById('checkout-price-status'),quote=form.elements.pricingQuoteId;
if(!button||!label||!amount||!status||!quote)return;
const fields=['shippingCountry','shippingCity','shippingPostalCode'].map(n=>form.elements[n]);
const locale=(document.documentElement.lang||'en').split('-')[0];
const retry=form.querySelector('[data-checkout-price-retry]');
const words={kmr:['بهایێ گەهاندنێ و باج دهێنە حیسابکرن…','وەلات و باژێرێ خۆ بنڤیسە.','حیسابکرنا بها بەردەست نینە. تکایە دووبارە هەول بدە.','کۆیێ گشتی یێ دووماهیێ'],nl:['Bezorgkosten en btw berekenen…','Vul je land en stad in.','Prijsberekening mislukt. Probeer opnieuw.','Definitieve totaalprijs'],ckb:['حیسابکردنی باج و گەیاندن…','وڵات و شار بنووسە.','حیسابکردن سەرکەوتوو نەبوو.','کۆی گشتی کۆتایی'],fr:['Calcul de la livraison et des taxes…','Indiquez le pays et la ville.','Calcul indisponible. Réessayez.','Total définitif'],ar:['جارٍ حساب التوصيل والضريبة…','أدخل البلد والمدينة.','تعذر الحساب. حاول مجدداً.','الإجمالي النهائي']}[locale]||['Calculating delivery and tax…','Enter your country and city.','Pricing unavailable. Please try again.','Final total'];
// Keep the displayed cart and server quote in the same immutable pricing snapshot.
const reviewCopy={
 kmr:['سەبەت هاتە گۆهۆڕین. تکایە سەبەتێ خۆ بپشکنە.','سەبەتێ بپشکنە'],
 nl:['Je winkelmand is gewijzigd. Controleer je winkelmand voordat je verdergaat.','Winkelmand controleren'],
 ckb:['سەبەتەکەت گۆڕاوە. تکایە پێش بەردەوامبوون سەبەتەکەت بپشکنە.','پشکنینی سەبەتە'],
 fr:['Votre panier a changé. Vérifiez-le avant de continuer.','Vérifier le panier'],
 ar:['تغيّرت سلة التسوق. راجعها قبل المتابعة.','مراجعة السلة']
}[locale]||['Your cart has changed. Review it before continuing.','Review cart'];
const summary=document.querySelector('.checkout-summary-v5');
const fingerprint=form.dataset.cartFingerprint;
if(!summary||!fingerprint||fields.some(f=>!f))return;
// This form gets the final quote inline. Only the non-JS flow has a separate review step.
const nextStep=form.querySelector('.checkout-review-actions [data-checkout-estimate]');
if(nextStep)nextStep.hidden=true;
const finalLabel=label.dataset.finalLabel,priceNote=document.querySelector('.checkout-price-note span');
const subtotalRow=summary.querySelector('[data-checkout-subtotal]');
const totalRow=summary.querySelector('.summary-row.total');
const shippingRow=summary.querySelector('[data-checkout-shipping]');
const taxRow=summary.querySelector('[data-checkout-tax]');
const discounts=[
 ['[data-checkout-automatic-discount]','automaticDiscount'],
 ['[data-checkout-coupon-discount]','discount'],
 ['[data-checkout-bundle-discount]','bundleDiscount']
].map(([selector,field])=>[summary.querySelector(selector),field]);
const retryLabel=retry?.textContent||'';
let timer,version=0,queue=Promise.resolve(),validUntil=0,reviewRequired=false,quotedDestination=null;
const key=()=>fields.map(f=>f.value.trim()).join('\u001f');
const quoteIsCurrent=()=>Boolean(quote.value)&&Date.now()<validUntil&&key()===quotedDestination;
const setAmount=(row,value)=>{const el=row?.querySelector('strong');if(el)el.textContent=value;};
const setLabel=(row,value)=>{const el=row?.querySelector('span');if(el)el.textContent=value;};
function updateCard(data,calculating=false){
 const methods=form.querySelector('fieldset.payment-method-options');
 if(!methods)return;
 const template=methods.querySelector('template[data-quoted-method]');
 if(template&&data.cardAvailable===true)template.replaceWith(template.content);
 const option=methods.querySelector('[data-card-option]');
 if(!option)return;
 const available=data.cardAvailable===true;
 const radio=option.querySelector('input');
 const brand=option.querySelector('[data-bancontact]');
 if(brand)brand.hidden=!data.bancontactAvailable;
 if(!available&&!calculating&&radio.checked)radio.checked=false;
 radio.disabled=!available;
 option.hidden=!available;
 methods.querySelector('#payment-security-note').hidden=!available;
 if(available)methods.setAttribute('aria-describedby','payment-security-note');
 else methods.removeAttribute('aria-describedby');
 radio.dispatchEvent(new Event('change',{bubbles:true}));
}
function invalidate(){
 quote.value='';validUntil=0;button.disabled=true;label.textContent=words[0];amount.textContent='';
 // Keep the user's choice while editing, but never offer it on an unverified amount.
 updateCard({},true);
 // A previous destination's amounts must never remain labelled "final".
 setAmount(totalRow,'—');setLabel(totalRow,totalRow?.dataset.label||words[3]);
 setAmount(shippingRow,'—');setLabel(shippingRow,shippingRow?.dataset.label||'');
 if(taxRow)taxRow.hidden=true;
 summary.querySelectorAll('[data-checkout-estimate]').forEach(el=>el.hidden=true);
 if(priceNote)priceNote.textContent=words[0];
}
function reviewCart(){
 reviewRequired=true;invalidate();setAmount(subtotalRow,'—');
 for(const [row] of discounts)setAmount(row,'—');
 status.textContent=reviewCopy[0];if(priceNote)priceNote.textContent=reviewCopy[0];
 if(retry){retry.hidden=false;retry.textContent=reviewCopy[1];}
}
function schedule(){
 if(reviewRequired)return;
 clearTimeout(timer);const current=++version;invalidate();
 if(retry){retry.hidden=true;retry.textContent=retryLabel;}
 if(!fields[0].value.trim()||!fields[1].value.trim()){
  status.textContent=words[1];if(priceNote)priceNote.textContent=words[1];return;
 }
 status.textContent=words[0];
 timer=setTimeout(()=>{queue=queue.catch(()=>{}).then(async()=>{
  if(current!==version)return;
  const snapshot=key(),body=new URLSearchParams();
  fields.forEach(f=>body.set(f.name,f.value));body.set('_csrf',form.elements._csrf.value);
  const controller=new AbortController();
  // Bound both the response and body read. Keep requests serialized because
  // the server persists one quote per session; it also validates every POST.
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
   const res=await fetch('/checkout-price',{method:'POST',body,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json'}});
   if(!res.ok)throw Error('quote');
   const data=await res.json();
   if(current!==version||snapshot!==key())return;
   if(controller.signal.aborted)throw Error('quote timeout');
   if(!data.quoteId||!data.total||typeof data.cartFingerprint!=='string')throw Error('quote');
   if(data.cartFingerprint!==fingerprint){reviewCart();return;}
   setAmount(subtotalRow,data.subtotal);
   for(const [row,field] of discounts){if(row)setAmount(row,'− '+data[field]);}
   setAmount(shippingRow,data.shipping);setLabel(shippingRow,shippingRow?.dataset.label||'');
   const displayedRate=data.taxRate===null?'':new Intl.NumberFormat(locale==='kmr'?'ku-Arab-IQ':locale,{maximumFractionDigits:2}).format(Number(data.taxRate));
   if(taxRow){
    taxRow.hidden=data.taxRate===null;
    setLabel(taxRow,(data.taxIncluded?taxRow.dataset.included:taxRow.dataset.added)+' ('+displayedRate+'%)');
    setAmount(taxRow,data.tax);
   }
   setLabel(totalRow,words[3]);setAmount(totalRow,data.total);
   if(priceNote)priceNote.textContent=(data.taxRate===null?'':(data.taxIncluded?taxRow?.dataset.included:taxRow?.dataset.added)+' '+displayedRate+'% · ')+words[3]+': '+data.total;
   updateCard(data);
   label.textContent=finalLabel;amount.textContent=data.total;quote.value=data.quoteId;quotedDestination=snapshot;validUntil=Date.now()+14*60*1000;
   status.textContent=words[3]+': '+data.total;button.disabled=false;
  }catch(e){if(current===version){status.textContent=words[2];if(priceNote)priceNote.textContent=words[2];button.disabled=true;if(retry)retry.hidden=false;}}
  finally{clearTimeout(timeout);}
 });},350);
}
// A change on blur after a successful input quote must not swallow the first click.
const destinationChanged=()=>{if(!quoteIsCurrent())schedule();};
fields.forEach(f=>{f.addEventListener('input',destinationChanged);f.addEventListener('change',destinationChanged);});
form.addEventListener('submit',e=>{if(reviewRequired||!quoteIsCurrent()){e.preventDefault();e.stopImmediatePropagation();if(!reviewRequired)schedule();}},true);
retry?.addEventListener('click',()=>{if(reviewRequired){window.location.assign('/cart');return;}schedule();});
window.addEventListener('pageshow',schedule);
schedule();
})();
