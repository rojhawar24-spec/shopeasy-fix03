import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { accountAccessCopy } from '../src/registration-copy.js';

test('registration recovery, credential checks and session rotation over HTTP', {timeout:45_000}, async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shopeasy-access-'));
  const original={...process.env};
  let server,store;
  try {
    for(const key of Object.keys(process.env)) {
      if(/DATABASE|TURSO|MOLLIE|RESEND|PEPPOL|MANAGER|MFA|^AI_|SECRET|TOKEN|PASSWORD|API_KEY|^VERCEL/.test(key))delete process.env[key];
    }
    Object.assign(process.env,{NODE_ENV:'test',CUSTOMER_SIGNUP_MODE:'password',CLOUDFLARE_WORKER:'0',
      DATABASE_URL:pathToFileURL(path.join(dir,'access.db')).href,SEED_DEMO_DATA:'false',
      RATE_LIMIT_BACKEND:'memory-single-instance',TRUST_PROXY:'0',BASE_URL:'https://disposable.example.test'});
    store=await import('../src/db.js');
    const {default:app}=await import('../src/server.js');
    server=app.listen(0,'127.0.0.1');
    await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    const email='access@example.invalid', password=crypto.randomBytes(22).toString('hex')+'Aa!';
    const fields={email,fullName:'Original name',password,confirmPassword:password,termsAccepted:'on',accountIntent:'create-or-sign-in',next:'/account'};
    const hash=crypto.createHash('sha256').update(email).digest('hex');
    const get=(url,cookie='')=>fetch(base+url,{headers:{cookie},redirect:'manual'});
    const cookieOf=r=>r.headers.getSetCookie().find(s=>s.startsWith('sid='))?.split(';')[0];
    const sessionId=cookie=>cookie.slice(4);
    async function submit(overrides={},route='/register') {
      const first=await get('/session/csrf');
      const cookie=cookieOf(first), {csrf}=await first.json();
      const response=await fetch(base+route,{method:'POST',headers:{cookie:cookie+'; shop_lang=nl'},
        body:new URLSearchParams({_csrf:csrf,...fields,...overrides}),redirect:'manual'});
      const html=await response.text();
      assert.ok(!html.includes(password),'never reflect a password');
      return {response,html,cookie,current:cookieOf(response)||cookie};
    }
    async function denied(result) {
      assert.equal(result.response.status,200);
      assert.equal((await get('/account',result.current)).status,302);
    }
    await t.test('fresh or expired sessions need a round trip, with no session ID in JSON',async()=>{
      const first=await get('/session/csrf');
      const cookie=cookieOf(first), data=await first.json();
      assert.equal(data.sessionReady,false);
      assert.deepEqual(Object.keys(data).sort(),['csrf','sessionReady']);
      const second=await get('/session/csrf',cookie);
      assert.equal((await second.json()).sessionReady,true);
      assert.match(second.headers.get('cache-control'),/no-store/);
      await store.destroySession(sessionId(cookie));
      const renewed=await get('/session/csrf',cookie);
      assert.equal((await renewed.json()).sessionReady,false);
      assert.equal((await (await get('/session/csrf',cookieOf(renewed))).json()).sessionReady,true);
    });
    await t.test('all six locales explain the dual action and cookie recovery',async()=>{
      for(const lang of ['nl','en','fr','ar','ckb','kmr']) {
        const html=await (await get('/register?lang='+lang)).text();
        assert.ok(html.includes('name="accountIntent" value="create-or-sign-in"'));
        const copy=accountAccessCopy(lang);
        assert.ok(html.includes(copy.action) && html.includes(copy.cookies) && html.includes(copy.hint),lang);
        assert.ok(copy.retry.length>10);
      }
    });
    await t.test('new customer reaches home and can reload the private account',async()=>{
      const r=await submit();
      assert.equal(r.response.status,303);
      assert.equal(r.response.headers.get('location'),'/');
      assert.ok(r.cookie!==r.current);
      assert.equal((await get('/account',r.current)).status,200);
      assert.equal((await get('/account',r.cookie)).status,302);
      await store.destroySession(sessionId(r.current));
    });
    const before=await store.getUserAuthByEmail(email);
    await t.test('registration alone cannot authenticate a duplicate',async()=>{
      const r=await submit({accountIntent:''});
      await denied(r);
      assert.ok(r.html.includes('action="/login"'));
    });
    await t.test('a wrong password stays on registration, records a strike and never replaces an account',async()=>{
      const invalid=crypto.randomBytes(20).toString('hex');
      const r=await submit({password:invalid,confirmPassword:invalid,fullName:'Other name'});
      await denied(r);
      assert.ok(!r.html.includes(invalid));
      assert.ok(r.html.includes('action="/register"') && r.html.includes(accountAccessCopy('nl').retry));
      const row=(await store.default.execute({sql:'SELECT attempts FROM account_login_limits WHERE email_hash=?',args:[hash]})).rows[0];
      assert.equal(Number(row.attempts),1);
    });
    await t.test('correct password signs in without changing data and rejects a return to login',async()=>{
      const r=await submit({fullName:'Other name',next:'/login?next=/login'});
      assert.equal(r.response.status,303);
      assert.equal(r.response.headers.get('location'),'/');
      assert.ok(r.cookie!==r.current);
      assert.equal((await get('/account',r.current)).status,200);
      assert.equal((await get('/account',r.cookie)).status,302);
      const after=await store.getUserAuthByEmail(email);
      for(const key of ['id','full_name','role','password_hash','email_verified_at','email_verification_required','terms_accepted_at'])assert.ok(before[key]===after[key],key);
      assert.equal(Number((await store.getSession(sessionId(r.current))).user_id),Number(before.id));
      await store.destroySession(sessionId(r.current));
    });
    await t.test('the normal login lockout applies even with the correct password',async()=>{
      for(let i=0;i<10;i++)await store.recordAccountLoginFailure(hash);
      assert.equal(await store.isAccountLoginBlocked(hash),true);
      await denied(await submit());
      await store.clearAccountLoginFailures(hash);
    });
    await t.test('only customers can use the shortcut, without bypassing pending verification or MFA',async()=>{
      for(const [role,verified] of [['admin',true],['manager',true],['customer',false]]) {
        const address=role+'@access.example.invalid';
        await store.createUser(address,before.password_hash,role,'Test fixture',null,verified);
        await denied(await submit({email:address}));
      }
    });
    await t.test('a safe destination survives the second attempt',async()=>{
      const r=await submit({next:'/wishlist'});
      assert.equal(r.response.status,303);
      assert.equal(r.response.headers.get('location'),'/wishlist');
    });
    await t.test('returning customer attempts use the standard login IP budget',async()=>{
      // Seven returning attempts above (including denied ones), plus three logins.
      for(let i=0;i<3;i++)assert.equal((await submit({},'/login')).response.status,303);
      assert.equal((await submit()).response.status,429);
    });
  } finally {
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    if(store)store.default.close();
    for(const key of Object.keys(process.env))if(!(key in original))delete process.env[key];
    Object.assign(process.env,original);
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:10});
  }
});
