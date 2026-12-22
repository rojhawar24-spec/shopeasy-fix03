// Bounded homepage spotlight settings; no arbitrary image URLs accepted from Manager forms.
export const SPOTLIGHT_SLOTS=Object.freeze(Array.from({length:8},(_,i)=>i+1));
export const SPOTLIGHT_INTERVALS=Object.freeze(['0','5','7','8','10','15','20']);
export const DEFAULT_SPOTLIGHT_INTERVAL='7';
export const spotlightImageKey=slot=>'hero_spotlight_image_'+slot;
export const spotlightAltKey=slot=>'hero_spotlight_alt_'+slot;
export const spotlightProductKey=slot=>'hero_spotlight_product_'+slot;
export const spotlightSlotKeys=slot=>[spotlightImageKey(slot),spotlightAltKey(slot),spotlightProductKey(slot)];
export function readSpotlightProductId(value){
  if(typeof value!=='string'||! /^[1-9][0-9]{0,15}$/.test(value)||!Number.isSafeInteger(Number(value)))return '';
  return value;
}
export function normalizeSpotlightProductId(value){
  const id=readSpotlightProductId(value);
  if(!id)throw new Error('SPOTLIGHT_PRODUCT');
  return id;
}
export function spotlightSlotRevision(values){return JSON.stringify(values.map(value=>String(value??'')));}
export function isSpotlightProductImage(value){return isSpotlightUpload(value)||(typeof value==='string'&&/^https:\/\//i.test(value));}
export const isSpotlightUpload=value=>typeof value==='string'&&/^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp)$/i.test(value);
export function parseSpotlightSlot(value){
  if(typeof value!=='string'||!/^([1-8])$/.test(value))throw new Error('SPOTLIGHT_SLOT');
  return Number(value);
}
export function normalizeSpotlightInterval(value){
  if(typeof value!=='string'||!SPOTLIGHT_INTERVALS.includes(value))throw new Error('SPOTLIGHT_INTERVAL');
  return value;
}
export function readSpotlightInterval(value){
  return SPOTLIGHT_INTERVALS.includes(value)?value:DEFAULT_SPOTLIGHT_INTERVAL;
}
export function normalizeSpotlightAlt(value){
  if(typeof value!=='string'||value.trim().length<2||value.trim().length>180||/[\u0000-\u001f\u007f]/.test(value))throw new Error('SPOTLIGHT_ALT');
  return value.trim();
}
export function makeSpotlightSlides(slots,legacyImage,products){
  // Never guess a destination for an old custom upload or an unpublished product.
  // Existing custom uploads are retained in Manager so they can be linked later.
  const seen=new Set(),linked=[];
  for(const item of slots){
    const id=readSpotlightProductId(item.productId),product=item.product;
    if(!id||!product||String(product.id)!==id||Number(product.active)!==1||!product.slug||seen.has(id))continue;
    const image=isSpotlightUpload(item.image)?item.image:product.image_url;
    if(!isSpotlightProductImage(image))continue;
    seen.add(id);
    linked.push({image,alt:(isSpotlightUpload(item.image)&&item.alt)||product.name,product});
  }
  if(linked.length)return linked.slice(0,8);
  // The explicitly configured older general shop banner remains a separate fallback.
  if(legacyImage)return [{image:legacyImage,alt:'',product:null}];
  return products.filter(p=>{
    if(!p||!p.image_url||seen.has(String(p.id)))return false;
    seen.add(String(p.id));return true;
  }).slice(0,8).map(product=>({image:product.image_url,alt:product.name,product}));
}
