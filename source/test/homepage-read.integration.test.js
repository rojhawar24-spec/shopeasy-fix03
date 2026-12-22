import test from 'node:test';
import {store,run,cleanup} from './fix03-commerce-fixture.mjs';
import {verifyHomepageReadContract,verifyStorefrontCategoryReadContract} from './helpers/homepage-read-contract.mjs';
test.after(cleanup);
test('SQLite: lean homepage reads preserve visible categories and collection order',()=>verifyHomepageReadContract(store,run));

test('SQLite: lean storefront categories keep direct counts and live visibility data',()=>verifyStorefrontCategoryReadContract(store,run));
