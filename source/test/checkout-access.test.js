import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCheckoutAccess} from '../src/services/checkout-access.js';
const manager={role:'manager',mfa_enabled:1};
test('preview always remains quote-only, including Manager sessions',()=>{
  for(const user of [null,{role:'customer'},manager])for(const demoIdentity of [false,true])assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'preview',demoIdentity,user}),{managerTest:false,quoteOnly:true});
});
test('demo identity can only save labeled test orders for an MFA-enrolled Manager',()=>{
  for(const user of [null,{role:'customer'},{role:'admin',mfa_enabled:1},{role:'manager',mfa_enabled:0}])assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'production',demoIdentity:true,user}),{managerTest:false,quoteOnly:true});
  assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'production',demoIdentity:true,user:manager}),{managerTest:true,quoteOnly:false});
});
test('configured production and other supported deployment paths keep their existing checkout access',()=>{
  assert.deepEqual(resolveCheckoutAccess({postgresDeployment:true,environment:'production',demoIdentity:false}),{managerTest:false,quoteOnly:false});
  assert.deepEqual(resolveCheckoutAccess(),{managerTest:false,quoteOnly:false});
});
