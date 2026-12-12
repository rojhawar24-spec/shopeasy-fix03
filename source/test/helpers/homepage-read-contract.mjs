import assert from 'node:assert/strict';

export async function verifyHomepageReadContract(store,run){
  const rootA=await store.createCategory('Homepage contract root A','homepage-contract-root-a',{sortOrder:7,imageUrl:'/assets/category-placeholder.svg'});
  const rootB=await store.createCategory('Homepage contract root B','homepage-contract-root-b',{sortOrder:3});
  const child=await store.createCategory('Homepage contract child','homepage-contract-child',{parentId:rootA});
  const hidden=await store.createCategory('Homepage contract hidden','homepage-contract-hidden',{active:false});
  const hiddenChild=await store.createCategory('Homepage contract hidden child','homepage-contract-hidden-child',{parentId:hidden});
  const project=row=>({id:Number(row.id),parent_id:row.parent_id,name:row.name,slug:row.slug,image_url:row.image_url});
  const oldRoots=(await store.listCategories({activeOnly:true})).filter(row=>!row.parent_id).map(project);
  const roots=await store.listHomepageCategories();
  assert.deepEqual(roots.map(project),oldRoots);
  const ids=roots.map(row=>Number(row.id));
  assert.ok(ids.includes(rootA)&&ids.includes(rootB));
  assert.ok(ids.indexOf(rootB)<ids.indexOf(rootA));
  assert.ok([child,hidden,hiddenChild].every(id=>!ids.includes(id)));
  assert.ok(roots.every(row=>!Object.hasOwn(row,'product_count')&&!Object.hasOwn(row,'child_count')));
  // Enough rows to force the old 48-row and new 13-row limits to differ.
  for(let i=0;i<60;i++){
    await run('INSERT INTO products(name,slug,sku,price_cents,stock,active,featured,category_id) VALUES(?,?,?,?,?,?,?,?)',
      ['Homepage contract item '+i,'homepage-contract-item-'+i,'HOME-CONTRACT-'+i,1000+i,3,1,i%3===0?1:0,rootA]);
  }
  const now=new Date();
  const [oldFeatured,leanFeatured,latest,arrivals]=await Promise.all([
    store.listProducts({onlyActive:true,sort:'featured',limit:48,offset:0,now}),
    store.listProducts({onlyActive:true,sort:'featured',limit:13,offset:0,now}),
    store.listProducts({onlyActive:true,sort:'newest',limit:32,offset:0,now}),
    store.listProducts({onlyActive:true,newOnly:true,sort:'newest',limit:5,offset:0,now})
  ]);
  assert.equal(oldFeatured.length,48);
  assert.equal(leanFeatured.length,13);
  assert.deepEqual(leanFeatured,oldFeatured.slice(0,13));
  const select=(featured,newProducts)=>{
    const newIds=new Set(newProducts.map(p=>Number(p.id)));
    const catalogue=[...new Map([...featured,...latest].map(p=>[Number(p.id),p])).values()];
    const ordinary=catalogue.filter(p=>!newIds.has(Number(p.id)));
    const recent=catalogue.filter(p=>newIds.has(Number(p.id)));
    return [...ordinary,...recent].slice(0,8);
  };
  // Actual arrival query plus adversarial overlap at the head of the featured sort.
  for(const newProducts of [arrivals,[],oldFeatured.slice(0,5),oldFeatured.slice(5,10),latest.slice(0,5)]){
    assert.deepEqual(select(leanFeatured,newProducts),select(oldFeatured,newProducts));
    assert.equal(select(leanFeatured,newProducts).length,8);
  }
  // Existing manager category counts remain accurate and are not disabled globally.
  const counted=(await store.listCategories({activeOnly:true})).find(row=>Number(row.id)===rootA);
  assert.equal(Number(counted.product_count),60);
  assert.equal(Number(counted.child_count),1);
}
