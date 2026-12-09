import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {once} from 'node:events';

const fixture=name=>fs.readFileSync(new URL(`./fixtures/${name}`,import.meta.url));
let store,server,base,manager;
const originalFetch=globalThis.fetch;

before(async()=>{
  Object.assign(process.env,{NODE_ENV:'test',CLOUDFLARE_WORKER:'0',TEST_IMAGE_STORAGE_IN_DATABASE:'1',SEED_DEMO_DATA:'false',RATE_LIMIT_BACKEND:'memory-single-instance',TRUST_PROXY:'0'});
  for(const key of ['RESEND_API_KEY','EMAIL_FROM','MANAGER_EMAIL','MANAGER_PASSWORD','MOLLIE_API_KEY','AI_API_KEY'])delete process.env[key];
  globalThis.fetch=(input,options)=>{
    const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
    if(url.hostname!=='127.0.0.1')throw Error('FIX03_EXTERNAL_NETWORK_DISABLED');
    return originalFetch(input,options);
  };
  store=await import('../src/db.js');
  const {DUMMY_PASSWORD_HASH}=await import('../src/password-hashing.js');
  const id=await store.createUser('manager@fix03-upload.example.test',DUMMY_PASSWORD_HASH,'manager','Synthetic Upload Manager');
  await store.default.execute({sql:'UPDATE users SET mfa_enabled=1 WHERE id=?',args:[id]});
  const sid=await store.createSession(id),csrf=crypto.randomBytes(24).toString('base64url');await store.setSessionCsrf(sid,csrf);manager={sid,csrf};
  const {default:app}=await import('../src/server.js');server=app.listen(0,'127.0.0.1');await once(server,'listening');base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  if(store)await store.default.close();globalThis.fetch=originalFetch;
});

async function state() {
  const assets=(await store.default.execute('SELECT path,content_type,length(data) AS bytes FROM uploaded_assets ORDER BY path')).rows.map(row=>({...row}));
  const quota=(await store.default.execute('SELECT used_bytes FROM asset_storage_quota WHERE id=1')).rows[0].used_bytes;
  return {assets,quota,logo:await store.getSetting('appearance_logo','')};
}
async function upload(bytes,mime) {
  const body=new FormData();
  for(const [key,value] of Object.entries({_csrf:manager.csrf,brandPrimary:'#244C40',brandAccent:'#D8B68A',font:'inter',freeShippingMinimum:'0'}))body.set(key,value);
  body.set('shopLogo',new Blob([bytes],{type:mime}),'synthetic-image');
  const response=await fetch(base+'/admin/appearance',{method:'POST',headers:{cookie:`sid=${manager.sid}`},body,redirect:'manual'});
  await response.arrayBuffer();return response;
}

for(const [filename,mime,extension] of [['r19-sample.png','image/png','png'],['r19-progressive.jpg','image/jpeg','jpg'],['r19-alpha.webp','image/webp','webp']]) {
  test(`SEC003 actual Manager upload accepts ${filename} and stores the original complete image`,async()=>{
    const bytes=fixture(filename),response=await upload(bytes,mime);
    assert.equal(response.status,303);assert.equal(response.headers.get('location'),'/admin/appearance?saved=1');
    const current=await state();assert.match(current.logo,new RegExp(`^/uploads/[a-f0-9]{32}\\.${extension}$`));
    const asset=(await store.default.execute({sql:'SELECT data,content_type FROM uploaded_assets WHERE path=?',args:[current.logo]})).rows[0];
    assert.equal(asset.content_type,mime);assert.deepEqual(Buffer.from(asset.data),bytes);
    assert.equal(current.assets.length,1);assert.equal(Number(current.quota),bytes.length);
  });
}

const invalidImages=[
  ['33-byte PNG header only','image/png',()=>fixture('r19-sample.png').subarray(0,33)],
  ['PNG corrupted chunk','image/png',()=>{const bytes=fixture('r19-sample.png');bytes[bytes.length-5]^=1;return bytes;}],
  ['JPEG missing scan/end','image/jpeg',()=>fixture('r19-sample.jpg').subarray(0,300)],
  ['WebP extended header without frame','image/webp',()=>{const bytes=Buffer.from(fixture('r19-alpha.webp').subarray(0,30));bytes.writeUInt32LE(22,4);return bytes;}]
];
for(const [name,mime,bytes] of invalidImages) {
  test(`SEC003 actual Manager upload rejects ${name} without changing logo, media or quota`,async()=>{
    const previous=await state(),response=await upload(bytes(),mime);
    assert.equal(response.status,400);assert.deepEqual(await state(),previous);
  });
}

test('Manager can publish linked homepage products, upload custom photos, swap, remove and reject stale/invalid links',async()=>{
  const {spotlightSlotRevision}=await import('../src/home-spotlight.js');
  const empty=spotlightSlotRevision(['','','']);
  const makeProduct=async(name,slug)=>{
    const image=await store.getSetting('appearance_logo','');
    assert.match(image,/^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp)$/);
    return store.adminCreateOrUpdateProduct({name,slug,shortDescription:'Synthetic item',description:'Synthetic',imageUrl:image,galleryImages:[image],priceCents:2500,costPriceCents:1000,sku:slug.toUpperCase(),stock:3,reorderLevel:0,categoryId:null,tags:'',featured:false,active:true,automaticDiscountPercent:0,variants:[],variantOptionName:'Size',variantOptionName2:''});
  };
  const idA=await makeProduct('Spotlight fixture A','spotlight-fixture-a'),idB=await makeProduct('Spotlight fixture B','spotlight-fixture-b');
  const request=async(fields,image)=>{
    const body=new FormData();for(const [k,v] of Object.entries({_csrf:manager.csrf,...fields}))body.set(k,String(v));
    if(image)body.set('spotlightImage',new Blob([image],{type:'image/png'}),'fixture.png');
    const res=await fetch(base+'/admin/branding/spotlight',{method:'POST',headers:{cookie:`sid=${manager.sid}`},body,redirect:'manual'});
    return {status:res.status,text:await res.text()};
  };
  const managerPage=await fetch(base+'/admin/branding',{headers:{cookie:`sid=${manager.sid}`}});
  assert.equal(managerPage.status,200);assert.match(await managerPage.text(),/name="productId"/);
  assert.equal((await request({spotlightAction:'save',slot:1,expectedRevision:empty,productId:idA,alt:''})).status,303);
  const a=spotlightSlotRevision(['','',String(idA)]);
  assert.equal((await request({spotlightAction:'save',slot:2,expectedRevision:empty,productId:idA,alt:''})).status,400);
  assert.equal((await request({spotlightAction:'save',slot:2,expectedRevision:empty,productId:idB,alt:'Custom preview'},fixture('r19-sample.png'))).status,303);
  const custom=await store.getSetting('hero_spotlight_image_2','');
  assert.match(custom,/^\/uploads\/[a-f0-9]{32}\.png$/);
  const b=spotlightSlotRevision([custom,'Custom preview',String(idB)]);
  let home=await (await fetch(base+'/')).text();
  assert.match(home,/href="\/product\/spotlight-fixture-a"/);
  assert.match(home,/href="\/product\/spotlight-fixture-b"/);
  assert.ok(home.includes(custom));
  assert.equal((await request({spotlightAction:'move',slot:1,targetSlot:2,expectedRevision:a,expectedTargetRevision:b})).status,303);
  assert.equal(await store.getSetting('hero_spotlight_product_1',''),String(idB));
  assert.equal(await store.getSetting('hero_spotlight_product_2',''),String(idA));
  assert.equal((await request({spotlightAction:'remove',slot:1,expectedRevision:a})).status,409);
  await store.default.execute({sql:'UPDATE products SET active=0 WHERE id=?',args:[idB]});
  home=await (await fetch(base+'/')).text();
  assert.doesNotMatch(home,/href="\/product\/spotlight-fixture-b"/);
  assert.equal((await request({spotlightAction:'remove',slot:1,expectedRevision:b})).status,303);
  assert.equal(await store.getSetting('hero_spotlight_product_1',''),'');
  assert.equal((await store.default.execute({sql:'SELECT path FROM uploaded_assets WHERE path=?',args:[custom]})).rows.length,0);
  assert.equal((await request({spotlightAction:'remove',slot:2,expectedRevision:a})).status,303);
});

test('real Manager product create saves all six multipart photos; public gallery exposes six working images',async()=>{
  const body=new FormData();
  const fields={_csrf:manager.csrf,name:'Six-photo fixture',price:'35.00',costPrice:'10.00',stock:'8',reorderLevel:'0',automaticDiscountPercent:'0',sku:'SIX-PHOTO-FIXTURE',active:'on',newArrivalMode:'automatic'};
  for(const [key,value] of Object.entries(fields))body.set(key,value);
  const bytes=fixture('r19-sample.png');
  body.set('image',new Blob([bytes],{type:'image/png'}),'cover.png');
  for(let i=1;i<=5;i++)body.append('galleryImages',new Blob([bytes],{type:'image/png'}),'angle-'+i+'.png');
  const response=await fetch(base+'/admin/products/save',{method:'POST',headers:{cookie:`sid=${manager.sid}`},body,redirect:'manual'});
  const html=await response.text();
  assert.equal(response.status,303,html.slice(0,500));
  const product=await store.getProductBySlug('six-photo-fixture');
  assert.ok(product);
  const images=await store.listProductImages(product.id);
  assert.equal(images.length,6);
  assert.equal(new Set(images.map(image=>image.image_url)).size,6);
  assert.equal(images.filter(image=>Number(image.is_primary)===1).length,1);
  const page=await fetch(base+'/product/'+product.slug);
  assert.equal(page.status,200);
  const publicHtml=await page.text();
  assert.equal((publicHtml.match(/<button\b[^>]*data-gallery-image\b[^>]*>/g)||[]).length,6);
  for(const image of images){
    const asset=await fetch(base+image.image_url);assert.equal(asset.status,200);
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()),bytes);
  }
  const managerPage=await fetch(base+'/admin/products/'+product.id+'/edit',{headers:{cookie:`sid=${manager.sid}`}});
  assert.equal(managerPage.status,200);assert.match(await managerPage.text(),/data-current-gallery-count="6"/);
});

test('real Manager can extend an existing two-photo product to six without replacing stored photos',async()=>{
  const bytes=fixture('r19-alpha.webp');
  const fields={_csrf:manager.csrf,name:'Extend-photo fixture',price:'35.00',costPrice:'10.00',stock:'8',reorderLevel:'0',automaticDiscountPercent:'0',sku:'EXTEND-PHOTO-FIXTURE',active:'on',newArrivalMode:'automatic'};
  const submit=async(extra,photos,cover)=>{
    const body=new FormData();
    if(extra.id&&!Object.hasOwn(extra,'inventoryFingerprint')){
      const page=await fetch(base+'/admin/products/'+extra.id+'/edit',{headers:{cookie:`sid=${manager.sid}`}});
      assert.equal(page.status,200);const fingerprint=(await page.text()).match(/name="inventoryFingerprint" value="([a-f0-9]{64})"/);
      assert.ok(fingerprint);extra={...extra,inventoryFingerprint:fingerprint[1]};
    }
    for(const [key,value] of Object.entries({...fields,...extra})){
      if(Array.isArray(value)){for(const entry of value)body.append(key,String(entry));}
      else body.set(key,String(value));
    }
    if(cover)body.set('image',new Blob([bytes],{type:'image/webp'}),'cover.webp');
    for(let i=0;i<photos;i++)body.append('galleryImages',new Blob([bytes],{type:'image/webp'}),'photo-'+i+'.webp');
    const res=await fetch(base+'/admin/products/save',{method:'POST',headers:{cookie:`sid=${manager.sid}`},body,redirect:'manual'});
    return {status:res.status,body:await res.text()};
  };
  const first=await submit({},1,true);assert.equal(first.status,303,first.body.slice(0,500));
  const product=await store.getProductBySlug('extend-photo-fixture');
  assert.ok(product);
  const two=await store.listProductImages(product.id);
  assert.equal(two.length,2);
  const old=two.map(p=>p.image_url);
  const second=await submit({id:product.id,imageUrl:product.image_url,galleryExistingUrl:old,newArrivalMode:'keep'},4,false);
  assert.equal(second.status,303,second.body.slice(0,500));
  const six=await store.listProductImages(product.id);
  assert.equal(six.length,6);
  assert.deepEqual(six.slice(0,2).map(p=>p.image_url),old);
  const seventh=await submit({id:product.id,imageUrl:product.image_url,galleryExistingUrl:six.map(p=>p.image_url),newArrivalMode:'keep'},1,false);
  assert.equal(seventh.status,400);
  const afterReject=await store.listProductImages(product.id);
  assert.deepEqual(afterReject.map(p=>p.image_url),six.map(p=>p.image_url));
});

// Verify every main Manager page in an authenticated isolated HTTP session.
test('all twenty manager navigation destinations and both create forms render without server errors',async()=>{
  for(const path of ['/admin','/admin/products','/admin/categories','/admin/orders','/admin/returns','/admin/customers','/admin/coupons','/admin/bundles','/admin/gift-cards','/admin/newsletter','/admin/reviews','/admin/stories','/admin/appearance','/admin/branding','/admin/settings','/admin/e-invoicing','/admin/staff','/admin/audit','/admin/gdpr','/admin/license','/admin/products/new','/admin/stories/new']){
    const response=await fetch(base+path,{headers:{cookie:`sid=${manager.sid}`},redirect:'manual'});
    const html=await response.text();
    assert.equal(response.status,200,path+' '+html.slice(0,180));
    assert.match(html,/data-manager-nav\b/,path);
    assert.match(html,/id="manager-page-content"/,path);
    assert.match(html,/manager-workspace-easy\.js/,path);
    assert.doesNotMatch(html,/<title>[^<]*(?:Error|Sign in)/i,path);
  }
});

test('invalid manager sale returns a field-specific recovery link and warns about reselecting files',async()=>{
 const body=new FormData();
 for(const [key,value] of Object.entries({_csrf:manager.csrf,name:'Recovery fixture',price:'35.00',costPrice:'10.00',stock:'8',reorderLevel:'0',automaticDiscountPercent:'0',salePrice:'40.00',active:'on',newArrivalMode:'automatic'}))body.set(key,value);
 body.set('image',new Blob([fixture('r19-sample.png')],{type:'image/png'}),'cover.png');
 const response=await fetch(base+'/admin/products/save',{method:'POST',headers:{cookie:`sid=${manager.sid}`},body,redirect:'manual'});
 const html=await response.text();
 assert.equal(response.status,400);
 assert.match(html,/data-product-error-summary/);
 assert.match(html,/href="#product-promotions"/);
 assert.match(html,/Select the uploaded photos again after a failed save/);
 assert.match(html,/value="Recovery fixture"/);
 assert.ok(!(await store.getProductBySlug('recovery-fixture')));
});
test('Manager category create, photo, hierarchy, hidden product filtering, invalid edits and safe delete work over HTTP',async()=>{
 const submit=async(fields,photo=false)=>{
   const body=new FormData();
   for(const [key,value] of Object.entries({_csrf:manager.csrf,...fields}))body.set(key,String(value));
   if(photo)body.set('image',new Blob([fixture('r19-sample.png')],{type:'image/png'}),'category.png');
   const res=await fetch(base+'/admin/categories/save',{method:'POST',headers:{cookie:'sid='+manager.sid},body,redirect:'manual'});
   return {status:res.status,html:await res.text()};
 };
 const remove=async id=>{const res=await fetch(base+'/admin/categories/delete',{method:'POST',headers:{cookie:'sid='+manager.sid,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:manager.csrf,id:String(id)}),redirect:'manual'});return {status:res.status,html:await res.text()};};
 const parentResponse=await submit({name:'Category parent fixture',description:'Parent description',sortOrder:'4',active:'on'},true);
 assert.equal(parentResponse.status,303,parentResponse.html.slice(0,250));
 const parent=(await store.listCategories()).find(c=>c.name==='Category parent fixture');
 assert.ok(parent);assert.match(parent.image_url,/^\/uploads\/[a-f0-9]{32}\.png$/);
 assert.equal(Number(parent.sort_order),4);
 assert.equal((await fetch(base+parent.image_url)).status,200);
 const newChild=await fetch(base+'/admin/categories?parent='+parent.id,{headers:{cookie:'sid='+manager.sid}});
 assert.equal(newChild.status,200);assert.match(await newChild.text(),new RegExp('value="'+parent.id+'" selected'));
 assert.equal((await submit({name:'Category child fixture',parentId:parent.id,sortOrder:'2',active:'on'})).status,303);
 const child=(await store.listCategories()).find(c=>c.name==='Category child fixture');
 assert.ok(child);assert.equal(Number(child.parent_id),Number(parent.id));
 const product=await store.getProductBySlug('six-photo-fixture');assert.ok(product);
 await store.default.execute({sql:'UPDATE products SET category_id=? WHERE id=?',args:[Number(child.id),Number(product.id)]});
 assert.ok((await store.listProducts({category:parent.slug})).some(p=>Number(p.id)===Number(product.id)));
 assert.equal((await submit({id:parent.id,name:parent.name,sortOrder:'4',description:'Parent description',imageUrl:parent.image_url})).status,303);
 assert.equal((await store.listProducts({category:parent.slug})).length,0);
 assert.equal(await store.countProducts({category:parent.slug}),0);
 const privateQuery={category:parent.slug,onlyActive:false,includeHiddenCategories:true};
 assert.ok((await store.listProducts(privateQuery)).some(p=>Number(p.id)===Number(product.id)));
 assert.equal(await store.countProducts(privateQuery),1);
 const managerList=await fetch(base+'/admin/products?category='+encodeURIComponent(parent.slug),{headers:{cookie:'sid='+manager.sid}});
 assert.equal(managerList.status,200);assert.match(await managerList.text(),/Six-photo fixture/);
 const categoryList=await fetch(base+'/admin/categories',{headers:{cookie:'sid='+manager.sid}});
 assert.equal(categoryList.status,200);assert.match(await categoryList.text(),/Hidden by parent/);
 const cycle=await submit({id:parent.id,name:parent.name,parentId:child.id,sortOrder:'4',imageUrl:parent.image_url,active:'on'});
 assert.equal(cycle.status,400);assert.match(cycle.html,/cannot be its own parent or a descendant/);
 const invalid=await submit({id:child.id,name:child.name,parentId:parent.id,sortOrder:'1.5',active:'on'});
 assert.equal(invalid.status,400);assert.match(invalid.html,/Display order must be a whole number/);
 assert.match(invalid.html,/value="1.5"/);
 assert.equal((await remove(parent.id)).status,400);
 assert.equal((await remove(child.id)).status,303);
 assert.equal((await store.getProductBySlug('six-photo-fixture')).category_id,null);
 assert.equal((await remove(parent.id)).status,303);
 assert.ok(!(await store.listCategories()).some(c=>Number(c.id)===Number(parent.id)));
 assert.equal((await fetch(base+parent.image_url)).status,404);
});

test('Manager cash and return actions require real confirmations, reject excessive refunds and update inventory once over HTTP',async()=>{
 const p=await store.getProductBySlug('six-photo-fixture');assert.ok(p);
 const before=Number((await store.getProductById(p.id)).stock);
 const orderResult=await store.createOrderAtomic({userId:null,email:'after-sales@example.invalid',customerPhone:'+32412345678',items:[{productId:p.id,quantity:3}],shipping:{name:'After-sales fixture',address:'Fixture street 1',city:'Brussels',postalCode:'1000',country:'BE'},currency:'EUR',paymentProvider:'cash_on_delivery',clientToken:crypto.randomBytes(24).toString('base64url'),termsAcceptedAt:new Date().toISOString()});
 const id=orderResult.orderId;
 const post=async(path,fields)=>{const response=await fetch(base+path,{method:'POST',headers:{cookie:'sid='+manager.sid,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:manager.csrf,...fields}),redirect:'manual'});await response.arrayBuffer();assert.equal(response.status,303);return response.headers.get('location');};
 const status=async(state,extra={})=>post('/admin/orders/status',{id:String(id),status:state,...extra});
 await status('processing');await status('shipped');
 assert.match(await status('completed'),/cash-confirmation/);
 assert.equal((await store.getOrder(id)).status,'shipped');
 assert.match(await status('completed',{confirmCashReceived:'no'}),/cash-confirmation/);
 await status('completed',{confirmCashReceived:'yes'});
 let order=await store.getOrder(id);assert.equal(order.status,'completed');
 assert.equal(order.payment_reference,'cash_received:'+id);
 assert.equal(Number((await store.getProductById(p.id)).stock),before-3);
 await status('completed',{confirmCashReceived:'yes'});
 assert.equal(Number((await store.getProductById(p.id)).stock),before-3);
 const request=type=>store.createOrderReturnRequest({orderId:id,userId:null,orderItemId:order.items[0].id,quantity:1,requestType:type,reason:'Fixture reason for return'});
 const refund=await request('refund'),exchange=await request('exchange'),physical=await request('return');
 const act=(rid,action,fields={})=>post('/admin/returns/'+rid+'/action',{action,...fields});
 assert.match(await act(refund,'reject',{managerNote:'x'}),/reason=note/);
 assert.equal((await store.getOrderReturn(refund)).status,'requested');
 await act(refund,'approve');
 assert.match(await act(refund,'record_refund',{refundAmount:'35.00',refundMethod:'cash'}),/reason=confirmation/);
 assert.equal((await store.getOrderReturn(refund)).status,'approved');
 assert.match(await act(refund,'record_refund',{refundAmount:'35.00',refundMethod:'bank_transfer',refundConfirmed:'yes'}),/reason=reference/);
 assert.match(await act(refund,'record_refund',{refundAmount:'99999.00',refundMethod:'cash',refundConfirmed:'yes'}),/reason=maximum/);
 const refundRow=(await store.listOrderReturnRequests({status:'approved'})).find(row=>Number(row.id)===Number(refund));
 assert.ok(refundRow&&Number(refundRow.refund_max_cents)>0);
 const refundAmount=(Number(refundRow.refund_max_cents)/100).toFixed(2);
 assert.match(await act(refund,'record_refund',{refundAmount,refundMethod:'cash',refundConfirmed:'yes'}),/result=updated/);
 const recorded=await store.getOrderReturn(refund);
 assert.equal(recorded.status,'refund_recorded');
 assert.equal(Number(recorded.refund_amount_cents),Number(refundRow.refund_max_cents));
 assert.match(await act(refund,'record_refund',{refundAmount,refundMethod:'cash',refundConfirmed:'yes'}),/result=error/);
 await act(exchange,'approve');
 assert.match(await act(exchange,'receive',{restockReturnedItem:'on'}),/reason=confirmation/);
 assert.equal(Number((await store.getProductById(p.id)).stock),before-3);
 assert.match(await act(exchange,'receive',{inspectionConfirmed:'yes',restockReturnedItem:'on'}),/result=updated/);
 assert.equal(Number((await store.getProductById(p.id)).stock),before-2);
 assert.match(await act(exchange,'receive',{inspectionConfirmed:'yes',restockReturnedItem:'on'}),/result=error/);
 assert.equal(Number((await store.getProductById(p.id)).stock),before-2);
 assert.match(await act(exchange,'dispatch_exchange',{exchangeReference:'TRACK-FIXTURE'}),/reason=confirmation/);
 await act(exchange,'dispatch_exchange',{exchangeReference:'TRACK-FIXTURE',exchangeDispatched:'yes'});
 assert.equal((await store.getOrderReturn(exchange)).status,'exchange_sent');
 assert.equal(Number((await store.getProductById(p.id)).stock),before-3);
 assert.match(await act(exchange,'dispatch_exchange',{exchangeReference:'TRACK-FIXTURE',exchangeDispatched:'yes'}),/result=error/);
 assert.equal(Number((await store.getProductById(p.id)).stock),before-3);
 assert.match(await act(exchange,'complete_exchange'),/reason=confirmation/);
 await act(exchange,'complete_exchange',{exchangeDelivered:'yes'});
 assert.equal((await store.getOrderReturn(exchange)).status,'completed');
 await act(physical,'approve');
 await act(physical,'receive',{inspectionConfirmed:'yes'});
 assert.equal((await store.getOrderReturn(physical)).status,'item_received');
 assert.equal(Number((await store.getProductById(p.id)).stock),before-3);
 const page=await fetch(base+'/admin/returns',{headers:{cookie:'sid='+manager.sid}});assert.equal(page.status,200);
 const html=await page.text();assert.match(html,/manager-return-tabs/);assert.match(html,/name="refundConfirmed"/);
});


test('Manager can filter registered customers, manage coupons and choose actual bundle products over HTTP',async()=>{
 const {DUMMY_PASSWORD_HASH}=await import('../src/password-hashing.js');
 const pending=await store.createUser('pending-promo@example.invalid',DUMMY_PASSWORD_HASH,'customer','Promo Pending Fixture');
 const verified=await store.createUser('verified-promo@example.invalid',DUMMY_PASSWORD_HASH,'customer','Promo Verified Fixture');
 await store.default.execute({sql:'UPDATE users SET email_verification_required=1,email_verified_at=NULL WHERE id=?',args:[pending]});
 const get=async path=>{const response=await fetch(base+path,{headers:{cookie:'sid='+manager.sid}});assert.equal(response.status,200,path);return response.text();};
 const post=async(path,fields)=>{const response=await fetch(base+path,{method:'POST',headers:{cookie:'sid='+manager.sid,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:manager.csrf,...fields}),redirect:'manual'});return {status:response.status,html:await response.text(),location:response.headers.get('location')};};
 const pendingHtml=await get('/admin/customers?search=Promo&accountStatus=pending');
 assert.match(pendingHtml,/pending-promo@example.invalid/);assert.doesNotMatch(pendingHtml,/verified-promo@example.invalid/);
 const verifiedHtml=await get('/admin/customers?search=Promo&accountStatus=verified');
 assert.match(verifiedHtml,/verified-promo@example.invalid/);assert.doesNotMatch(verifiedHtml,/pending-promo@example.invalid/);
 assert.equal(await store.countCustomers('Promo','pending'),1);assert.equal(await store.countCustomers('Promo','verified'),1);
 const fields={code:'PROMO-FIXTURE',type:'fixed',value:'12.50',minSubtotal:'30.00',expiresAt:'',active:'on'};
 let result=await post('/admin/coupons/save',fields);assert.equal(result.status,303,result.html.slice(0,400));
 const coupon=(await store.listCoupons()).find(c=>c.code==='PROMO-FIXTURE');assert.ok(coupon);assert.equal(Number(coupon.value),1250);
 assert.equal(Number(coupon.min_subtotal_cents),3000);
 result=await post('/admin/coupons/save',fields);assert.equal(result.status,400);assert.match(result.html,/already exists/);assert.match(result.html,/value="12.50"/);
 result=await post('/admin/coupons/save',{...fields,id:String(coupon.id),type:'percent',value:'101'});assert.equal(result.status,400);assert.match(result.html,/value="101"/);
 assert.equal(Number((await store.getCouponById(coupon.id)).value),1250);
 result=await post('/admin/coupons/save',{id:String(coupon.id),code:fields.code,type:'percent',value:'15',minSubtotal:'30.00',expiresAt:'2000-01-01T10:00',active:'on'});assert.equal(result.status,303,result.html.slice(0,300));
 assert.equal(Number((await store.getCouponById(coupon.id)).value),15);
 assert.match(await get('/admin/coupons'),/Expired/);
 assert.equal((await post('/admin/coupons/delete',{id:String(coupon.id)})).status,303);
 assert.ok(!(await store.getCouponById(coupon.id)));
 const a=await store.getProductBySlug('six-photo-fixture'),b=await store.getProductBySlug('extend-photo-fixture');
 assert.ok(a&&b&&Number(a.active)&&Number(b.active));
 const bundleHtml=await get('/admin/bundles');
 assert.match(bundleHtml,/name="productIdA"/);assert.match(bundleHtml,/Six-photo fixture/);assert.match(bundleHtml,/Extend-photo fixture/);
 const offer={bundleAction:'save',productIdA:String(a.id),productIdB:String(b.id),discountPercent:'25',enabled:'on'};
 result=await post('/admin/bundles',offer);assert.equal(result.status,303,result.html.slice(0,300));
 const stored=await store.getSetting('bundle_rules_json','[]');assert.deepEqual(JSON.parse(stored),[{productIds:[Number(a.id),Number(b.id)],discountPercent:25}]);
 assert.equal(await store.getSetting('feature_bundle_enabled','0'),'1');
 assert.equal((await post('/admin/bundles',{...offer,productIdB:String(a.id)})).status,400);
 assert.equal((await post('/admin/bundles',{...offer,discountPercent:'51'})).status,400);
 assert.equal((await post('/admin/bundles',{bundleAction:'remove'})).status,400);
 assert.equal(await store.getSetting('bundle_rules_json','[]'),stored);
 result=await post('/admin/bundles',{bundleAction:'remove',confirmRemove:'yes'});assert.equal(result.status,303,result.html.slice(0,300));
 assert.deepEqual(JSON.parse(await store.getSetting('bundle_rules_json','[]')),[]);
 assert.equal(await store.getSetting('feature_bundle_enabled','0'),'0');
});


test('Manager gift-card confirmation, private issuance and ledger; review moderation rejects stale decisions',async()=>{
 const get=async path=>{const response=await fetch(base+path,{headers:{cookie:'sid='+manager.sid}});return {status:response.status,html:await response.text()};};
 const post=async(path,fields)=>{const response=await fetch(base+path,{method:'POST',headers:{cookie:'sid='+manager.sid,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:manager.csrf,...fields}),redirect:'manual'});return {status:response.status,html:await response.text(),location:response.headers.get('location'),cache:response.headers.get('cache-control')};};
 const before=(await store.listGiftCards()).length;
 assert.equal((await post('/admin/gift-cards/toggle',{enabled:'on'})).status,303);
 const denied=await post('/admin/gift-cards/issue',{amount:'25.00'});
 assert.equal(denied.status,400);assert.equal((await store.listGiftCards()).length,before);
 const issued=await post('/admin/gift-cards/issue',{amount:'25.00',confirmPayment:'yes'});
 assert.equal(issued.status,200,issued.html.slice(0,300));assert.match(issued.cache,/no-store/);
 const code=issued.html.match(/SEGC-[A-F0-9]{48}/)?.[0];assert.ok(code);
 const card=(await store.listGiftCards())[0];assert.equal(Number(card.original_amount_cents),2500);
 const ledger=await get('/admin/gift-cards?card='+card.id);
 assert.equal(ledger.status,200);assert.match(ledger.html,/Manager-issued credit/);assert.ok(!ledger.html.includes(code));
 assert.equal((await post('/admin/gift-cards/refund',{orderId:'1',reason:'Fixture refund reason'})).status,400);
 assert.equal((await post('/admin/gift-cards/toggle',{})).status,303);
 assert.equal((await post('/admin/gift-cards/issue',{amount:'25.00',confirmPayment:'yes'})).status,400);
 const p=await store.getProductBySlug('six-photo-fixture');
 const {DUMMY_PASSWORD_HASH}=await import('../src/password-hashing.js');
 const userId=await store.createUser('review-fixture@example.invalid',DUMMY_PASSWORD_HASH,'customer','Review Fixture');
 const inserted=await store.default.execute({sql:"INSERT INTO product_reviews(product_id,user_id,rating,title,body,status) VALUES(?,?,?,?,?,'pending')",args:[p.id,userId,4,'Original review','The original synthetic review content.']});
 const rid=Number(inserted.lastInsertRowid);
 const engagement=await import('../src/customer-engagement.js');
 const original=(await engagement.pendingReviews()).find(r=>Number(r.id)===rid);
 const rev=engagement.reviewModerationRevision(original);
 assert.match((await get('/admin/reviews')).html,new RegExp(rev));
 await store.default.execute({sql:'UPDATE product_reviews SET body=? WHERE id=?',args:['Changed synthetic review content.',rid]});
 const stale=await post('/admin/reviews/moderate',{reviewId:String(rid),action:'approved',revision:rev});
 assert.match(stale.location,/notice=invalid/);
 assert.equal((await engagement.visibleReviews(p.id)).some(r=>Number(r.id)===rid),false);
 const changed=(await engagement.pendingReviews()).find(r=>Number(r.id)===rid);
 const revision=engagement.reviewModerationRevision(changed);
 const approved=await post('/admin/reviews/moderate',{reviewId:String(rid),action:'approved',revision});
 assert.match(approved.location,/notice=saved/);
 assert.equal((await engagement.visibleReviews(p.id)).some(r=>Number(r.id)===rid),true);
 assert.match((await get('/admin/reviews?status=approved')).html,/Changed synthetic review content/);
 assert.match((await post('/admin/reviews/moderate',{reviewId:String(rid),action:'rejected',revision})).location,/notice=invalid/);
 assert.equal((await engagement.reviewModerationCounts()).approved,1);
});

test('newsletter draft, eligibility counters and no-send guard operate without external email',async()=>{
 const engagement=await import('../src/customer-engagement.js');
 const managerId=Number((await store.default.execute("SELECT id FROM users WHERE role='manager' LIMIT 1")).rows[0].id);
 const id=Number(await engagement.createNewsletterCampaign({subject:'Fixture campaign',body:'Synthetic campaign message never sent to real recipients.',userId:managerId}));
 const ticket=await engagement.subscribeNewsletter('newsletter-fixture@example.invalid');
 assert.equal(await engagement.newsletterSubscriberCount(),0);
 assert.equal(await engagement.confirmNewsletter(ticket.token),true);
 const row=(await engagement.listNewsletterCampaigns()).find(c=>Number(c.id)===id);
 assert.equal(Number(row.eligible),1);assert.equal(Number(row.delivered),0);assert.equal(Number(row.uncertain),0);
 const page=await fetch(base+'/admin/newsletter',{headers:{cookie:'sid='+manager.sid}});
 assert.equal(page.status,200);const html=await page.text();assert.match(html,/Fixture campaign/);assert.match(html,/Not configured/);
 assert.equal((await store.default.execute('SELECT COUNT(*) AS n FROM newsletter_deliveries')).rows[0].n,0);
});


test('Manager stories retain failed input, filter publication windows, link actual products and remove obsolete photos',async()=>{
 const {formatDateTimeLocal}=await import('../src/security.js');
 const date=delta=>formatDateTimeLocal(new Date(Date.now()+delta*60*60*1000),'Europe/Brussels');
 const p=await store.getProductBySlug('six-photo-fixture');assert.ok(p);
 const get=async path=>{const r=await fetch(base+path,{headers:{cookie:'sid='+manager.sid}});return {status:r.status,html:await r.text()};};
 const save=async(fields,photo=false)=>{
   const body=new FormData();for(const [key,value] of Object.entries({_csrf:manager.csrf,...fields}))body.set(key,String(value));
   if(photo)body.set('image',new Blob([fixture('r19-sample.png')],{type:'image/png'}),'story.png');
   const r=await fetch(base+'/admin/stories/save',{method:'POST',headers:{cookie:'sid='+manager.sid},body,redirect:'manual'});return {status:r.status,html:await r.text()};
 };
 const data={title:'Manager story fixture',body:'Synthetic story content.',productId:String(p.id),imageUrl:'',linkUrl:'',publishedAt:date(-2),expiresAt:date(24),active:'on'};
 const bad=await save({...data,expiresAt:date(-3)});assert.equal(bad.status,400);assert.match(bad.html,/Manager story fixture/);assert.match(bad.html,new RegExp('value="'+p.id+'"[^>]*selected'));
 const created=await save(data,true);assert.equal(created.status,303,created.html.slice(0,300));
 const story=(await store.listStories()).find(s=>s.title===data.title);assert.ok(story);
 assert.equal(Number(story.product_id),Number(p.id));
 assert.ok((await store.getActiveStories()).some(s=>Number(s.id)===Number(story.id)));
 assert.match((await get('/admin/stories?status=live')).html,/Manager story fixture/);
 const scheduled=await save({...data,id:String(story.id),imageUrl:story.image_url,publishedAt:date(24),expiresAt:date(48)});
 assert.equal(scheduled.status,303,scheduled.html.slice(0,300));
 assert.match((await get('/admin/stories?status=scheduled')).html,/Manager story fixture/);
 assert.ok(!(await store.getActiveStories()).some(s=>Number(s.id)===Number(story.id)));
 const conflicting=await save({...data,id:String(story.id),linkUrl:'/shop',imageUrl:story.image_url});assert.equal(conflicting.status,400);assert.match(conflicting.html,/either a product or a custom link/);
 const changed=await save({...data,id:String(story.id),imageUrl:'',productId:'',linkUrl:'/shop',publishedAt:date(-48),expiresAt:date(-24)});
 assert.equal(changed.status,303,changed.html.slice(0,300));
 assert.match((await get('/admin/stories?status=expired')).html,/Manager story fixture/);
 assert.equal((await fetch(base+story.image_url)).status,404);
 const deleted=await fetch(base+'/admin/stories/delete',{method:'POST',headers:{cookie:'sid='+manager.sid,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({_csrf:manager.csrf,id:String(story.id)}),redirect:'manual'});await deleted.arrayBuffer();assert.equal(deleted.status,303);
 assert.ok(!(await store.getStory(story.id)));
});

test('Manager Design Studio saves major-unit threshold, rejects unreadable colours and keeps legacy inputs working',async()=>{
 const post=async(fields)=>{const body=new FormData();for(const [k,v] of Object.entries({_csrf:manager.csrf,brandPrimary:'#244C40',brandAccent:'#D8B68A',font:'inter',...fields}))body.set(k,v);
 const response=await fetch(base+'/admin/appearance',{method:'POST',headers:{cookie:'sid='+manager.sid},body,redirect:'manual'});return {status:response.status,html:await response.text()};};
 const valid=await post({freeShippingAmount:'75.50'});assert.equal(valid.status,303,valid.html.slice(0,300));assert.equal(await store.getSetting('appearance_free_shipping_minimum'),'7550');
 const invalid=await post({brandPrimary:'#FFFFFF',freeShippingAmount:'85.00'});assert.equal(invalid.status,400);assert.match(invalid.html,/value="85.00"/);assert.equal(await store.getSetting('appearance_free_shipping_minimum'),'7550');
 assert.equal((await post({freeShippingAmount:'-5'})).status,400);
 assert.equal((await post({freeShippingMinimum:'0'})).status,303);assert.equal(await store.getSetting('appearance_free_shipping_minimum'),'0');
});


test('manager HTTP edit rejects a stale or missing inventory fingerprint without losing restocked units',async()=>{
 const product=await store.getProductBySlug('six-photo-fixture');
 assert.ok(product);
 const edit=await fetch(base+'/admin/products/'+product.id+'/edit',{headers:{cookie:`sid=${manager.sid}`}});
 const token=(await edit.text()).match(/name="inventoryFingerprint" value="([a-f0-9]{64})"/)?.[1];assert.ok(token);
 const original=Number(product.stock);
 await store.restockProduct(product.id,2);
 for(const fingerprint of [undefined,token]){
  const body=new FormData();
  const fields={_csrf:manager.csrf,id:product.id,name:product.name,price:'35.00',costPrice:'10.00',stock:String(original),reorderLevel:'0',automaticDiscountPercent:'0',sku:product.sku,active:'on',newArrivalMode:'automatic',imageUrl:product.image_url};
  for(const [key,value] of Object.entries(fields))body.set(key,String(value));
  for(const image of await store.listProductImages(product.id))body.append('galleryExistingUrl',image.image_url);
  if(fingerprint)body.set('inventoryFingerprint',fingerprint);
  const response=await fetch(base+'/admin/products/save',{method:'POST',headers:{cookie:`sid=${manager.sid}`},body,redirect:'manual'});
  assert.equal(response.status,409);
  assert.match(await response.text(),/Inventory changed after this form was opened/);
  assert.equal(Number((await store.getProductById(product.id)).stock),original+2);
 }
});
