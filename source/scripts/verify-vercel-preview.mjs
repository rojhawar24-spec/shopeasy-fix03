// Public catalog and protected preview share the same fail-closed database checks; live sales remain disabled.
import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getMfaEncryptionKey } from '../src/mfa.js';
if(process.env.VERCEL !== '1' || !['preview','production'].includes(process.env.VERCEL_ENV) || process.env.SHOP_DB_BACKEND !== 'postgres-preview' || process.env.RATE_LIMIT_BACKEND !== 'postgres-shared' || !process.env.SHOP_POSTGRES_URL) throw new Error('ShopEasy requires its verified PostgreSQL configuration');
// R3 requires operator-specific pooler pins. Validate the existing secret in
// the build environment without retrieving or displaying its password.
let endpoint;
try { endpoint=new URL(process.env.SHOP_POSTGRES_URL); }
catch { throw new Error('Invalid PostgreSQL connection format'); }
const operator=endpoint.username.match(/^shopeasy_runtime\.([a-z0-9]{20})$/);
if(endpoint.protocol!=='postgresql:' || endpoint.port!=='6543' || endpoint.pathname!=='/postgres' || !endpoint.password || endpoint.search || endpoint.hash || /[?#]/.test(endpoint.href) || !operator || !/^aws-[0-9]+-[a-z]{2}(?:-[a-z]+)+-[0-9]+\.pooler\.supabase\.com$/.test(endpoint.hostname)) throw new Error('Invalid PostgreSQL pooler endpoint');
if(!process.env.SHOP_SUPABASE_PROJECT_REF || !process.env.SHOP_SUPABASE_POOLER_HOST) {
  console.info('Required non-secret pooler pins: project='+operator[1]+' host='+endpoint.hostname);
  throw new Error('ShopEasy R3 requires explicit operator-specific pooler pins');
}
if(process.env.SHOP_SUPABASE_PROJECT_REF!==operator[1] || process.env.SHOP_SUPABASE_POOLER_HOST!==endpoint.hostname) throw new Error('ShopEasy R3 pooler pins do not match configured database');
const cert=new X509Certificate(readFileSync(new URL('../postgres/supabase-ca.pem',import.meta.url)));
const fingerprint=cert.fingerprint256.replace(/:/g,'').toLowerCase();
if(!cert.ca || fingerprint!=='807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa' || Date.parse(cert.validFrom)>Date.now() || Date.parse(cert.validTo)<=Date.now()) throw new Error('Supabase CA validation failed');
// Fail the build for an absent or malformed manager encryption key; never print it.
getMfaEncryptionKey().fill(0);
console.info('Vercel target, pinned Supabase CA and MFA key format verified.');
