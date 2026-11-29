(() => {
 'use strict';
 const form=document.querySelector('#product-save-form');
 if(!form)return;
 const mode=form.querySelector('select[name="newArrivalMode"]'),custom=form.querySelector('[data-custom-arrival-days]'),days=custom?.querySelector('input');
 const sync=()=>{if(mode&&custom&&days){const enabled=mode.value==='custom';custom.hidden=!enabled;days.disabled=!enabled;days.required=enabled;}};
 mode?.addEventListener('change',sync);sync();
 const summary=form.querySelector('[data-product-error-summary]');if(summary)summary.focus();
 form.addEventListener('invalid',event=>{const details=event.target.closest?.('details');if(details)details.open=true;},true);
})();