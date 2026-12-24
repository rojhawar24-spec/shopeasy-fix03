import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@libsql/client';
import {readFileSync,readdirSync,realpathSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const base=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFileSync(join(base,p));
const sandbox=process.env.SHOPEASY_TEST_ROOT;
test('install uses only the reviewed local replacements, no npm platform binaries',()=>{
  const {packages}=JSON.parse(read('package-lock.json'));
  for(const [key,record] of Object.entries(packages)){
    assert.doesNotMatch(key,/node_modules\/@libsql\/(darwin|linux|win32)-/);
    if(!key.startsWith('node_modules/'))continue;
    if(record.link){
      assert.ok(['vendor/node-store','vendor/promise-limit'].includes(record.resolved));
      assert.equal(realpathSync(join(base,key)),realpathSync(join(base,record.resolved)));
    }else{
      assert.match(record.resolved,/^https:\/\/registry\.npmjs\.org\//);
      assert.match(record.integrity,/^sha512-/);
    }
  }
  assert.equal(packages['node_modules/libsql'].resolved,'vendor/node-store');
  assert.deepEqual(readdirSync(join(base,'node_modules'),{recursive:true}).filter(x=>/\.(node|dll|so|exe|dylib)$/i.test(x)),[]);
});
test('shipped font and licence match their recorded checksums',()=>{
  for(const [file,sha] of [['5.3.0.woff2','ce85091f020920b65762b387b194ef59457ea5b25b760f2dcc35240a94bb8669'],['OFL.txt','91053c23e8a0fe5fc9b5fdbe5ff74ceffd66f6f996c123f1a6ca4c23487c1fff']]){
    assert.equal(createHash('sha256').update(read('public/fonts/noto-sans-arabic-'+file)).digest('hex'),sha);
  }
});
test('the compiled view snapshot exactly matches all source templates',async()=>{
  const {default:cached}=await import('../generated/cloudflare-views.js');
  const files=readdirSync(join(base,'views'),{recursive:true}).map(s=>s.replaceAll('\\','/')).filter(s=>s.endsWith('.ejs'));
  assert.deepEqual(Object.keys(cached).sort(),files.sort());
  for(const key of files)assert.equal(cached[key],read('views/'+key).toString());
});
test('local driver preserves nulls, Unicode, blob boundaries, transaction rollback and constraint codes', async t=>{
  const db=createClient({url:':memory:'}); t.after(()=>db.close());
  await db.executeMultiple('CREATE TABLE items(id INTEGER PRIMARY KEY, title TEXT UNIQUE, photo BLOB, extra TEXT); CREATE TABLE record(id INTEGER REFERENCES items(id))');
  const photo=Buffer.from([1,2,3,4]).subarray(1,3);
  const info=await db.execute({sql:'INSERT INTO items(title,photo) VALUES (:title,:photo)',args:{title:'سۆرانی',photo}});
  assert.equal(info.rowsAffected,1); assert.equal(info.lastInsertRowid,1n);
  const row=(await db.execute('SELECT * FROM items')).rows[0];
  assert.equal(row.title,'سۆرانی');assert.equal(row.extra,null);
  assert.deepEqual([...new Uint8Array(row.photo)],[2,3]);
  const tr=await db.transaction('write');
  await tr.execute('DELETE FROM items');await tr.rollback();
  await assert.rejects(db.execute("INSERT INTO items(title) VALUES ('سۆرانی')"),e=>e.code==='SQLITE_CONSTRAINT'&&e.extendedCode==='SQLITE_CONSTRAINT_UNIQUE');
  await assert.rejects(db.execute('INSERT INTO record VALUES (2)'),e=>e.extendedCode==='SQLITE_CONSTRAINT_FOREIGNKEY');
  assert.equal((await db.execute('SELECT count(*) n FROM items')).rows[0].n,1);
});
test('encrypted logical backup round trip through separate, disposable SQLite files',async t=>{
  assert.ok(sandbox);
  const url=n=>pathToFileURL(join(sandbox,n)).href;
  const source=url('source copy.db'), dest=url('target copy.db');
  const file=join(sandbox,'test.jsonl.gz.enc');
  const setup=spawnSync(process.execPath,['--input-type=module','-e',"await import('./src/db.js')"],{cwd:base,env:{...process.env,DATABASE_URL:source,SHOP_DATABASE_URL:source},encoding:'utf8',timeout:30000});assert.equal(setup.status,0,setup.stderr);
  const db=createClient({url:source});t.after(()=>db.close());
  await db.executeMultiple("CREATE TABLE probe(k INTEGER PRIMARY KEY,v TEXT,b BLOB);INSERT INTO probe VALUES(42,'کوردی',X'0009ff')");
  const env={...process.env,DATABASE_URL:source,SHOP_DATABASE_URL:source,RESTORE_DATABASE_URL:dest,RESTORE_UPLOADS_DIR:join(sandbox,'new-uploads'),BACKUP_ENCRYPTION_KEY:randomBytes(32).toString('base64')};
  function run(action,args){
    const res=spawnSync(process.execPath,['scripts/'+action+'-database.mjs',...args],{cwd:base,env,encoding:'utf8',timeout:30000});
    assert.equal(res.status,0,res.stderr);
  }
  run('backup',['--output',file]);
  run('restore',['--backup',file,'--confirm-restore']);
  const copy=createClient({url:dest});t.after(()=>copy.close());
  const sql='SELECT k,v,hex(b) photo FROM probe';
  assert.deepEqual((await copy.execute(sql)).rows,(await db.execute(sql)).rows);
  assert.equal((await copy.execute('PRAGMA integrity_check')).rows[0][0],'ok');
});
