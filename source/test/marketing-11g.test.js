import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const view=name=>read('views/admin/'+name+'.ejs');
const locales=['en','nl','fr','ckb','kmr','ar'];
function mapFrom(source,name){
 const anchor='const '+name+'=';
 const start=source.indexOf(anchor);
 assert.ok(start>=0,name);
 const json=source.slice(start+anchor.length).match(/^\{.*?\};/);
 assert.ok(json,name);
 return JSON.parse(json[0].slice(0,-1));
}
function renderFragment(source,mapName,expression,locale){
 const start=source.indexOf('const '+mapName+'=');
 const end=source.indexOf('%>',start);
 assert.ok(start>=0&&end>start,mapName);
 return ejs.render('<% '+source.slice(start,end)+' %><%- JSON.stringify('+expression+') %>',{locale});
}
const maps=[
 ['gift-cards','giftIssueCopyMap','giftIssueCopy'],
 ['newsletter','newsletterCopyMap','newsletterCopy'],
 ['reviews','reviewCopyMap','reviewCopy'],
 ['stories','storyCopyMap','storyCopy']
];
for(const locale of locales){
 test('Marketing copy resolves in '+locale+' without changing financial or publication state',()=>{
  for(const [file,mapName,expression] of maps){
   const source=view(file);
   const map=mapFrom(source,mapName);
   const copy=map[locale];
   assert.ok(copy,mapName+' '+locale);
   const values=typeof copy==='string'?[copy]:Object.values(copy);
   assert.ok(values.every(x=>typeof x==='string'&&x.trim()));
   assert.deepEqual(JSON.parse(renderFragment(source,mapName,expression,locale)),copy);
   if(locale!=='en')assert.notDeepEqual(copy,map.en);
  }
  assert.ok(mapFrom(view('reviews'),'reviewCopyMap')[locale].rating.includes('{rating}'));
 });
}
test('Coupon codes and mixed-script promotion search retain original submitted fields',()=>{
 const coupons=view('coupons'),bundles=view('bundles');
 assert.match(coupons,/name="code" dir="ltr" spellcheck="false"/);
 assert.match(coupons,/data-coupon-search dir="ltr"/);
 assert.match(bundles,/data-bundle-search dir="auto"/);
 assert.match(bundles,/name="productId<%= side %>"/);
 assert.match(bundles,/name="confirmRemove" value="yes" required/);
 assert.match(coupons,/action="\/admin\/coupons\/save"/);
 assert.match(coupons,/name="minSubtotal"/);
});
test('Gift credit remains distinct from collecting money and requires explicit verification',()=>{
 const gift=view('gift-cards');
 assert.match(gift,/name="confirmPayment" value="yes" required/);
 assert.match(gift,/name="confirmRefund" value="yes" required/);
 assert.match(gift,/<p data-no-translate><%= giftIssueCopy %><\/p>/);
 assert.match(mapFrom(gift,'giftIssueCopyMap').en,/does not collect payment/);
 assert.match(gift,/name="reason" dir="auto" required/);
 assert.match(gift,/action="\/admin\/gift-cards\/refund"/);
});
test('Newsletter saving and sending remain separate and review decisions retain revision checks',()=>{
 const newsletter=view('newsletter'),reviews=view('reviews');
 assert.match(newsletter,/action="\/admin\/newsletter\/create"/);
 assert.match(newsletter,/action="\/admin\/newsletter\/send-batch"/);
 assert.match(newsletter,/appearance.newsletter&&configured&&Number\(c.eligible\)>0/);
 assert.match(newsletter,/name="confirmSend" value="yes" required/);
 assert.match(newsletter,/name="subject" dir="auto"/);
 assert.match(newsletter,/name="body" dir="auto"/);
 assert.match(newsletter,/newsletterCopy\[0\]/);
 assert.match(reviews,/name="revision" value="<%= review.revision %>"/);
 assert.match(reviews,/review.status==='pending'/);
 assert.match(reviews,/reviewCopy.rating.replace\('\{rating\}',String\(review.rating\)\)/);
 assert.match(reviews,/aria-label="<%= reviewCopy.rating/);
});
test('Story editing retains scheduling, photo upload, safe link fields and accessible preview',()=>{
 const story=view('story-form');
 assert.match(story,/enctype="multipart\/form-data"/);
 for(const name of ['title','body'])assert.ok(story.includes('name="'+name+'" dir="auto"'));
 for(const name of ['linkUrl','imageUrl'])assert.ok(story.includes('name="'+name+'" dir="ltr" spellcheck="false"'));
 for(const name of ['publishedAt','expiresAt','image','productId','active','_csrf'])assert.ok(story.includes('name="'+name+'"'));
 assert.match(story,/data-story-product-preview/);
 assert.match(view('stories'),/storyCopy\[item.display_state\]/);
});
test('Marketing mutations remain manager protected and CSRF verified, with scoped mobile controls',()=>{
 const server=read('src/server.js');
 for(const route of ['/admin/coupons/save','/admin/coupons/delete','/admin/bundles','/admin/gift-cards/toggle','/admin/gift-cards/issue','/admin/gift-cards/refund','/admin/newsletter/create','/admin/newsletter/send-batch','/admin/reviews/moderate','/admin/stories/save','/admin/stories/delete']){
  const line=server.split('\n').find(l=>l.startsWith("app.post('"+route+"',requireManager,"));
  assert.ok(line&&line.includes('verifyCsrf'),route);
 }
 for(const file of ['manager-promotions-easy.css','manager-engagement-easy.css','manager-content-easy.css']){
  const css=read('public/css/'+file);
  for(const fragment of ['min-block-size:44px',':focus-visible','prefers-reduced-motion:reduce','overflow-wrap:anywhere'])assert.ok(css.includes(fragment),fragment);
 }
 assert.doesNotMatch(read('views/partials/admin-nav.ejs'),/\/admin\/license/);
});

test('newsletter renders both disabled and enabled modes, and sending requires provider plus eligible recipients',()=>{
 const source=view('newsletter');
 const campaign={id:1,subject:'Synthetic QA campaign',body:'Synthetic content only.',created_at:'2026-01-01',delivered:0,eligible:1,failed:0,uncertain:0};
 for(const locale of locales){
  for(const enabled of [false,true]){
   for(const configured of [false,true]){
    for(const eligible of [0,1]){
     const html=ejs.render(source,{locale,appearance:{newsletter:enabled},sendingConfigured:configured,draft:null,error:null,created:false,sent:'',subscriberCount:eligible,campaigns:[{...campaign,eligible}],formatDateTimeDisplay:v=>v,storeTimeZone:'Europe/Brussels',csrf:'synthetic',user:{role:'manager'},include:()=>''});
     assert.equal(html.includes('action="/admin/newsletter/create"'),enabled);
     const canSend=enabled&&configured&&eligible>0;
     assert.equal(html.includes('action="/admin/newsletter/send-batch"'),canSend);
     assert.equal(/name="confirmSend" value="yes" required/.test(html),canSend);
     if(enabled){
      assert.match(html,/name="subject" dir="auto" maxlength="140" minlength="5" required/);
      assert.match(html,/name="body" dir="auto"[^>]*required/);
     }
    }
   }
  }
 }
});
