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