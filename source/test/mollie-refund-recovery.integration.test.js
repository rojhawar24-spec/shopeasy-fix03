import test from 'node:test';
import {store,run,cleanup} from './fix03-commerce-fixture.mjs';
import {verifyMollieRefundRecoveryContract} from './helpers/mollie-refund-recovery-contract.mjs';
test.after(cleanup);
test('SQLite: one-shot refund submission and GET-only recovery after accepted POST loses response',()=>verifyMollieRefundRecoveryContract(store,run));
