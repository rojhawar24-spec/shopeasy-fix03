import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSafeLocalPath, isSafeUrl, escapeHtml } from '../src/security.js';
import { authDestination } from '../src/auth-navigation.js';

test('URL validation rejects malformed types and normalized external redirects',()=>{
  for(const target of [null,undefined,[],['/shop'],{path:'/shop'},'//outside.example','/\\outside.example','/a/..//outside.example','/a/%2e%2e//outside.example','/a\u0000b','/a\tb']){
    assert.equal(isSafeLocalPath(target),false,String(target));
  }
  for(const target of ['/shop','/product/item?variant=2','/account#orders']){
    assert.equal(isSafeLocalPath(target),true);
    assert.equal(isSafeUrl(target),true);
  }
  for(const target of [['/shop'],'/a/..//outside.example','https://outside.example/\r\n','javascript:alert(1)','https://user:pass@outside.example']){
    assert.equal(isSafeUrl(target),false,String(target));
  }
  assert.equal(isSafeUrl('https://images.example/item.webp'),true);
});
test('authenticated destinations respect role boundaries',()=>{
  assert.equal(authDestination('customer','/admin/orders'),'/account');
  assert.equal(authDestination('customer','/shop/../admin/orders'),'/account');
  assert.equal(authDestination('admin','/admin/orders'),'/admin');
  assert.equal(authDestination('manager','/checkout'),'/admin');
  assert.equal(authDestination('manager','/admin/products'),'/admin/products');
});
test('HTML escaping neutralizes unsafe markup and attribute delimiters',()=>{
  assert.equal(escapeHtml('<img src=x onerror="test">&\''),'&lt;img src=x onerror=&quot;test&quot;&gt;&amp;&#39;');
});
test('session read fails closed when the session is revoked before refresh',async()=>{
  const db=readFileSync(new URL('../src/db.js',import.meta.url),'utf8');
  const start=db.indexOf('export async function getSession(id) {');
  const end=db.indexOf('export async function setSessionCsrf',start);
  assert.ok(start>=0&&end>start);
  const now=Date.now();
  const row={created_at:now-1000,last_activity_at:now-1000,absolute_expires_at:now+60000,expires_at:now+60000,checkout_idempotency_key:'a'.repeat(43),checkout_guest_token:'b'.repeat(43),user_id:1,cart_json:'[]'};
  const getSession=new Function('getRow','run',db.slice(start,end).replace('export ','')+'\nreturn getSession;')(async()=>({...row}),async()=>({changes:0}));
  assert.equal(await getSession('test-session'),null);
});
