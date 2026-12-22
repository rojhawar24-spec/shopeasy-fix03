import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {db} from '../src/database.js';
import {inspectDatabaseIntegrity,DATABASE_INTEGRITY_CHECK_NAMES} from '../src/services/database-integrity.js';
import {verifyDatabaseIntegrityContract} from './helpers/database-integrity-contract.mjs';
await import('../src/db.js');
after(async()=>{await db.close();});

test('real SQLite: integrity audit detects six synthetic inconsistencies and rolls back all fixture writes',()=>verifyDatabaseIntegrityContract(db));
test('integrity audit rejects missing, duplicate or unsafe counts instead of claiming success',async()=>{
  const clean=DATABASE_INTEGRITY_CHECK_NAMES.map(check_name=>({check_name,violations:0}));
  for(const rows of [clean.slice(1),[...clean.slice(1),clean[1]],clean.map((row,i)=>i===0?{...row,violations:-1}:row),clean.map((row,i)=>i===0?{...row,violations:NaN}:row),clean.map((row,i)=>i===0?{...row,violations:null}:row)]){
    await assert.rejects(inspectDatabaseIntegrity({async execute(){return {rows};}}),/DATABASE_INTEGRITY_/);
  }
  assert.equal((await inspectDatabaseIntegrity({async execute(sql){assert.match(sql,/^SELECT /);assert.doesNotMatch(sql,/\b(?:INSERT|UPDATE|DELETE|DROP|ALTER)\b/i);return {rows:clean};}})).status,'PASS');
});
