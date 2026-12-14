import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectLocalDatabaseConfig} from '../scripts/audit-free-local-database.mjs';
const local={DATABASE_URL:'file:./data/shop.db',RATE_LIMIT_BACKEND:'memory-single-instance'};
test('local database audit accepts an on-disk backend despite installed optional PostgreSQL client',()=>{
  assert.deepEqual(inspectLocalDatabaseConfig(local),{localFile:true,singleInstanceLimiter:true,noRequiredHostedDatabase:true});
  assert.equal(inspectLocalDatabaseConfig({SHOP_DATABASE_URL:'file:./data/shop.db'}).localFile,true);
  assert.equal(inspectLocalDatabaseConfig({}).localFile,true);
  assert.equal(inspectLocalDatabaseConfig({...local,SHOP_DATABASE_URL:'libsql://unused.example.test'}).localFile,true);
  assert.equal(inspectLocalDatabaseConfig({...local,RATE_LIMIT_BACKEND:'postgres-shared'}).singleInstanceLimiter,false);
});
test('local database audit rejects remote, memory, unsupported or ambiguous configurations',()=>{
  for(const env of [
    {...local,SHOP_DB_BACKEND:'postgres-staging'},
    {...local,SHOP_DB_BACKEND:'postgres-preview'},
    {...local,SHOP_DB_BACKEND:'unsupported'},
    {...local,VERCEL:'1'},
    {...local,AWS_LAMBDA_FUNCTION_NAME:'fixture'},
    {...local,CLOUDFLARE_WORKER:'1'},
    {...local,DATABASE_URL:'libsql://fixture.example.test'},
    {...local,DATABASE_URL:'file::memory:'},
    {...local,DATABASE_URL:'file:'},
    {...local,DATABASE_URL:'   '},
    {SHOP_DATABASE_URL:'libsql://fixture.example.test'}
  ]){
    const report=inspectLocalDatabaseConfig(env);
    assert.equal(report.localFile,false);
    assert.equal(report.noRequiredHostedDatabase,false);
  }
});
test('local database audit never returns credentials or source URLs',()=>{
  const report=inspectLocalDatabaseConfig({...local,TURSO_AUTH_TOKEN:'synthetic-secret-marker',SHOP_POSTGRES_URL:'postgresql://test:secret@example.test/db'});
  assert.doesNotMatch(JSON.stringify(report),/secret|example\.test|file:/);
});
