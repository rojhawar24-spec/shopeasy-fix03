import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';
import {pageText} from '../src/home-login-copy.js';

const view=name=>readFileSync(new URL('../views/'+name+'.ejs',import.meta.url),'utf8');
test('the spotlight can save the visible product only for signed-in shoppers with wishlists enabled',()=>{
  const html=view('partials/home-spotlight');
  const product={id:17,name:'Shirt <red>',slug:'shirt',price_cents:2500};
  const base={appearance:{motion:true},interval:'7',locale:'nl',slides:[{image:'/uploads/shop.webp',product}],
    pageText:(text,args)=>pageText('nl',text,args),effectivePrice:p=>p.price_cents,formatPrice:()=> '€25',currency:'EUR',
    safeImageUrl:s=>s,discountPercent:()=>0,isLoggedIn:true,featureWishlistEnabled:true,wishlistIds:new Set([17])};
  const result=ejs.render(html,base);
  assert.match(result,/data-product-id="17"/);
  assert.match(result,/aria-pressed="true"/);
  assert.doesNotMatch(result,/<red>/);
  for(const override of [{isLoggedIn:false},{featureWishlistEnabled:false},{slides:[{image:'/uploads/banner.webp',alt:'Store'}]}]){
    assert.doesNotMatch(ejs.render(html,{...base,...override}),/data-wishlist-toggle/);
  }
});
test('checkout setup notices stay separate from the customer flow and never replace recovery or estimates',()=>{
  const html=view('checkout');
  const start=html.indexOf('<%\nconst setupNotice=');
  const end=html.indexOf('<% if(demoCheckoutOnly){',start);
  const show=html.indexOf('<% if(waiting){',end);
  const split=html.indexOf('<% } else { %>',show);
  assert.ok(start>0&&end>start&&show>end&&split>show);
  const block=html.slice(start,end)+html.slice(show,split)+'<% } %>';
  const render=extra=>ejs.render(block,{locale:'nl',storeReady:false,customerText:x=>x,error:'internal gate',checkoutSetupMessage:'internal gate',demoCheckoutOnly:false,...extra}).trim();
  assert.match(render({}),/Winkelmandje aanpassen/);
  assert.doesNotMatch(render({}),/internal gate|<input/);
  for(const override of [{checkoutRecoveryMode:true},{demoCheckoutOnly:true},{storeReady:true},{error:'stock'}]){
    assert.equal(render(override),'');
  }
  assert.match(render({locale:'ckb'}),/سەبەتە/);
});
