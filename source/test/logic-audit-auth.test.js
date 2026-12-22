import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {passwordValidationIssue} from '../src/security.js';
import { verifyPassword, DUMMY_PASSWORD_HASH } from '../src/password-hashing.js';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const database=read('src/db.js'),server=read('src/server.js');
function loadFunction(source,name,anchor,context){
 const prefix=(name==='revokeCredentialSessions'?'':'export ')+'async function '+name+'(';
 const start=source.indexOf(prefix),end=source.indexOf(anchor,start+prefix.length);
 assert.ok(start>=0&&end>start);
 return vm.runInNewContext('(()=>{'+source.slice(start,end).replace(/^export /,'')+';return '+name+';})()',context);
}
function route(path,context){
 const prefix="app.post('"+path+"'";
 const start=server.indexOf(prefix),end=server.indexOf('\n});',start);
 assert.ok(start>=0&&end>start);
 let handler;
 const app={post(_path,...handlers){handler=handlers.at(-1);}};
 vm.runInNewContext(server.slice(start,end+4),{app,loginLimiter(){},registerLimiter(){},passwordResetLimiter(){},passwordValidationIssue,...context});
 return handler;
}
function response(){
 const record={status:200};
 const res={locals:{locale:'en'},set(){return this;},status(n){record.status=n;return this;},render(view,data){Object.assign(record,{view,data});return this;},redirect(n,url){Object.assign(record,{status:n,url});return this;}};
 return {res,record};
}
const cleanText=(v,n)=>String(v??'').trim().slice(0,n);
const authDestination=(_role,next)=>next||'/account';
const safeNavigationTarget=next=>next||'/account';
test('MFA expiry caps both idle and absolute expiry, and cannot revive an expired session',async()=>{
 const writes=[];
 const now=Date.now(),expiry=now+300000;
 const fn=loadFunction(database,'setSessionExpiresAt','export async function getSession(',{run:async(sql,args)=>{writes.push({sql,args});return {changes:1};}});
 assert.equal(await fn('challenge-session',expiry),true);
 assert.match(writes[0].sql,/expires_at=MIN\(absolute_expires_at,\?\),absolute_expires_at=MIN\(absolute_expires_at,\?\)/);
 assert.match(writes[0].sql,/user_id IS NULL AND expires_at>\?/);
 assert.equal(writes[0].args[0],expiry);assert.equal(writes[0].args[1],expiry);
 assert.equal(await fn('challenge-session',now-1),false);assert.equal(writes.length,1);
});
test('successful password reset revokes anonymous MFA sessions before deleting their challenge records',async()=>{
 const writes=[];const tx={commit:async()=>writes.push('commit'),rollback:async()=>writes.push('rollback')};
 const run=async(sql,args,connection)=>{assert.equal(connection,tx);writes.push(sql);return {changes:1};};
 const revoke=loadFunction(database,'revokeCredentialSessions','export async function updateUserEmail',{run});
 const fn=loadFunction(database,'resetPasswordWithCode','export async function createUser',{db:{transaction:async()=>tx},getRow:async()=>({token_hash:'a'.repeat(64),user_id:7,expires_at_ms:Date.now()+60000,attempts:0}),run,revokeCredentialSessions:revoke,crypto,Buffer});
 assert.equal((await fn('a@example.test','a'.repeat(64),'new-hash')).ok,true);
 const sessionDelete=writes.findIndex(s=>s.startsWith('DELETE FROM sessions WHERE id IN'));
 const challengeDelete=writes.findIndex(s=>s.startsWith('DELETE FROM mfa_login_challenges'));
 assert.ok(sessionDelete>=0&&sessionDelete<challengeDelete);
 assert.ok(writes.some(s=>s.startsWith('DELETE FROM sessions WHERE user_id=')));
 assert.equal(writes.at(-1),'commit');
});
test('login rejects repeated credentials and oversized email before querying account storage',async()=>{
 let reads=0;
 const handler=route('/login',{managerMustCompleteMfa:()=>false,authDestination,crypto,cleanText,isAccountLoginBlocked:async()=>{reads++;return false;},authenticate:async()=>{throw Error('must not authenticate malformed fields');}});
 for(const body of [{email:['a@example.test'],password:'secret'},{email:'a@example.test',password:['secret']},{email:'a'.repeat(121),password:'secret'},{email:'a@example.test',password:'x'.repeat(201)}]){
  const {res,record}=response();await handler({body},res);assert.equal(record.status,400);
 }
 assert.equal(reads,0);
});
test('registration refuses malformed credential fields before hashing or creating an account',async()=>{
 let hashes=0;
 const handler=route('/register',{cleanText,authDestination,registrationNotice:()=>'',emailEnabled:()=>false,isStrongEnoughPassword:p=>p.length>=15,hashPassword:async()=>{hashes++;throw Error('unexpected hash');},render:(res,view,data)=>res.render(view,data)});
 const valid={email:'a@example.test',fullName:'Test Customer',password:'long-safe-password',confirmPassword:'long-safe-password',termsAccepted:'on'};
 for(const patch of [{email:['a@example.test']},{fullName:['Test Customer']},{password:['long-safe-password']},{confirmPassword:['long-safe-password']},{email:'a'.repeat(121)}]){
  const {res,record}=response();await handler({body:{...valid,...patch}},res);assert.ok(record.data.error);
 }
 assert.equal(hashes,0);
});
test('password reset refuses unknown actions and duplicate reset code fields without sending or updating',async()=>{
 let calls=0;
 const handler=route('/forgot-password',{safeNavigationTarget,cleanText,emailEnabled:()=>{calls++;return true;},resetPasswordWithCode:async()=>{calls++;return {ok:true};},isStrongEnoughPassword:()=>true});
 for(const patch of [{action:'unexpected'},{action:['send']},{action:'reset',code:['123456']}]) {
  const {res,record}=response();await handler({body:{email:'a@example.test',password:'long-safe-password',confirmPassword:'long-safe-password',...patch}},res);
  assert.equal(record.status,400);
 }
 assert.equal(calls,0);
});
test('password verifier rejects non-string and oversized values before cryptographic work',async()=>{
 for(const value of [null,undefined,['a'],{password:'a'},'x'.repeat(201)]) assert.equal(await verifyPassword(value,DUMMY_PASSWORD_HASH),false);
});
test('session cookie refresh is bounded by the stored absolute session deadline',()=>{
 const source=read('src/auth.js');
 assert.match(source,/Number\(session.absolute_expires_at\)-Date.now\(\)/);
 assert.match(source,/options.maxAge=Math.max\(0,Math.min\(options.maxAge,remaining\)\)/);
});

test('a temporary authentication outage is logged without adding a wrong-password strike',async()=>{
 const recorded=[],failures=[];
 const handler=route('/login',{authDestination,crypto,cleanText,isAccountLoginBlocked:async()=>false,
  authenticate:async()=>{throw Error('temporary database outage');},logOperationalFailure:()=>{},
  recordLoginFailure:e=>recorded.push(e.reason),recordAccountLoginFailure:async key=>failures.push(key)});
 const {res,record}=response();
 await handler({body:{email:'test@example.invalid',password:'correct-horse-123'}},res);
 assert.equal(record.status,503);
 assert.deepEqual(recorded,['authentication_unavailable']);
 assert.deepEqual(failures,[]);
});
