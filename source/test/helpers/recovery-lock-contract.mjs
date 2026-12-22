import assert from 'node:assert/strict';
import crypto from 'node:crypto';

export async function verifyRecoveryLock(core) {
  const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
  const email='reset-lock@example.invalid';
  const key=digest(email),other=digest('other-reset-lock@example.invalid');
  const user=await core.createUser(email,'before-reset','customer','Reset fixture');
  const session=await core.createSession(user);
  for(let n=0;n<10;n++){
    await core.recordAccountLoginFailure(key);
    await core.recordAccountLoginFailure(other);
  }
  assert.equal(await core.isAccountLoginBlocked(key),true);
  const proof=digest('one-time-code');
  assert.equal(await core.createPasswordResetToken(user,proof,Date.now()+60000),true);
  assert.equal((await core.resetPasswordWithCode(email,digest('wrong'),'other')).ok,false);
  assert.equal(await core.isAccountLoginBlocked(key),true);
  assert.ok(await core.getSession(session));
  assert.equal((await core.resetPasswordWithCode(email.toUpperCase(),proof,'after-reset')).ok,true);
  assert.equal(await core.isAccountLoginBlocked(key),false,'a verified password reset must release the old account lock');
  assert.equal(await core.isAccountLoginBlocked(other),true,'never clear a different account');
  assert.equal(await core.getSession(session),null);
  assert.equal((await core.resetPasswordWithCode(email,proof,'replay')).ok,false);
  assert.equal((await core.getUserAuthByEmail(email)).password_hash,'after-reset');
}
