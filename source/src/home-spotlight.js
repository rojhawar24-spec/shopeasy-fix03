// Bounded homepage spotlight settings; no arbitrary image URLs accepted from Manager forms.
export const SPOTLIGHT_SLOTS=Object.freeze(Array.from({length:8},(_,i)=>i+1));
export const SPOTLIGHT_INTERVALS=Object.freeze(['0','5','7','8','10','15','20']);
export const DEFAULT_SPOTLIGHT_INTERVAL='7';
export const spotlightImageKey=slot=>'hero_spotlight_image_'+slot;
export const spotlightAltKey=slot=>'hero_spotlight_alt_'+slot;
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
  const uploads=slots.filter(item=>isSpotlightUpload(item.image)).map(item=>({image:item.image,alt:item.alt||'',product:null}));
  if(uploads.length)return uploads;
  if(legacyImage)return [{image:legacyImage,alt:'',product:null}];
  const seen=new Set();
  return products.filter(p=>{
    if(!p||!p.image_url||seen.has(String(p.id)))return false;
    seen.add(String(p.id));return true;
  }).slice(0,8).map(product=>({image:product.image_url,alt:product.name,product}));
}
