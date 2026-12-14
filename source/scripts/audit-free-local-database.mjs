#!/usr/bin/env node
// Static, read-only checklist. Never opens a database or emits environment values.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { expandConfig, isInMemoryConfig } from '@libsql/core/config';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

export function inspectLocalDatabaseConfig(env={}){
  const backend=String(env.SHOP_DB_BACKEND||'');
  const serverless=env.VERCEL==='1'||Boolean(env.AWS_LAMBDA_FUNCTION_NAME)||env.CLOUDFLARE_WORKER==='1';
  const supportedLocalBackend=!backend||['sqlite','libsql'].includes(backend);
  const url=env.DATABASE_URL?String(env.DATABASE_URL).trim():env.SHOP_DATABASE_URL||'file:./data/shop.db';
  let localFile=false;
  if(!serverless&&supportedLocalBackend&&/^file:/i.test(url)){
    try{
      const config=expandConfig({url,authToken:undefined},true);
      localFile=!isInMemoryConfig(config)&&typeof config.path==='string'&&config.path.length>0;
    }catch{}
  }
  return {
    localFile,
    singleInstanceLimiter:env.RATE_LIMIT_BACKEND==='memory-single-instance',
    // Optional PostgreSQL/libSQL dependencies do not imply a hosted connection or subscription.
    noRequiredHostedDatabase:localFile
  };
}

export function auditLocalDatabase(){
  const localEnvExists=fs.existsSync(path.join(root,'.env'));
  // dotenv's parsing rules and precedence: process environment overrides .env.
  // If .env is absent, only a hypothetical example configuration is assessed.
  const env={...dotenv.parse(read(localEnvExists?'.env':'.env.example')),...process.env};
  const config=inspectLocalDatabaseConfig(env);
  const source=read('src/database.js');
  const backup=read('scripts/backup-database.mjs');
  const ignore=read('.gitignore');
  const checks=[];
  const add=(name,passed,level='critical')=>checks.push({name,passed,level});
  const [major,minor,patch]=process.versions.node.split('.').map(Number);
  add('Supported Node 24.22.2+ runtime',major===24&&(minor>22||(minor===22&&patch>=2)));
  add('Local file-backed SQLite selected',config.localFile);
  add('One server instance with in-memory limiter configured',config.singleInstanceLimiter);
  add('Local SQLite WAL enabled',source.includes("rawClient.execute('PRAGMA journal_mode = WAL')"));
  add('Local SQLite write queue installed',source.includes('installLocalSqliteTransactionQueue(rawClient)'));
  add('Private .env, database and uploads ignored from Git',/\.env\b/.test(ignore)&&/data\//.test(ignore)&&/uploads\//.test(ignore));
  add('Encrypted logical backup available',/BACKUP_ENCRYPTION_KEY/.test(backup)&&/writeCompressedBackup/.test(backup));
  add('No required hosted database subscription for selected local backend',config.noRequiredHostedDatabase);
  const status=checks.some(c=>!c.passed&&c.level==='critical')?'NEEDS_ACTION':'STATIC_READY';
  return {status,environment:localEnvExists?'local .env plus environment overrides':'example template plus environment overrides only',databaseRowsChecked:false,backupRestoreTested:false,instanceCountVerified:false,checks};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=auditLocalDatabase();
  console.log(JSON.stringify(result,null,2));
  if(result.status==='NEEDS_ACTION')process.exitCode=1;
}
