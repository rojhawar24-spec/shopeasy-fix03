import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogueBatch} from '../src/storefront-read-optimizations.js';

test('same-turn catalogue reads share work, isolate mutations and separate page and filter keys',async()=>{
  const read=createCatalogueBatch(true);
  let queries=0;
  const list=async()=>[{stock:++queries}];
  const pages=await Promise.all(Array.from({length:250},()=>read(['shop','shirts',1],list)));
  assert.equal(queries,1);
  pages[0][0].stock=0;
  assert.ok(pages.slice(1).every(p=>p[0].stock===1));
  await Promise.all([read(['shop','shirts',1],list),read(['shop','shirts',2],list),read(['shop','shoes',1],list)]);
  assert.equal(queries,4);
});
test('a later visitor never sees an in-flight value and errors are not retained',async()=>{
  const read=createCatalogueBatch(true);
  const started=Promise.withResolvers(), completed=Promise.withResolvers();
  const old=read(['featured'],()=>{started.resolve();return completed.promise;});
  await started.promise;
  const fresh=read(['featured'],()=>['new']);
  completed.resolve(['old']);
  assert.deepEqual(await fresh,['new']);
  assert.deepEqual(await old,['old']);
  const fail=()=>{throw new Error('fixture outage');};
  const results=await Promise.allSettled([read(['stock'],fail),read(['stock'],()=>[])]);
  assert.ok(results.every(row=>row.status==='rejected'));
  assert.deepEqual(await read(['stock'],()=>[4]),[4]);
});
test('guest sessions have distinct stored tokens, empty carts and matching persisted identity',async t=>{
  assert.ok(process.env.SHOPEASY_TEST_ROOT && process.env.NODE_ENV==='test');
  const db=await import('../src/db.js');
  t.after(()=>db.default.close());
  const guests=await Promise.all(Array.from({length:20},()=>db.createGuestSession()));
  for(const name of ['id','csrf','checkout_idempotency_key','checkout_guest_token']){
    assert.equal(new Set(guests.map(row=>row[name])).size,guests.length);
  }
  for(const session of guests) {
    const saved=await db.getSession(session.id);
    for(const field of ['id','user_id','csrf','csrf_token','checkout_idempotency_key','checkout_guest_token','cart','cart_json','cart_revision','wishlist','coupon','checkoutQuote','absolute_expires_at']){
      assert.deepEqual(session[field],saved[field]);
    }
    assert.equal(session.user_id,null);
    assert.deepEqual(session.cart,[]);
  }
});
