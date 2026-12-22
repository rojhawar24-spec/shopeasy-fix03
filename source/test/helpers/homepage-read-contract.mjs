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

export async function verifyStorefrontCategoryReadContract(store,run){
  const root=await store.createCategory('Storefront read root','storefront-read-root');
  const child=await store.createCategory('Storefront read child','storefront-read-child',{parentId:root,imageUrl:'/assets/category-placeholder.svg'});
  const grandchild=await store.createCategory('Storefront read grandchild','storefront-read-grandchild',{parentId:child});
  const hidden=await store.createCategory('Storefront read inactive','storefront-read-inactive',{active:false});
  const hiddenChild=await store.createCategory('Storefront read inactive ancestor child','storefront-read-inactive-child',{parentId:hidden});
  for(const [i,categoryId,active] of [[1,child,1],[2,child,1],[3,child,0],[4,grandchild,1]]){
    await run('INSERT INTO products(name,slug,sku,price_cents,stock,active,category_id) VALUES(?,?,?,?,?,?,?)',
      ['Storefront read product '+i,'storefront-read-product-'+i,'STOREFRONT-READ-'+i,1000,3,active,categoryId]);
  }
  const shop=await store.listStorefrontCategories();
  const map=new Map(shop.map(row=>[Number(row.id),row]));
  assert.ok([root,child,grandchild,hidden,hiddenChild].every(id=>map.has(id)));
  assert.equal(Number(map.get(hidden).active),0);
  assert.equal(Number(map.get(hiddenChild).parent_id),hidden);
  assert.ok(shop.every(row=>Number(row.product_count)===0));
  const category=await store.listStorefrontCategories({parentId:root});
  const detail=new Map(category.map(row=>[Number(row.id),row]));
  assert.equal(Number(detail.get(child).product_count),2);
  assert.equal(detail.get(child).image_url,'/assets/category-placeholder.svg');
  assert.equal(Number(detail.get(grandchild).product_count),0);
  const full=(await store.listCategories({activeOnly:true})).find(row=>Number(row.id)===child);
  assert.equal(Number(full.product_count),2);
  assert.equal(Number(full.child_count),1);
  assert.ok(category.every(row=>!Object.hasOwn(row,'child_count')));
  assert.equal(Number((await store.listStorefrontCategories({parentId:child})).find(row=>Number(row.id)===grandchild).product_count),1);
  await run('UPDATE products SET active=0 WHERE sku=?',['STOREFRONT-READ-1']);
  assert.equal(Number((await store.listStorefrontCategories({parentId:root})).find(row=>Number(row.id)===child).product_count),1);
}
