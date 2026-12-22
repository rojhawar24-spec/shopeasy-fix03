import assert from 'node:assert/strict';
// Same synthetic catalogue, same runtime and data, alternating order, five measured
// repeats after warmup. Timings are observations, not production capacity promises.
export async function measureCartReads(store,run,connection,backend){
  const ids=[];
  for(let i=0;i<20;i++){
    const row=await run('INSERT INTO products(name,slug,sku,price_cents,stock,reserved_stock,active) VALUES(?,?,?,?,?,?,?)',['Performance fixture '+i,'perf-cart-bench-'+i,'PERF-CART-BENCH-'+i,1000+i,12,2,1]);
    ids.push(row.lastInsertRowid);
    if(i%2===0)await run('INSERT INTO product_variants(product_id,option_name,option_value,sku,stock,reserved_stock,active) VALUES(?,?,?,?,?,?,?)',[row.lastInsertRowid,'Size','M','PERF-CART-V-'+i,8,1,1]);
  }
  const project=(p,variants)=>({id:Number(p.id),active:Number(p.active),price:Number(p.price_cents),available:Number(p.available_stock),variantCount:Number(p.variant_count),variants});
  const old=async()=>{
    const result=[];
    for(const id of ids)result.push(project(await store.getProductById(id),await store.listProductVariants(id)));
    return result;
  };
  const batched=async()=>{
    const result=await store.getCartProductData(ids);
    return ids.map(id=>project(result.products.get(id),result.variantsByProduct.get(id)));
  };
  const method=backend==='postgres'?'executeRead':'execute';
  const original=connection[method];
  assert.equal(typeof original,'function');
  let queries=0;
  connection[method]=function(...args){queries++;return Reflect.apply(original,this,args);};
  try{
    const expected=await old();
    assert.deepEqual(await batched(),expected);
    const samples={old:[],batched:[]};
    for(let i=0;i<5;i++){
      const order=i%2===0?[['old',old],['batched',batched]]:[['batched',batched],['old',old]];
      for(const [name,operation] of order){
        queries=0;
        const start=performance.now(),result=await operation(),elapsed=performance.now()-start;
        assert.deepEqual(result,expected);
        assert.equal(queries,name==='old'?40:2);
        samples[name].push(Number(elapsed.toFixed(3)));
      }
    }
    const median=values=>[...values].sort((a,b)=>a-b)[2];
    console.log('PERF_CART_DB '+JSON.stringify({backend,lines:20,repeats:5,oldQueries:40,batchedQueries:2,oldMs:samples.old,batchedMs:samples.batched,oldMedianMs:median(samples.old),batchedMedianMs:median(samples.batched),sameSaleInputs:true}));
  }finally{connection[method]=original;}
}
