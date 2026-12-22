import assert from 'node:assert/strict';
export async function verifyCartProductReadContract(store,run){
  const first=(await run('INSERT INTO products(name,slug,sku,price_cents,stock,reserved_stock,active) VALUES(?,?,?,?,?,?,?)',['Cart batch ordinary','cart-batch-ordinary','CART-BATCH-1',1900,10,3,1])).lastInsertRowid;
  const second=(await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Cart batch variant','cart-batch-variant','CART-BATCH-2',1200,0,1])).lastInsertRowid;
  const archived=(await run('INSERT INTO products(name,slug,sku,price_cents,stock,active) VALUES(?,?,?,?,?,?)',['Cart batch archived','cart-batch-archived','CART-BATCH-3',900,4,0])).lastInsertRowid;
  const variantA=(await run('INSERT INTO product_variants(product_id,option_name,option_value,sku,stock,reserved_stock,sort_order,active) VALUES(?,?,?,?,?,?,?,?)',[second,'Size','S','CART-BATCH-V1',5,2,1,1])).lastInsertRowid;
  const variantB=(await run('INSERT INTO product_variants(product_id,option_name,option_value,sku,stock,reserved_stock,sort_order,active) VALUES(?,?,?,?,?,?,?,?)',[second,'Size','M','CART-BATCH-V2',4,1,0,1])).lastInsertRowid;
  await run('INSERT INTO product_variants(product_id,option_name,option_value,sku,stock,reserved_stock,sort_order,active) VALUES(?,?,?,?,?,?,?,?)',[second,'Size','L','CART-BATCH-V3',8,0,2,0]);
  const missing=900000000;
  const ids=[first,second,second,archived,missing,...Array.from({length:65},(_,i)=>missing+i+1)];
  const data=await store.getCartProductData(ids);
  assert.equal(data.products.size,3);
  assert.equal(data.variantsByProduct.size,3);
  for(const id of [first,second,archived]){
    const original=await store.getProductById(id),batched=data.products.get(id);
    for(const key of ['id','name','active','price_cents','stock','reserved_stock','available_stock','variant_count'])assert.equal(batched[key],original[key],key);
    assert.ok(!Object.hasOwn(batched,'order_item_count'));
    assert.ok(!Object.hasOwn(batched,'sold_quantity'));
    assert.deepEqual(data.variantsByProduct.get(id),await store.listProductVariants(id));
  }
  assert.equal(Number(data.products.get(first).available_stock),7);
  assert.equal(Number(data.products.get(second).available_stock),6);
  assert.deepEqual(data.variantsByProduct.get(second).map(v=>Number(v.id)),[variantB,variantA]);
  assert.equal(Number(data.products.get(archived).active),0);
  assert.equal(data.products.has(missing),false);
  await run('UPDATE product_variants SET reserved_stock=3 WHERE id=?',[variantA]);
  const fresh=await store.getCartProductData([second]);
  assert.equal(Number(fresh.products.get(second).available_stock),5);
  assert.equal(Number(fresh.variantsByProduct.get(second)[1].available_stock),2);
  assert.equal((await store.getCartProductData([])).products.size,0);
  await assert.rejects(store.getCartProductData(['1']),/Invalid cart product IDs/);
  const exact=await store.countSellableProducts();
  assert.ok(exact>=2);
  assert.equal(await store.countSellableProducts({exact:false}),1);
  const all=await store.listCategories(),nav=await store.listNavigationCategories();
  const project=({id,parent_id,active,name,slug,sort_order})=>({id,parent_id,active,name,slug,sort_order});
  assert.deepEqual(nav,all.map(project));
  assert.ok(nav.every(row=>!Object.hasOwn(row,'product_count')&&!Object.hasOwn(row,'child_count')));
}
