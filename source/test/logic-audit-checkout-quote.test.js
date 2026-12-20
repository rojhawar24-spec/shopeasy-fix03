import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
const code=read('public/js/checkout-auto-price-v1.js');
const server=read('src/server.js'),view=read('views/checkout.ejs');
function fixture(){
 const element=(textContent='')=>({textContent,hidden:false,disabled:false,dataset:{},listeners:{},addEventListener(name,fn){this.listeners[name]=fn;}});
 const row=(name)=>{const span=element(name),strong=element('old');return Object.assign(element(),{dataset:{label:name,included:'Tax included',added:'Tax added'},querySelector:s=>s==='span'?span:strong});};
 const rows={'[data-checkout-subtotal]':row('Subtotal'),'.summary-row.total':row('Total'),'[data-checkout-shipping]':row('Shipping'),'[data-checkout-tax]':row('Tax'),'[data-checkout-automatic-discount]':row('Automatic'),'[data-checkout-coupon-discount]':row('Coupon'),'[data-checkout-bundle-discount]':row('Bundle')};
 const summary={querySelector:s=>rows[s],querySelectorAll:()=>[]};
 const button=element(),label=element(),amount=element(),status=element(),retry=element('Retry'),note=element();
 label.dataset.finalLabel='Order';button.querySelector=s=>s.includes('label')?label:amount;
 const field=(name,value)=>Object.assign(element(),{name,value});
 const elements={shippingCountry:field('shippingCountry','Belgium'),shippingCity:field('shippingCity','Hasselt'),shippingPostalCode:field('shippingPostalCode','3500'),_csrf:field('_csrf','token'),pricingQuoteId:field('pricingQuoteId','')};
 const form=Object.assign(element(),{elements,dataset:{cartFingerprint:'initial'},querySelector:s=>s.includes('retry')?retry:s==='fieldset.payment-method-options'?null:button});
 const timers=new Map();let id=0,request,redirect;
 const context={document:{documentElement:{lang:'en'},querySelector:s=>s.startsWith('form')?form:s.includes('summary')?summary:note,getElementById:()=>status},window:{addEventListener(){},location:{assign:url=>redirect=url}},URLSearchParams,AbortController,Date,
 setTimeout(fn,ms){timers.set(++id,{fn,ms});return id;},clearTimeout(n){timers.delete(n);},fetch(url,options){return new Promise((resolve,reject)=>{request={resolve,reject,options};options.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});});}};
 vm.runInNewContext(code,context);
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
 const tick=async ms=>{const entry=[...timers].find(([,t])=>t.ms===ms);assert.ok(entry,'timer '+ms);timers.delete(entry[0]);entry[1].fn();await flush();};
 const data={quoteId:'q1',cartFingerprint:'initial',total:'€ 24',shipping:'€ 4',subtotal:'€ 20',taxRate:'21.00',taxIncluded:true,tax:'€ 3',automaticDiscount:'€ 0',discount:'€ 0',bundleDiscount:'€ 0'};
 const respond=async patch=>{request.resolve({ok:true,json:async()=>({...data,...patch})});await flush();};
 return {button,label,amount,status,retry,note,rows,elements,form,tick,respond,flush,get request(){return request;},get redirect(){return redirect;}};
}
test('destination change invalidates every old final destination amount before a replacement quote',async()=>{
 const f=fixture();assert.equal(f.rows['.summary-row.total'].querySelector('strong').textContent,'—');
 await f.tick(350);await f.respond({});assert.equal(f.button.disabled,false);assert.equal(f.elements.pricingQuoteId.value,'q1');
 f.elements.shippingCity.value='Brussels';f.elements.shippingCity.listeners.input();
 assert.equal(f.button.disabled,true);assert.equal(f.elements.pricingQuoteId.value,'');
 assert.equal(f.rows['.summary-row.total'].querySelector('strong').textContent,'—');
 assert.equal(f.rows['.summary-row.total'].querySelector('span').textContent,'Total');
 assert.equal(f.rows['[data-checkout-tax]'].hidden,true);
});
test('timeout aborts the pending request, exposes retry and allows a new quote',async()=>{
 const f=fixture();await f.tick(350);await f.tick(15000);
 assert.equal(f.request.options.signal.aborted,true);assert.equal(f.retry.hidden,false);
 f.retry.listeners.click();await f.tick(350);await f.respond({});
 assert.equal(f.button.disabled,false);
});
test('a different cart fingerprint blocks checkout rather than displaying mismatched discounts',async()=>{
 const f=fixture();await f.tick(350);await f.respond({cartFingerprint:'changed'});
 assert.equal(f.button.disabled,true);assert.equal(f.elements.pricingQuoteId.value,'');
 assert.equal(f.rows['.summary-row.total'].querySelector('strong').textContent,'—');
 assert.equal(f.retry.hidden,false);f.retry.listeners.click();assert.equal(f.redirect,'/cart');
});
test('only ownership-checked recovery renders skip auto-pricing; server keeps its quote checks',()=>{
 assert.match(server,/checkoutRecoveryMode:Boolean\(recoveryOrder\)/);
 assert.match(view,/!\(typeof checkoutRecoveryMode!=='undefined'&&checkoutRecoveryMode\)/);
 assert.match(server,/if\(summary\.pricingRulesActive&&!resumedExistingOrder\)/);
 assert.match(server,/checkoutPricingQuoteMatches\(existingQuote,quoteId,req,summary,pricingDestination\)/);
 assert.match(server,/cartFingerprint:quote\.cartFingerprint/);
});
