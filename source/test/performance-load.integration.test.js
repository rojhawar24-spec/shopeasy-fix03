import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import crypto from 'node:crypto';

// This workload only runs under the shipped disposable SQLite launcher. Never
// accept a user-supplied host, real credentials or an existing shop database.
test('bounded mixed storefront and manager HTTP workload, complete response bodies and session isolation',async t=>{
  assert.equal(process.env.NODE_ENV,'test');
  assert.ok(process.env.SHOPEASY_TEST_ROOT);
  assert.ok(process.env.SHOP_DATABASE_URL?.startsWith('file:'));
  assert.ok(!process.env.VERCEL&&!process.env.SHOP_DB_BACKEND);
  process.env.BASE_URL='https://performance-fixture.example.test';
  process.env.TRUST_PROXY='0';
  process.env.RATE_LIMIT_BACKEND='memory-single-instance';
  const {db,run,getRow}=await import('../src/database.js');
  const store=await import('../src/db.js');
  const {default:app}=await import('../src/server.js');
  t.after(()=>db.close());
  await store.setSettings([['store_name','Performance Fixture Store'],['ui_default_locale','en'],['ui_enabled_locales','["en","nl","fr","ar","ckb","kmr"]'],['currency','EUR'],['ai_enabled','0'],['feature_stories_enabled','1'],['prices_include_tax','1'],['delivery_countries','Belgium'],['shipping_fee_cents','0']]);
  const category=await store.createCategory('Performance Collection','performance-collection');
  const products=[];
  for(let i=0;i<120;i++){
    const result=await run('INSERT INTO products(name,slug,sku,price_cents,stock,active,category_id,image_url,featured) VALUES(?,?,?,?,?,?,?,?,?)',['Performance Item '+i,'performance-item-'+i,'PERF-HTTP-'+i,1500+i,20,1,category,'/assets/preview-lamp.svg',i<8?1:0]);
    products.push(result.lastInsertRowid);
  }
  const manager=await store.createUser('performance-manager@example.invalid','synthetic-fixture-only','manager','Performance Manager');
  await run('UPDATE users SET mfa_enabled=1 WHERE id=?',[manager]);
  const cookieName='sid',sessions=[];
  for(let client=0;client<8;client++){
    const privileged=client>=6,id=await store.createSession(privileged?manager:null);
    await store.setSessionCsrf(id,crypto.randomBytes(24).toString('base64url'));
    if(!privileged)await store.saveSessionCart(id,products.slice(0,20).map(productId=>({productId,quantity:client+1})));
    const session=await store.getSession(id);
    sessions.push({id,privileged,revision:Number(session.cart_revision),cartJson:session.cart_json});
  }
  const before=await getRow('SELECT COUNT(*) AS c FROM orders');
  const server=createServer(app);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const base='http://127.0.0.1:'+server.address().port;
  for(const endpoint of ['/health','/ready']){
    const response=await fetch(base+endpoint,{redirect:'manual',signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,200,endpoint);await response.arrayBuffer();
  }
  const publicRoutes=['/','/shop','/shop?search=Performance','/category/performance-collection','/product/performance-item-0','/cart','/checkout','/privacy'];
  const managerRoutes=['/admin','/admin/settings','/admin/products'];
  const samples={},errors=[],codes={};let requests=0;
  const start=performance.now();
  await Promise.all(sessions.map(async(session,index)=>{
    const routes=session.privileged?managerRoutes:publicRoutes;
    for(let round=0;round<12;round++){
      const route=routes[(index+round)%routes.length],started=performance.now();
      requests++;
      try{
        const response=await fetch(base+route,{headers:{cookie:cookieName+'='+session.id},redirect:'manual',signal:AbortSignal.timeout(15000)});
        const body=await response.arrayBuffer();
        codes[response.status]=(codes[response.status]||0)+1;
        if(response.status!==200||!body.byteLength||!String(response.headers.get('cache-control')).includes('no-store'))errors.push({route,status:response.status,reason:'status/body/cache'});
        else (samples[route]??=[]).push(performance.now()-started);
      }catch{errors.push({route,reason:'network-or-body-timeout'});}
    }
  }));
  const totalMs=performance.now()-start,all=Object.values(samples).flat();
  const percentile=(a,p)=>a.length?Number([...a].sort((x,y)=>x-y)[Math.ceil(a.length*p)-1].toFixed(2)):null;
  const report={backend:'disposable-local-sqlite',clients:8,managerClients:2,customerCartLines:20,catalogueProducts:120,requests,completed:all.length,statusCodes:codes,errors,totalMs:Number(totalMs.toFixed(1)),requestsPerSecond:Number((requests/(totalMs/1000)).toFixed(2)),p50Ms:percentile(all,.5),p95Ms:percentile(all,.95),p99Ms:percentile(all,.99),routes:Object.fromEntries(Object.entries(samples).map(([route,a])=>[route,{samples:a.length,p50Ms:percentile(a,.5),p95Ms:percentile(a,.95)}]))};
  console.log('PERF_HTTP '+JSON.stringify(report));
  assert.equal(requests,96);
  assert.deepEqual(errors,[]);
  assert.equal(all.length,requests);
  assert.ok(report.p95Ms<=1000,'local mixed workload p95 exceeds the 1s engineering budget');
  assert.deepEqual(Object.keys(samples).sort(),[...publicRoutes,...managerRoutes].sort());
  assert.equal(Number((await getRow('SELECT COUNT(*) AS c FROM orders')).c),Number(before.c),'read workload cannot create orders');
  for(const session of sessions){
    const row=await store.getSession(session.id);
    assert.equal(Number(row.cart_revision),session.revision);
    assert.equal(row.cart_json,session.cartJson,'a GET must not replace another visitor cart');
  }
  const denied=await fetch(base+'/admin',{headers:{cookie:cookieName+'='+sessions[0].id},redirect:'manual',signal:AbortSignal.timeout(10000)});
  assert.ok([302,303,403].includes(denied.status),'guest cannot access manager dashboard');
  await denied.arrayBuffer();
});
