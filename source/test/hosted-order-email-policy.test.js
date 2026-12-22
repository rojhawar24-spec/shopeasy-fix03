import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {orderNotificationEnabled} from '../src/order-email-delivery-rules.js';

test('hosted production confirms real orders by default, never sends from previews, and respects explicit opt-out',()=>{
  const prod={hosted:true,environment:'production'};
  assert.equal(orderNotificationEnabled('confirmation',prod),true);
  assert.equal(orderNotificationEnabled('confirmation',{...prod,confirmationFlag:'0'}),false);
  assert.equal(orderNotificationEnabled('confirmation',{...prod,confirmationFlag:'invalid'}),false);
  assert.equal(orderNotificationEnabled('confirmation',{...prod,environment:'preview',confirmationFlag:'1'}),false);
  assert.equal(orderNotificationEnabled('status',prod),false);
  assert.equal(orderNotificationEnabled('status',{...prod,statusFlag:'1'}),true);
  assert.equal(orderNotificationEnabled('confirmation',{}),false);
  assert.equal(orderNotificationEnabled('confirmation',{confirmationFlag:'1'}),true);
  assert.equal(orderNotificationEnabled('unknown',{...prod,confirmationFlag:'1',statusFlag:'1'}),false);
});

test('committed hosted COD uses the existing idempotent email ledger and skips test orders or missing transport',()=>{
  const server=readFileSync(new URL('../src/server.js',import.meta.url),'utf8');
  assert.match(server,/if\(!allowed\|\|!emailEnabled\(\)\)return \{sent:false,skipped:true\}/);
  assert.match(server,/if\(!order\|\|isTestOrder\(order\)\)return \{sent:false,skipped:true\}/);
  assert.match(server,/claimOrderEmailDelivery\(order.id,eventKey,eventType,order.email/);
  assert.match(server,/sendPreparedOrderNotificationEmail\(\{payload:claim.payload,providerFingerprint:claim.providerFingerprint,idempotencyKey:claim.idempotencyKey\}\)/);
  assert.match(server,/await maybeSendOrderNotification\(created.orderId,'confirmation'\)/);
  assert.doesNotMatch(server,/if\(!isPostgresPreview\) await maybeSendOrderNotification\(created.orderId,'confirmation'\)/);
});
