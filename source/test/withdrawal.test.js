import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/db.js';
import {withdrawalCopy,withdrawalReceipt} from '../src/services/withdrawal.js';
import {verifyWithdrawal} from './helpers/withdrawal-contract.mjs';
import {SUPPORTED_UI_LOCALES} from '../src/store-config.js';
after(async()=>store.default.close());

test('duplicate submissions create one full-order withdrawal and cannot refund or restock',()=>verifyWithdrawal(store));
test('withdrawal review and receipt have native labels in every enabled locale',()=>{
  const statements=new Set();
  for(const locale of SUPPORTED_UI_LOCALES){
    const t=withdrawalCopy(locale);
    assert.ok(Object.values(t).every(s=>s.trim().length>0));
    const text=withdrawalReceipt({order_id:91,locale,statement_text:t.statement,received_at:'2026-02-01T10:00:00.000Z'});
    assert.ok(text.includes('#91')&&text.includes(t.statement)&&text.includes(t.received));
    statements.add(t.statement);
  }
  assert.equal(statements.size,SUPPORTED_UI_LOCALES.length);
});
