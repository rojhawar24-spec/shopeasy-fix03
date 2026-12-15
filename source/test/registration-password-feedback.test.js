import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { passwordValidationIssue, registrationPasswordRules, isStrongEnoughPassword } from '../src/security.js';
import { registrationPasswordFeedback } from '../src/auth-policy-copy.js';

const script=fs.readFileSync(new URL('../public/js/home-login.js',import.meta.url),'utf8');
const view=fs.readFileSync(new URL('../views/login.ejs',import.meta.url),'utf8');
function element(value=''){
  return {value, type:'password', textContent:'', attributes:{}, listeners:{}, classes:new Set(),
    setAttribute(k,v){this.attributes[k]=v}, getAttribute(k){return this.attributes[k]},
    addEventListener(k,fn){this.listeners[k]=fn}, focus(){this.focused=true},
    classList:{toggle(){}}};
}
function fixture(locale='en',registration=true){
  const password=element(), confirmation=element(), status=element(), confirmationStatus=element();
  const form=element(), win=element();
  const ids={'register-password-feedback':status,'register-confirm-feedback':confirmationStatus,'login-password':password};
  form.elements={namedItem:key=>key==='password'?password:confirmation};
  form.dataset={passwordRules:JSON.stringify(registrationPasswordRules),passwordFeedback:JSON.stringify(registrationPasswordFeedback(locale))};
  const document={querySelectorAll:()=>[],querySelector:key=>key==='[data-register-feedback]'&&registration?form:null,getElementById:key=>ids[key]};
  vm.runInNewContext(script,{document,window:win});
  return {password,confirmation,status,confirmationStatus,form};
}
test('real registration browser script agrees with server policy on rejected and accepted passwords',()=>{
  const examples=['','short','12345678','PASSWORD123','abababab','🍏🍏🍏🍏🍏🍏🍏🍏','  abcdefg  ','a'.repeat(201),'abcdefgh','A unique phrase 42','Åbcdefg9','abc  defg','  Unique words 42  '];
  for(const value of examples){
    const f=fixture();f.password.value=value;f.password.listeners.input();
    const reason=passwordValidationIssue(value,8);
    assert.equal(isStrongEnoughPassword(value,8),!reason);
    assert.equal(f.password.attributes['aria-invalid'],String(Boolean(value)&&Boolean(reason)),value.length+' characters');
    assert.equal(f.status.textContent,value?registrationPasswordFeedback('en')[reason||'valid']:'');
  }
  assert.equal(isStrongEnoughPassword('abcdefgh',15),false);
});
test('registration blocks a common password and mismatched confirmation before network submission, then allows valid input',()=>{
  const f=fixture('nl');
  const submit=()=>{const event={preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true}};f.form.listeners.submit(event);return event};
  f.password.value='password123';f.confirmation.value=f.password.value;
  assert.equal(submit().prevented,true);assert.equal(f.password.focused,true);
  f.password.value='Unieke testzin 42';f.confirmation.value='other';
  assert.equal(submit().prevented,true);assert.equal(f.confirmation.focused,true);
  assert.equal(f.confirmationStatus.textContent,registrationPasswordFeedback('nl').mismatch);
  f.confirmation.value=f.password.value;const passed=submit();
  assert.equal(passed.prevented,undefined);assert.equal(f.status.textContent,registrationPasswordFeedback('nl').valid);
});
test('login is not subject to new-account password rules; all six locales have full feedback',()=>{
  const f=fixture('en',false);
  assert.equal(f.form.listeners.submit,undefined);
  for(const locale of ['en','nl','fr','ar','ckb','kmr']){
    const words=registrationPasswordFeedback(locale);
    for(const key of ['short','long','common','repeated','valid','mismatch','match','hint']){
      assert.equal(typeof words[key],'string');assert.ok(words[key].length>5);
      if(locale!=='en')assert.notEqual(words[key],registrationPasswordFeedback('en')[key]);
    }
  }
  assert.match(view,/action="\/register" data-refresh-csrf data-register-feedback/);
  assert.match(view,/aria-describedby="register-password-hint register-password-feedback"/);
  assert.match(view,/aria-controls="register-confirm-password"/);
  assert.match(view,/action="\/login" data-refresh-csrf/);
});
