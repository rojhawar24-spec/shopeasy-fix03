import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isPinnedPublicPostgresCA,releaseFiles,writeChecksumManifest} from '../scripts/release-files.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const reviewed=fs.readFileSync(path.join(root,'postgres/supabase-ca.pem'),'utf8');
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shopeasy-ca-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'postgres'));
  fs.writeFileSync(path.join(dir,'postgres/supabase-ca.pem'),reviewed);
  return dir;
}
test('release includes only the pinned public PostgreSQL CA and hashes its exact bytes',t=>{
  const dir=fixture(t);
  assert.equal(isPinnedPublicPostgresCA(dir,'postgres/supabase-ca.pem'),true);
  assert.deepEqual(releaseFiles(dir),['postgres/supabase-ca.pem']);
  const hashes=writeChecksumManifest(dir);
  assert.match(hashes.get('postgres/supabase-ca.pem'),/^[0-9a-f]{64}$/);
});
test('release refuses even a public certificate at a non-allowlisted PEM path',t=>{
  const dir=fixture(t);
  fs.writeFileSync(path.join(dir,'unreviewed.pem'),reviewed);
  assert.throws(()=>releaseFiles(dir),/Private\/temporary file/);
});
test('release rejects appended PEM material, duplicate certs and damaged trust anchors',t=>{
  const dir=fixture(t),file=path.join(dir,'postgres/supabase-ca.pem');
  for(const candidate of [reviewed+'\n-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n',
    reviewed+'\n'+reviewed, reviewed.replace(/\n([A-Za-z0-9])/,(_,c)=>'\n'+(c==='A'?'B':'A'))]){
    fs.writeFileSync(file,candidate);
    assert.equal(isPinnedPublicPostgresCA(dir,'postgres/supabase-ca.pem'),false);
    assert.throws(()=>releaseFiles(dir),/Private\/temporary file/);
  }
});
test('release still rejects credentials, keys and databases outside the public CA exception',t=>{
  const dir=fixture(t);
  for(const file of ['.env','client.key','customer.sqlite','secret.pfx']){
    fs.writeFileSync(path.join(dir,file),'synthetic sentinel');
    assert.throws(()=>releaseFiles(dir),/Private\/temporary file/);
    fs.rmSync(path.join(dir,file));
  }
});
