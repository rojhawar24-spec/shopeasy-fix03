import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {once} from 'node:events';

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

// Independent disposable database and process keep real rate limits intact.
test('Manager Design Studio saves major-unit threshold, rejects unreadable colours and keeps legacy inputs working',async()=>{
 const post=async(fields)=>{const body=new FormData();for(const [k,v] of Object.entries({_csrf:manager.csrf,brandPrimary:'#244C40',brandAccent:'#D8B68A',font:'inter',...fields}))body.set(k,v);
 const response=await fetch(base+'/admin/appearance',{method:'POST',headers:{cookie:'sid='+manager.sid},body,redirect:'manual'});return {status:response.status,html:await response.text()};};
 const valid=await post({freeShippingAmount:'75.50'});assert.equal(valid.status,303,valid.html.slice(0,300));assert.equal(await store.getSetting('appearance_free_shipping_minimum'),'7550');
 const invalid=await post({brandPrimary:'#FFFFFF',freeShippingAmount:'85.00'});assert.equal(invalid.status,400);assert.match(invalid.html,/value="85.00"/);assert.equal(await store.getSetting('appearance_free_shipping_minimum'),'7550');
 assert.equal((await post({freeShippingAmount:'-5'})).status,400);
 assert.equal((await post({freeShippingMinimum:'0'})).status,303);assert.equal(await store.getSetting('appearance_free_shipping_minimum'),'0');
});


test('manager HTTP edit rejects a stale or missing inventory fingerprint without losing restocked units',async()=>{
 const id=await store.adminCreateOrUpdateProduct({name:'Stock audit HTTP fixture',slug:'stock-audit-http-fixture',shortDescription:'Synthetic item',description:'Synthetic',imageUrl:'/assets/product-placeholder.svg',galleryImages:['/assets/product-placeholder.svg'],priceCents:3500,costPriceCents:1000,sku:'STOCK-AUDIT-HTTP',stock:8,reorderLevel:0,categoryId:null,tags:'',featured:false,active:true,automaticDiscountPercent:0,variants:[],variantOptionName:'Size',variantOptionName2:''});
 const product=await store.getProductById(id);
 assert.ok(product);
 const edit=await fetch(base+'/admin/products/'+product.id+'/edit',{headers:{cookie:`sid=${manager.sid}`}});
 assert.equal(edit.status,200);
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
