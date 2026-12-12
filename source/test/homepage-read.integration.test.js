import test from 'node:test';
import {store,run,cleanup} from './fix03-commerce-fixture.mjs';
import {verifyHomepageReadContract} from './helpers/homepage-read-contract.mjs';
test.after(cleanup);
test('SQLite: lean homepage reads preserve visible categories and collection order',()=>verifyHomepageReadContract(store,run));
