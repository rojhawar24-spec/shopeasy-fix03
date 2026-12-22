import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLegacyBridge} from './bridge.mjs';
function fixture(fail=false) {
  const log=[];
  const client={async query(q){
    const text=typeof q==='string'?q:q.text;
    log.push(q);
    if(fail && text.startsWith('INSERT'))throw Error('fixture failure');
    if(text.startsWith('INSERT'))return {command:'INSERT',rowCount:1,rows:[{id:'42'}],fields:[{name:'id',dataTypeID:20}]};
    return {command:['COMMIT','ROLLBACK'].includes(text)?text:'SELECT',rowCount:0,rows:[],fields:[]};
  },release(destroy){log.push({release:true,destroy});}};
  return {log,bridge:createLegacyBridge({async connect(){return client;}})};
}
test('bound insert and returned identity',async()=>{
  const {log,bridge}=fixture();
  const result=await bridge.execute({sql:'INSERT INTO products(name) VALUES(?)',args:['test']});
  assert.equal(result.lastInsertRowid,42);
  assert.deepEqual(log.find(x=>x.text?.startsWith('INSERT')),{text:'INSERT INTO products(name) VALUES($1) RETURNING id',values:['test']});
  assert.ok(log.includes('COMMIT'));
  assert.equal(log.at(-1).release,true);
});
test('batch rolls back on error',async()=>{
  const {log,bridge}=fixture(true);
  await assert.rejects(bridge.batch([{sql:'INSERT INTO products(name) VALUES(?)',args:['test']}]),/fixture failure/);
  assert.ok(log.includes('ROLLBACK'));
  assert.ok(!log.includes('COMMIT'));
  assert.equal(log.at(-1).release,true);
});
test('batch commits once',async()=>{
  const {log,bridge}=fixture();
  const result=await bridge.batch([{sql:'INSERT INTO products(name) VALUES(?)',args:['test']},'SELECT 1']);
  assert.equal(result.length,2);
  assert.equal(log.filter(x=>x==='COMMIT').length,1);
});

test('explicit read avoids the writer advisory lock; writes still take it',async()=>{
  const {log,bridge}=fixture();
  await bridge.executeRead({sql:'SELECT value FROM settings WHERE key=?',args:['currency']});
  assert.equal(log[0],"BEGIN READ ONLY; SET LOCAL search_path = pg_catalog, shopeasy, extensions; SET LOCAL TIME ZONE 'UTC'");
  assert.equal(log.filter(q=>typeof q==='string').length,2,'one read setup and one commit round trip');
  assert.ok(!log.some(q=>typeof q==='string'&&q.includes('pg_advisory_xact_lock')));
  assert.ok(log.includes('COMMIT'));
  log.length=0;
  await bridge.execute({sql:'INSERT INTO products(name) VALUES(?)',args:['fixture']});
  assert.equal(log[0],'BEGIN');
  assert.ok(log.some(q=>typeof q==='string'&&q.includes('pg_advisory_xact_lock')));
});

test('fixed rate limit call is a single atomic database statement, never the app writer transaction',async()=>{
  const calls=[];
  const pool={async connect(){throw Error('unexpected general transaction');},async query(q){calls.push(q);return {rows:[{allowed:false,remaining:'0',reset_at:'1795637000'}]};}};
  const bridge=createLegacyBridge(pool);
  const key='a'.repeat(64);
  assert.deepEqual(await bridge.consumeRequestLimit(key,10,60000),{allowed:false,remaining:0,reset_at:1795637000});
  assert.deepEqual(calls,[{text:'SELECT * FROM shopeasy.consume_request_limit($1::text,$2::bigint,$3::bigint)',values:[key,10,60000]}]);
  await assert.rejects(bridge.consumeRequestLimit('bad-key',10,60000),/Invalid request limit/);
  await assert.rejects(bridge.consumeRequestLimit(key,0,60000),/Invalid request limit/);
  assert.equal(calls.length,1);
  pool.query=async()=>({rows:[{allowed:'false',remaining:null,reset_at:'1'}]});
  await assert.rejects(bridge.consumeRequestLimit(key,10,60000),/Invalid request limit response/);
  pool.query=async()=>{throw Error('connection failed');};
  await assert.rejects(bridge.consumeRequestLimit(key,10,60000),/connection failed/);
});

test('failed combined read setup rolls back and discards its connection',async()=>{
  const log=[];
  const client={async query(q){log.push(q);if(typeof q==='string'&&q.startsWith('BEGIN READ ONLY;'))throw new Error('setup failed');},release(destroy){log.push({destroy});}};
  const bridge=createLegacyBridge({async connect(){return client;}});
  await assert.rejects(bridge.executeRead('SELECT 1'),/setup failed/);
  assert.equal(log[1],'ROLLBACK');
  assert.deepEqual(log.at(-1),{destroy:true});
  assert.equal(log.length,3);
});

test('aborted transaction cannot report successful COMMIT when server returns ROLLBACK',async()=>{
  for(const command of ['ROLLBACK',undefined]){
    const log=[];
    const client={async query(q){
      log.push(q);
      if(q==='COMMIT')return {command};
      if(typeof q==='object'&&q.text==='SELECT 1 / 0 AS bad')throw new Error('division by zero');
      return {command:'SELECT',rowCount:0,rows:[],fields:[]};
    },release(destroy){log.push({destroy});}};
    const bridge=createLegacyBridge({async connect(){return client;}});
    const tx=await bridge.transaction('write');
    await assert.rejects(tx.execute('SELECT 1 / 0 AS bad'),/division by zero/);
    await assert.rejects(tx.commit(),/POSTGRES_COMMIT_NOT_CONFIRMED/);
    await tx.close();
    assert.deepEqual(log.at(-1),{destroy:true});
    assert.equal(log.filter(v=>typeof v==='object'&&Object.hasOwn(v,'destroy')).length,1);
  }
});
