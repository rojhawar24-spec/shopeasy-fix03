import test,{after} from 'node:test';
import {verifyBankTransferCheckoutHttp} from './helpers/bank-transfer-checkout-http-contract.mjs';
if(process.env.NODE_ENV!=='test'||!process.env.SHOPEASY_TEST_ROOT||!process.env.DATABASE_URL?.startsWith('file:')||process.env.VERCEL==='1'||process.env.SHOP_DB_BACKEND)throw new Error('Run using the isolated test launcher only.');
const store=await import('../src/db.js');
const {run}=await import('../src/database.js');
after(()=>store.default.close());
test('SQLite HTTP bank checkout: disabled method, guest ownership, immutable instructions, exact manual verification and stock lifecycle',()=>verifyBankTransferCheckoutHttp(store,run));
