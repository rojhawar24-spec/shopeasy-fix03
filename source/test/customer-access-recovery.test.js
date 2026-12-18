import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {verifyRecoveryLock} from './helpers/recovery-lock-contract.mjs';
import * as core from '../src/db.js';
import app from '../src/server.js';

const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
after(async()=>{await new Promise(resolve=>server.close(resolve));await core.default.close();});
async function open(path,actor={},body){
  const res=await fetch(root+path,{redirect:'manual',method:body?'POST':'GET',
    headers:actor.cookie?{cookie:actor.cookie}:{},body:body?new URLSearchParams({_csrf:actor.csrf,...body}):undefined});
  const html=await res.text();
  const cookie=res.headers.getSetCookie().find(v=>v.startsWith('sid='));
  if(cookie)actor.cookie=cookie.split(';')[0];
  const token=html.match(/name="_csrf" value="([^"]+)"/);
  if(token)actor.csrf=token[1];
  return {html,status:res.status,location:res.headers.get('location')};
}

test('recovery releases only the confirmed account lock, consumes the code and revokes sessions',()=>verifyRecoveryLock(core));
test('default customer registration starts a new session, duplicate signup cannot sign in, and password works after logout',async()=>{
  const actor={},other={};
  const fields={fullName:'New Customer',email:'signup-flow@example.invalid',password:'Test-day-51',confirmPassword:'Test-day-51',termsAccepted:'on'};
  const page=await open('/register',actor);
  assert.equal(page.status,200);
  const previous=actor.cookie;
  const signup=await open('/register',actor,fields);
  assert.equal(signup.status,303);
  assert.equal(signup.location,'/');
  assert.notEqual(actor.cookie,previous);
  assert.equal((await open('/account',actor)).status,200);
  assert.equal((await open('/account',{cookie:previous})).status,302);
  const row=await core.getUserAuthByEmail(fields.email);
  assert.equal(Number(row.email_verification_required),0);
  assert.equal(row.email_verified_at,null);
  await open('/register',other);
  const duplicate=await open('/register',other,{...fields,email:fields.email.toUpperCase(),password:'Other-day-51',confirmPassword:'Other-day-51'});
  assert.equal(duplicate.status,200);
  assert.equal((await open('/account',other)).status,302);
  assert.equal((await open('/logout',actor,{})).status,303);
  assert.equal((await open('/account',actor)).status,302);
  await open('/login',actor);
  const login=await open('/login',actor,{email:fields.email,password:fields.password,next:'/checkout'});
  assert.equal(login.status,303);
  assert.equal(login.location,'/checkout');
  assert.equal((await open('/account',actor)).status,200);
});
test('unconfigured recovery offers help instead of claiming a code was sent, including stale links',async()=>{
  const actor={};
  const page=await open('/forgot-password?sent=1',actor);
  assert.equal(page.status,200);
  assert.match(page.html,/data-recovery-unavailable/);
  assert.doesNotMatch(page.html,/action="\/forgot-password"|name="code"/);
  const result=await open('/forgot-password',actor,{action:'send',email:'unknown@example.invalid'});
  assert.equal(result.status,503);
  assert.match(result.html,/data-recovery-unavailable/);
  assert.doesNotMatch(result.html,/name="code"/);
});
test('signup carries a checkout destination, and an expired signup form can be reopened without exposing fields',async()=>{
  const actor={};
  await open('/register?next=%2Fcheckout',actor);
  const fields={fullName:'Shop Visitor',email:'return-to-cart@example.invalid',password:'Rainy-day-75',confirmPassword:'Rainy-day-75',termsAccepted:'on',next:'/checkout'};
  const expired=actor.csrf;
  delete actor.cookie;
  await open('/register',actor);
  assert.notEqual(actor.csrf,expired);
  const malformed=await open('/register',actor,{...fields,_csrf:'malformed'});
  assert.equal(malformed.status,403);
  const stale=await open('/register',actor,{...fields,_csrf:expired});
  assert.equal(stale.status,303);
  assert.equal(stale.location,'/register?notice=security-refresh&next=%2Fcheckout');
  assert.equal(await core.getUserAuthByEmail(fields.email)==null,true);
  const form=await open(stale.location,actor);
  assert.match(form.html,/data-auth-error/);
  const ok=await open('/register',actor,fields);
  assert.equal(ok.status,303);
  assert.equal(ok.location,'/checkout');
});

test('quote-only checkout explains the restriction before asking for personal details',async()=>{
  const {readFileSync}=await import('node:fs');
  const view=readFileSync(new URL('../views/checkout.ejs',import.meta.url),'utf8');
  assert.match(view,/if\(demoCheckoutOnly && !quoteReady\)/);
  assert.ok(view.indexOf('data-checkout-quote-only')>=0 && view.indexOf('data-checkout-quote-only')<view.indexOf('name="customerEmail"'));
});
