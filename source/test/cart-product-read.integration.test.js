import test from 'node:test';
import {db,run} from '../src/database.js';
import * as store from '../src/db.js';
import {verifyCartProductReadContract} from './helpers/cart-product-read-contract.mjs';
test('SQLite: bounded batched cart reads preserve stock, variants and archived lines',()=>verifyCartProductReadContract(store,run));
test.after(async()=>{await db.close();});
