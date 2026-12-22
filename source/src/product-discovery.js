// Public product discovery: stable order, no duplicate product or current item.
const stock=p=>Number(p?.available_stock)>0;
function uniqueProducts(items,excluded){
  const ids=new Set(),slugs=new Set();
  for(const p of excluded||[]){
    if(p?.id!=null)ids.add(String(p.id));
    if(p?.slug)slugs.add(String(p.slug));
  }
  const out=[];
  for(const p of items){
    if(!p||p.id==null||typeof p.slug!=='string'||!p.slug.trim()||typeof p.name!=='string'||!p.name.trim())continue;
    if(ids.has(String(p.id))||slugs.has(p.slug))continue;
    ids.add(String(p.id));slugs.add(p.slug);out.push(p);
  }
  return out;
}
export function selectNewDiscoveryProducts(items,current){
  return uniqueProducts(items.filter(p=>p&&stock(p)),[current]).slice(0,6);
}
export function selectRelatedDiscoveryProducts(category,general,current,arrivals){
  // Purchasable alternatives first, with same-category priority at each stock tier.
  return uniqueProducts([
    ...category.filter(stock),...general.filter(stock),
    ...category.filter(p=>!stock(p)),...general.filter(p=>!stock(p))
  ],[current,...arrivals]).slice(0,8);
}
