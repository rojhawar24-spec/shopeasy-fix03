import { installLocalSqliteTransactionQueue, retryLocalSqliteLock } from './local-sqlite-transaction-queue.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The local driver decodes a URI path, but Windows needs a drive prefix
// without the leading slash. Keep encoded characters, flags and UNC authorities
// unchanged. Use the same value for both the parent directory and the client.
export function localFileForLibsql(url, platform=process.platform) {
  return platform==='win32'?url.replace(/^file:\/\/\/([a-z]:\/)/i,'file:$1'):url;
}

// The original hosted store retains its existing target. For a separate
// operator, require both project and pooler pins outside the connection URL.
// Refuse partial overrides, alternate roles, additional parameters and fragments.
export function matchesStorePooler(endpoint, env) {
  const ref=env.SHOP_SUPABASE_PROJECT_REF;
  const host=env.SHOP_SUPABASE_POOLER_HOST;
  if(endpoint.protocol!=='postgresql:' || endpoint.port!=='6543' || endpoint.pathname!=='/postgres' ||
    !endpoint.password || endpoint.search || endpoint.hash || /[?#]/.test(endpoint.href))return false;
  if(ref===undefined && host===undefined) {
    return /^aws-[0-9]+-eu-central-1\.pooler\.supabase\.com$/.test(endpoint.hostname)
      && endpoint.username==='shopeasy_runtime.vpvxztfqwtczflhxzwuw';
  }
  return typeof ref==='string' && /^[a-z0-9]{20}$/.test(ref) && typeof host==='string'
    && /^aws-[0-9]+-[a-z]{2}(?:-[a-z]+)+-[0-9]+\.pooler\.supabase\.com$/.test(host)
    && endpoint.hostname===host && endpoint.username==='shopeasy_runtime.'+ref;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const unsupportedServerlessTarget = process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
export const isPostgresPreview = process.env.VERCEL === '1' && ['preview', 'production'].includes(process.env.VERCEL_ENV) && process.env.SHOP_DB_BACKEND === 'postgres-preview' && process.env.RATE_LIMIT_BACKEND === 'postgres-shared';
if (unsupportedServerlessTarget && !isPostgresPreview) {
  throw new Error('This ShopEasy release does not support Vercel/AWS Lambda serverless deployment: its shared rate limiter is provided by Cloudflare Durable Objects. Deploy with Cloudflare Workers + Turso (see CLOUDFLARE-DEPLOYMENT.md), or use a single persistent Node.js instance with RATE_LIMIT_BACKEND=memory-single-instance. Free plans have hard limits and are not unlimited.');
}

export const isPostgresStaging = isPostgresPreview || process.env.SHOP_DB_BACKEND === 'postgres-staging';
let rawClient;
let localStartupDatabase=false;
// Startup-only retry budget covers several seconds of competing schema writes
// on a loaded host; the ordinary runtime transaction queue retains its 8-attempt limit.
const LOCAL_STARTUP_LOCK_ATTEMPTS=20;
if (isPostgresStaging) {
  if (!isPostgresPreview && process.env.NODE_ENV !== 'test') throw new Error('PostgreSQL runtime is not release-certified');
  const connectionString = isPostgresPreview ? process.env.SHOP_POSTGRES_URL : process.env.SHOP_POSTGRES_TEST_URL;
  if (!connectionString) throw new Error('Required PostgreSQL connection is missing');
  const endpoint = new URL(connectionString);
  if (!isPostgresPreview && (!['postgres:', 'postgresql:'].includes(endpoint.protocol) || !['localhost','127.0.0.1'].includes(endpoint.hostname) || endpoint.pathname !== '/shopeasy_ci')) throw new Error('PostgreSQL tests require a disposable local shopeasy_ci database');
  if (isPostgresPreview && !matchesStorePooler(endpoint,process.env)) throw new Error('Invalid staging database configuration');
  const {Pool} = await import('pg');
  const {createLegacyBridge} = await import('../postgres/bridge.mjs');
  rawClient = createLegacyBridge(new Pool({connectionString,max:isPostgresPreview?2:3,connectionTimeoutMillis:5000,idleTimeoutMillis:isPostgresPreview?1000:5000,allowExitOnIdle:isPostgresPreview,...(isPostgresPreview ? {ssl:{ca:fs.readFileSync(new URL('../postgres/supabase-ca.pem',import.meta.url),'utf8'),rejectUnauthorized:true}} : {})}),{runtime:true});
} else {
// Only local or remote libSQL stores need the SQLite driver. The Vercel build prunes optional binaries after integration testing.
const {createClient} = await import('@libsql/client');
const {expandConfig,isInMemoryConfig} = await import('@libsql/core/config');
const isCloudflareWorker = process.env.CLOUDFLARE_WORKER === '1';
const isRemoteProduction = isCloudflareWorker;

if (isRemoteProduction && (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)) {
  throw new Error('Production database is not configured for Cloudflare Worker. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.');
}

let url;
let authToken;
if (isRemoteProduction) {
  url = process.env.TURSO_DATABASE_URL;
  authToken = process.env.TURSO_AUTH_TOKEN;
} else if (process.env.DATABASE_URL) {
  // Oracle/persistent Node path: DATABASE_URL takes precedence and can point to a local SQLite file.
  url = String(process.env.DATABASE_URL).trim();
  authToken = /^file:/i.test(url) ? undefined : process.env.TURSO_AUTH_TOKEN;
} else if (process.env.SHOP_DATABASE_URL) {
  // Backward-compatible alias for older local and Turso setups.
  url = process.env.SHOP_DATABASE_URL;
  authToken = process.env.TURSO_AUTH_TOKEN;
} else {
  const dataDir = path.join(root, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  url = pathToFileURL(path.join(dataDir, 'shop.db')).href;
}

if (/^file:/i.test(String(url))) {
  url=localFileForLibsql(String(url));
  // Use the same decoded path as the installed driver. An explicit temporary or
  // external database must not create an unrelated data directory in the source.
  const config=expandConfig({url,authToken},true);
  if(!isInMemoryConfig(config)) fs.mkdirSync(path.dirname(path.resolve(config.path)),{recursive:true});
}
rawClient = createClient({ url, authToken });
const isLocalFileDatabase = /^file:/i.test(String(url || ''));
localStartupDatabase=isLocalFileDatabase;

// WAL keeps local SQLite readers from blocking a writer's COMMIT and is the
// recommended journal mode for this single-instance file-backed deployment.
// Do not send local SQLite PRAGMAs to the remote Turso/Cloudflare client.
if (isLocalFileDatabase) {
  // libSQL can replace its underlying connection; a connection-local busy_timeout
  // is not a durable guarantee. Retry explicit lock conflicts during WAL setup.
  await retryLocalSqliteLock(()=>rawClient.execute('PRAGMA journal_mode = WAL'),LOCAL_STARTUP_LOCK_ATTEMPTS);
}

// The local-file SQLite adapter uses SQLite in-process. Concurrent transaction
// lifetimes on one client can interleave and strand a failed COMMIT; serialize
// local writes and always release the slot after commit, rollback, or close.
// Remote Turso/Cloudflare keeps the driver's native concurrency behavior.
if (isLocalFileDatabase) installLocalSqliteTransactionQueue(rawClient);

}

export const db = rawClient;
// Local SQLite has no cross-request Worker I/O ownership restriction.
export const isLocalSqliteDatabase = localStartupDatabase;

// Only the audited startup schema/backfill operations may use this helper.
// A transaction's individual statements and ordinary order/customer writes
// never use this retry path. Each local retry requires an explicit lock error.
export function retryStartupDatabaseOperation(operation,connection=db) {
  return localStartupDatabase&&connection===db?retryLocalSqliteLock(operation,LOCAL_STARTUP_LOCK_ATTEMPTS):operation();
}

export async function execute(sql, connection = db) {
  return connection.execute(sql);
}

export async function executeMultiple(sql, connection = db) {
  return connection.executeMultiple(sql);
}

// PostgreSQL enforces read-only transactions. Do not route side-effecting
// SELECT functions or explicit row locks through this path.
function executeReadQuery(sql, args, connection) {
  const simpleRead = /^\s*SELECT\b/i.test(sql) && !/\b(?:consume_request_limit|pg_advisory\w*|nextval|setval|set_config|FOR\s+(?:UPDATE|SHARE|NO\s+KEY\s+UPDATE|KEY\s+SHARE))\b/i.test(sql);
  return isPostgresStaging && connection === db && simpleRead
    ? db.executeRead({sql,args})
    : connection.execute({sql,args});
}

export async function getRow(sql, args = [], connection = db) {
  const result = await executeReadQuery(sql,args,connection);
  return result.rows[0] ? { ...result.rows[0] } : undefined;
}

export async function getRows(sql, args = [], connection = db) {
  const result = await executeReadQuery(sql,args,connection);
  return result.rows.map(row => ({ ...row }));
}

export async function run(sql, args = [], connection = db) {
  const result = await connection.execute({ sql, args });
  return { changes: Number(result.rowsAffected), lastInsertRowid: Number(result.lastInsertRowid || 0) };
}
