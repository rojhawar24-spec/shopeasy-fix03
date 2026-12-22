import test from 'node:test';
import assert from 'node:assert/strict';
import {store,db,cleanup} from './fix03-commerce-fixture.mjs';

test.after(cleanup);
test('local SQLite combines concurrent settings queries without caching stale values or losing fallbacks',async()=>{
  await store.setSettings([['batch_fixture_currency','EUR'],['batch_fixture_empty','']]);
  const nativeExecute=db.execute;
  const queries=[];
  db.execute=function(input,...rest){
    if(typeof input==='object'&&/^SELECT (?:key,value|value) FROM settings WHERE key/i.test(input.sql||'')){
      queries.push({sql:input.sql,args:[...(input.args||[])]});
    }
    return nativeExecute.call(this,input,...rest);
  };
  try{
    const result=await Promise.all([
      store.getSetting('batch_fixture_currency'),
      store.getSetting('batch_fixture_currency'),
      store.getSetting('batch_fixture_missing','first'),
      store.getSetting('batch_fixture_missing','second'),
      store.getSetting('batch_fixture_empty','fallback')
    ]);
    assert.deepEqual(result,['EUR','EUR','first','second','']);
    assert.equal(queries.length,1,'five concurrent lookups should perform a single SELECT');
    assert.deepEqual(queries[0].args,['batch_fixture_currency','batch_fixture_missing','batch_fixture_empty']);
    await store.setSetting('batch_fixture_currency','USD');
    assert.equal(await store.getSetting('batch_fixture_currency'),'USD','a later lookup must observe the committed update');
    assert.equal(queries.length,2);
    queries.length=0;
    const many=await Promise.all(Array.from({length:130},(_,i)=>store.getSetting('batch_fixture_missing_'+i,'fallback-'+i)));
    assert.deepEqual(many,Array.from({length:130},(_,i)=>'fallback-'+i));
    assert.deepEqual(queries.map(query=>query.args.length),[64,64,2]);
  }finally{db.execute=nativeExecute;}
});
