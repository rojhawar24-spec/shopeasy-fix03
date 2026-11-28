import test from 'node:test';
import {db,run} from '../src/database.js';
import * as store from '../src/db.js';
import {verifyCartProductReadContract} from './helpers/cart-product-read-contract.mjs';
import {measureCartReads} from './helpers/cart-read-benchmark.mjs';
test('SQLite: bounded batched cart reads preserve stock, variants and archived lines',()=>verifyCartProductReadContract(store,run));
test('SQLite: measured old and batched 20-line cart reads produce identical sale inputs',()=>measureCartReads(store,run,db,'sqlite'));
test.after(async()=>{await db.close();});
