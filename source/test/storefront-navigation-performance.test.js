import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('common navigation does not compute category counters and public readiness can stop at first stock',()=>{
  const server=read('src/server.js'),db=read('src/db.js');
  const nav=server.slice(server.indexOf('async function getCategoryNav('),server.indexOf('function invalidateCategoryNav('));
  assert.match(nav,/listNavigationCategories\(\)/);
  assert.doesNotMatch(nav,/listCategories\(/);
  const query=db.slice(db.indexOf('export async function listNavigationCategories('),db.indexOf('export async function listCategories('));
  assert.doesNotMatch(query,/COUNT\(|JOIN products|product_count|child_count/);
  assert.match(db,/SELECT 1 AS c \$\{predicate\} LIMIT 1/);
  assert.match(db,/SELECT COUNT\(\*\) AS c \$\{predicate\}/);
  assert.match(server,/storeLaunchConfig\(\{exactSellableCount:req\.method==='GET'&&req\.path==='\/admin'\}\)/);
  assert.match(server,/async function storeLaunchConfig\(\{exactSellableCount=true\}=\{\}\)/);
});
test('main product image retains high priority while hidden and offscreen images are lazy',()=>{
  const html=read('views/product.ejs');
  assert.match(html,/fetchpriority="high"[^>]*data-product-main-image/);
  // Strip EJS expressions before inspecting actual tag boundaries; %> in the
  // alt expression must not be mistaken for the end of the image element.
  const markup=html.replace(/<%[\s\S]*?%>/g,'');
  const enlarged=markup.match(/<img\b[^>]*\bdata-product-photo-large\b[^>]*>/)?.[0];
  assert.ok(enlarged,'enlarged photo element');
  assert.match(enlarged,/\bloading="lazy"/);
  assert.match(enlarged,/\bfetchpriority="low"/);
  assert.match(html,/width="80" height="80" loading="lazy"/);
});
