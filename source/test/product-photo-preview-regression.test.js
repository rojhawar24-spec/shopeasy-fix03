import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('CSP permits local image previews but not blob scripts',()=>{
  const server=read('src/server.js');
  assert.match(server,/imgSrc:\s*\[[^\]]*"blob:"/);
  assert.doesNotMatch(server,/scriptSrc:\s*\[[^\]]*"blob:"/);
});
test('selected image dimensions, decode failure, pending submit and stale events',async()=>{
  class El {
    constructor(){this.dataset={};this.hidden=true;this.handlers={};this.textContent='';}
    addEventListener(name,handler){this.handlers[name]=handler;}
    querySelector(){return null;}
    removeAttribute(){}
    focus(){}
  }
  class Input extends El {closest(){return form;}}
  class Img extends El {}
  const probes=[];
  class Probe {constructor(){probes.push(this);} }
  const form=new El(),input=new Input(),preview=new El(),image=new Img(),title=new El(),status=new El();
  const fields={'[data-product-cover-preview-image]':image,'[data-product-cover-preview-title]':title,'[data-product-cover-preview-status]':status};
  preview.querySelector=sel=>fields[sel];
  let seq=0;
  vm.runInNewContext(read('public/js/product-image-preview.js'),{
    document:{querySelector:s=>s==='[data-product-cover-input]'?input:preview},
    window:{addEventListener(){}},HTMLInputElement:Input,HTMLElement:El,HTMLImageElement:Img,Image:Probe,
    URL:{createObjectURL:()=> 'blob:fixture-'+(++seq),revokeObjectURL(){}}
  });
  const pick=async()=>{input.files=[{name:'test.png',type:'image/png',size:400*1024}];await input.handlers.change();};
  const blocked=()=>{let stopped=false;form.handlers.submit({preventDefault(){stopped=true;}});return stopped;};
  await pick();
  assert.equal(blocked(),true);
  Object.assign(probes[0],{naturalWidth:1122,naturalHeight:1402});
  probes[0].onload();
  assert.match(status.textContent,/1122 × 1402 px/);
  assert.equal(image.src,'blob:fixture-1');
  assert.equal(blocked(),false);
  await pick();
  probes[1].onerror();
  assert.equal(blocked(),true);
  assert.doesNotMatch(status.textContent,/120 × 150/);
  await pick();
  probes[1].onerror(); // stale failure cannot invalidate a newer selection
  Object.assign(probes[2],{naturalWidth:1200,naturalHeight:1200});
  probes[2].onload();
  assert.equal(preview.dataset.previewQuality,'good');
  assert.equal(blocked(),false);
});
test('fallback handler does not take over staged upload previews',()=>{
  const source=read('public/js/image-fallback.js');
  assert.match(source,/getAttribute\('data-product-cover-preview-image'\) != null/);
  assert.match(source,/closest\('\[data-gallery-stage\]'\)/);
});

test('all product photos fit the shared upload budget',()=>{
 const source=read('public/js/product-image-preview.js');
 assert.match(source,/const MAX_BYTES = 550 \* 1024/);
 assert.match(source,/const optimized=await optimizeLargeImage\(file\)/);
 assert.match(source,/galleryInput\.files=transfer\.files/);
 assert.ok(6*550*1024<4*1024*1024);
});


test('catalogue photo backgrounds do not depend on clothing classification',()=>{
 const author=read('public/css/research-polish-2027.css'),compiled=read('public/css/design-polish.min.css'),discovery=read('public/css/product-discovery.css');
 for(const css of [author,compiled,discovery]){
   // No clothing-specific card-media background declaration may override the shared surface.
   assert.doesNotMatch(css,/\.product-card-clothing\s+\.product-media\b[^{}]*\{[^{}]*\bbackground(?:-color)?\s*:/);
 }
 for(const css of [author,compiled]){
   const shared=/body\.is-storefront-app \.product-card-signature \.product-image,\s*body\.is-storefront-app \.product-card-signature \.product-image img,\s*body\.is-storefront-app \.product-visual-clothing,\s*body\.is-storefront-app \.product-visual-clothing>img\{background:transparent!important\}/;
   assert.match(css,shared);
   assert.match(css,/\.shop-grid \.product-card-signature \.product-media\{[^{}]*background:var\(--surface-soft,var\(--paper\)\)/);
   assert.match(css,/:is\(#featured,\.shop-editorial\) \.product-card-signature \.product-media\{[^{}]*background:var\(--image-wash,var\(--paper\)\)/);
   assert.match(css,/\.product-visual-clothing>img\{object-fit:contain!important/);
 }
 assert.match(discovery,/\.product-discovery-grid \.product-card-signature \.product-media\{[^{}]*background:var\(--surface-soft,var\(--paper\)\)/);
 const tokens=read('public/css/design-tokens.css');
 assert.match(tokens,/:root\{[^{}]*--image-wash:/);
 assert.match(tokens,/html\[data-theme="dark"\]\{[^{}]*--image-wash:/);
});

test('real photo queue retains successive picks, accepts six at once and supports removal',async()=>{
  let form,root,probeCount=0;
  class El{
    constructor(){this.dataset={};this.handlers={};this.hidden=false;this.disabled=false;this.files=[];this.children=[];this.value='';this.textContent='';}
    addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
    async fire(name,event={}){for(const fn of this.handlers[name]||[])await fn(event);}
    dispatchEvent(event){void this.fire(event.type,event);}
    querySelector(){return null;}querySelectorAll(){return [];}
    closest(){return form;}removeAttribute(){}focus(){}click(){}setAttribute(){}
    setCustomValidity(message){this.validationMessage=message;}
    replaceChildren(){this.children=[];}append(...nodes){this.children.push(...nodes);}
  }
  class Input extends El{}
  class Img extends El{}
  class Probe{set src(_){this.naturalWidth=1000;this.naturalHeight=1000;probeCount++;queueMicrotask(()=>this.onload?.());}}
  class Transfer{constructor(){this.files=[];this.items={add:file=>this.files.push(file)};}}
  const input=new Input(),preview=new El(),image=new Img(),title=new El(),status=new El();
  const galleryInput=new Input(),picker=new Input(),enhanced=new El(),fallback=new El(),add=new El(),clear=new El(),count=new El(),stage=new El(),grid=new El(),stageTitle=new El();
  root=new El();root.dataset.photoCopy='[]';form=new El();form.dataset.currentGalleryCount='0';
  const fields={'[data-product-cover-preview-image]':image,'[data-product-cover-preview-title]':title,'[data-product-cover-preview-status]':status};
  preview.querySelector=sel=>fields[sel];
  form.querySelector=sel=>({'[data-gallery-upload]':galleryInput,'[data-photo-queue]':root,'[data-gallery-stage]':stage,'[data-gallery-stage-grid]':grid,'[data-gallery-stage-title]':stageTitle})[sel]||null;
  stage.querySelector=sel=>({'[data-gallery-stage-grid]':grid,'[data-gallery-stage-title]':stageTitle})[sel]||null;
  root.querySelector=sel=>({'[data-gallery-picker]':picker,'[data-gallery-enhanced]':enhanced,'[data-gallery-fallback]':fallback,'[data-gallery-add]':add,'[data-gallery-clear]':clear,'[data-photo-count]':count})[sel]||null;
  vm.runInNewContext(read('public/js/product-image-preview.js'),{
    document:{querySelector:s=>s==='[data-product-cover-input]'?input:preview,createElement:()=>new El()},
    window:{addEventListener(){}},HTMLInputElement:Input,HTMLElement:El,HTMLImageElement:Img,Image:Probe,DataTransfer:Transfer,
    Event:class{constructor(type){this.type=type;}},URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL(){}}
  });
  const photo=i=>({name:'photo-'+i+'.png',type:'image/png',size:5000});
  const pick=async files=>{picker.files=files;await picker.fire('change');};
  await pick([photo(1)]);
  assert.equal(input.files.length,1);assert.equal(count.textContent,'1 / 6');
  for(let i=2;i<=6;i++)await pick([photo(i)]);
  assert.equal(galleryInput.files.length,5);assert.equal(count.textContent,'6 / 6');
  assert.deepEqual(galleryInput.files.map(f=>f.name),[2,3,4,5,6].map(i=>'photo-'+i+'.png'));
  assert.equal(add.disabled,true);
  await pick([photo(7)]);assert.equal(galleryInput.files.length,5);
  await grid.children[0].children[2].fire('click');
  assert.equal(count.textContent,'5 / 6');assert.equal(add.disabled,false);
  await pick([photo(8)]);assert.equal(count.textContent,'6 / 6');
  await clear.fire('click');assert.equal(count.textContent,'1 / 6');
  input.files=[];await input.fire('change');
  await pick([1,2,3,4,5,6].map(photo));assert.equal(input.files.length,1);assert.equal(galleryInput.files.length,5);assert.equal(count.textContent,'6 / 6');
  assert.ok(probeCount>=12);
});
