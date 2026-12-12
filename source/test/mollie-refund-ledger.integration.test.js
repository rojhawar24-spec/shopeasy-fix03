import test from 'node:test';
import {store,run,cleanup} from './fix03-commerce-fixture.mjs';
import {verifyMollieRefundLedgerContract} from './helpers/mollie-refund-ledger-contract.mjs';
test.after(cleanup);
test('SQLite: durable refund claims, concurrent submissions, reconciliation, caps, manual ledger and privacy protection',()=>verifyMollieRefundLedgerContract(store,run));
