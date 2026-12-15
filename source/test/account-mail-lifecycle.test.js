import test from 'node:test';
import assert from 'node:assert/strict';
import {finishAccountEmail} from '../src/services/account-mail-lifecycle.js';

test('hosted mail is registered with the invocation lifetime without waiting for provider latency',async()=>{
  let complete;
  const task=new Promise(resolve=>{complete=resolve;});
  let pending;
  const result=await finishAccountEmail(task,{hosted:true,getContext:()=>({waitUntil(promise){pending=promise;}}),sleep:()=>{throw Error('unexpected fallback');}});
  assert.equal(result,'runtime');
  assert.ok(pending instanceof Promise);
  complete('provider fixture accepted');
  assert.equal(await pending,'provider fixture accepted');
});

test('hosted mail without a runtime bridge is awaited and unknown addresses take the same minimum duration',async()=>{
  const waits=[];
  let complete;
  const task=new Promise(resolve=>{complete=resolve;});
  let finished=false;
  const result=finishAccountEmail(task,{hosted:true,getContext:()=>null,sleep:async ms=>waits.push(ms)}).then(value=>{finished=true;return value;});
  await Promise.resolve();
  assert.equal(finished,false);
  complete();
  assert.equal(await result,'awaited');
  assert.equal(await finishAccountEmail(null,{hosted:true,getContext:()=>null,sleep:async ms=>waits.push(ms)}),'awaited');
  assert.deepEqual(waits,[8500,8500]);
});

test('a broken runtime bridge falls back to awaited work, and provider rejection is contained',async()=>{
  const waits=[];
  const result=await finishAccountEmail(Promise.reject(Error('synthetic failure')),{hosted:true,getContext:()=>({waitUntil(){throw Error('bridge unavailable');}}),sleep:async ms=>waits.push(ms)});
  assert.equal(result,'awaited');
  assert.deepEqual(waits,[8500]);
  assert.equal(await finishAccountEmail(Promise.resolve(),{hosted:false,getContext:()=>{throw Error('local must not access Vercel');}}),'local');
});
