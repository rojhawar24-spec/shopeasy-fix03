import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {readFileSync} from 'node:fs';
import {createLegacyBridge} from '../postgres/bridge.mjs';

test('runtime PostgreSQL pool and connected clients tolerate asynchronous errors without duplicate handlers', async () => {
  const pool = new EventEmitter();
  const client = new EventEmitter();
  let attempts = 0;
  pool.connect = async () => { attempts++; throw new Error('test connection failed'); };
  const bridge = createLegacyBridge(pool,{runtime:true});
  createLegacyBridge(pool,{runtime:true});
  assert.equal(pool.listenerCount('connect'),1);
  assert.equal(pool.listenerCount('error'),1);
  pool.emit('connect',client);
  assert.equal(client.listenerCount('error'),1);
  assert.doesNotThrow(()=>client.emit('error',new Error('synthetic disconnected client')));
  assert.doesNotThrow(()=>pool.emit('error',new Error('synthetic idle error'),client));
  await assert.rejects(bridge.executeRead('SELECT 1 AS n'),/test connection failed/);
  assert.equal(attempts,1,'failed connection was not silently retried');
});

test('both authentication forms use the existing same-origin CSRF refresh mechanism',()=>{
  const template=readFileSync(new URL('../views/login.ejs',import.meta.url),'utf8');
  assert.match(template,/<form[^>]*action="\/register"[^>]*data-refresh-csrf/);
  assert.match(template,/<form[^>]*action="\/login"[^>]*data-refresh-csrf/);
  assert.match(template,/name="_csrf"/);
});

test('hosted cold start does not bootstrap accounts or run global cleanup and image failures never render EJS',()=>{
  const server=readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
  const db=readFileSync(new URL('../src/database.js',import.meta.url),'utf8');
  assert.match(db,/max:isPostgresPreview\?2:3/);
  assert.match(db,/idleTimeoutMillis:isPostgresPreview\?1000:5000/);
  assert.match(server,/if\(!isPostgresPreview\)\{\s*await cleanupSessions\(\);\s*await bootstrapManager\(\);/);
  assert.match(server,/cleanupSessions\(isPostgresPreview\?\{sharedIntervalMs:5\*60\*1000\}:\{\}\)/);
  assert.ok(server.indexOf('// Early middleware can reject a request')<server.indexOf("app.get('/uploads/:filename'"));
  assert.match(server,/Vercel-CDN-Cache-Control/);
  assert.match(server,/return res.status\(isPostgresPreview\?503:500\).set\('Cache-Control','no-store'\).end\(\);/);
});
