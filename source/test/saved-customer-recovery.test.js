import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {once} from 'node:events';
import {savedRecoveryContract} from './helpers/saved-recovery-contract.mjs';
import {recoveryCopyFor} from '../src/saved-recovery-copy.js';
import {hashPassword} from '../src/password-hashing.js';
import * as core from '../src/db.js';
import app from '../src/server.js';

const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
after(async()=>{await new Promise(resolve=>server.close(resolve));await core.default.close();});

async function visit(actor,path,body){
  const res=await fetch(root+path,{method:body?'POST':'GET',redirect:'manual',headers:actor.cookie?{cookie:actor.cookie}:{},
    body:body?new URLSearchParams({_csrf:actor.csrf,...body}):undefined});
  const html=await res.text();
  const cookie=res.headers.getSetCookie().find(c=>c.startsWith('sid='));
  if(cookie)actor.cookie=cookie.split(';')[0];
  const token=html.match(/name="_csrf" value="([^"]+)"/);
  if(token)actor.csrf=token[1];
  return {html,status:res.status,location:res.headers.get('location'),headers:res.headers};
}
const extract=html=>html.match(/data-recovery-secret[^>]*>([A-F0-9-]{35})</)?.[1];
const password=()=>crypto.randomBytes(18).toString('hex')+'Za9!';
test('saved recovery has a single winner and stays independent of email attempts',()=>savedRecoveryContract(core));
test('staff and unverified pending customers cannot issue a recovery code',async()=>{
  for(const [role,verified] of [['admin',true],['manager',true],['customer',false]]){
    const email=role+'@only.example.invalid',passwordHash=await hashPassword(password());
    const id=await core.createUser(email,passwordHash,role,'Test',null,verified);
    const sid=await core.createSession(id);
    assert.ok(!await core.issueSavedCustomerCode(id,sid,{role:'customer',email,passwordHash}));
  }
});
test('saved code is not stored in plaintext, expires and cannot survive an email password reset',async()=>{
  const email='expiry@only.example.invalid',passwordHash=await hashPassword(password());
  const id=await core.createUser(email,passwordHash,'customer','Test');
  const sid=await core.createSession(id),proof={role:'customer',email,passwordHash};
  const secret=await core.issueSavedCustomerCode(id,sid,proof);
  const stored=(await core.default.execute({sql:'SELECT token_hash FROM password_reset_tokens WHERE user_id=?',args:[id]})).rows[0];
  assert.ok(/^saved:v1:[0-9a-f]{64}$/.test(stored.token_hash)&&!stored.token_hash.includes(secret.replaceAll('-','').toLowerCase()));
  await core.default.execute({sql:'UPDATE password_reset_tokens SET expires_at_ms=? WHERE user_id=?',args:[Date.now()-1,id]});
  assert.ok(!await core.resetWithSavedCustomerCode(email,secret,passwordHash));
  const fresh=await core.issueSavedCustomerCode(id,sid,proof);
  const mail=crypto.randomBytes(32).toString('hex');
  assert.ok(await core.createPasswordResetToken(id,mail,Date.now()+60_000));
  assert.ok((await core.resetPasswordWithCode(email,mail,passwordHash)).ok);
  assert.ok(!await core.resetWithSavedCustomerCode(email,fresh,passwordHash));
});
test('the public recovery form supports six languages and does not send email when unavailable',async()=>{
  for(const locale of ['nl','en','fr','ar','ckb','kmr']){
    const page=await visit({},'/forgot-password?lang='+locale);
    const words=recoveryCopyFor(locale);
    assert.equal(page.status,200);
    assert.ok(page.html.includes(words.enter) && page.html.includes(words.label),locale);
    assert.ok(page.html.includes('action="/forgot-password/saved"')&&!page.html.includes('action="/forgot-password"'));
    assert.equal(Object.keys(words).length,Object.keys(recoveryCopyFor('en')).length);
  }
});
test('HTTP signup, reauthentication, saved recovery, no replay, logout of other sessions and sign-in', async()=>{
  const email='recovery-e2e@only.example.invalid',pw=password(),changed=password();
  const owner={},visitor={},second={};
  assert.equal((await visit(visitor,'/account/recovery-code')).status,302);
  await visit(owner,'/register');
  const created=await visit(owner,'/register',{email,password:pw,confirmPassword:pw,fullName:'Test customer',termsAccepted:'on',accountIntent:'create-or-sign-in'});
  assert.equal(created.status,303);
  const welcome=await visit(owner,'/');
  assert.ok(welcome.html.includes('/account/recovery-code'));
  await visit(second,'/login');
  assert.equal((await visit(second,'/login',{email,password:pw})).status,303);
  const form=await visit(owner,'/account/recovery-code');
  assert.equal(form.status,200);
  const wrong=await visit(owner,'/account/recovery-code',{currentPassword:password()});
  assert.equal(wrong.status,400);
  assert.ok(!extract(wrong.html));
  const issued=await visit(owner,'/account/recovery-code',{currentPassword:pw});
  assert.equal(issued.status,200);
  assert.match(issued.headers.get('cache-control'),/no-store/);
  assert.equal(issued.headers.get('referrer-policy'),'no-referrer');
  const recoveryCode=extract(issued.html);
  assert.ok(recoveryCode && !issued.html.includes(pw));
  assert.ok(!(await visit(owner,'/')).html.includes('/account/recovery-code'));
  assert.ok(!(await visit(owner,'/account/recovery-code')).html.includes(recoveryCode));
  await visit(visitor,'/forgot-password');
  const fields={email,recoveryCode,password:changed,confirmPassword:changed};
  const invalid=await visit(visitor,'/forgot-password/saved',{...fields,recoveryCode:'A'.repeat(32)});
  assert.equal(invalid.status,400);
  assert.ok(!invalid.html.includes('A'.repeat(32))&&!invalid.html.includes(changed));
  const mismatch=await visit(visitor,'/forgot-password/saved',{...fields,confirmPassword:'no'});
  assert.equal(mismatch.status,400);
  const absent=await visit(visitor,'/forgot-password/saved',{...fields,_csrf:''});
  assert.ok([403,303].includes(absent.status));
  assert.equal((await visit(owner,'/account')).status,200);
  const restored=await visit(visitor,'/forgot-password/saved',fields);
  const replacement=extract(restored.html);
  assert.equal(restored.status,200);
  assert.ok(replacement && replacement!==recoveryCode && !restored.html.includes(recoveryCode) && !restored.html.includes(changed));
  assert.equal((await visit(visitor,'/forgot-password/saved',fields)).status,400);
  for(const actor of [owner,second,visitor])assert.equal((await visit(actor,'/account')).status,302);
  await visit(visitor,'/login');
  assert.equal((await visit(visitor,'/login',{email,password:pw})).status,200);
  assert.equal((await visit(visitor,'/login',{email,password:changed})).status,303);
  assert.equal((await visit(visitor,'/account')).status,200);
});
