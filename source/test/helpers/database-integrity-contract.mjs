import assert from 'node:assert/strict';
import {inspectDatabaseIntegrity,DATABASE_INTEGRITY_CHECK_NAMES} from '../../src/services/database-integrity.js';

async function readAudit(db){
  const tx=await db.transaction('read');
  try{const result=await inspectDatabaseIntegrity(tx);await tx.commit();return result;}
  finally{await tx.close();}
}
export async function verifyDatabaseIntegrityContract(db){
  const clean=await readAudit(db);
  assert.equal(clean.status,'PASS');
  assert.equal(clean.checks.length,12);
  assert.deepEqual(clean.checks.map(row=>row.name),DATABASE_INTEGRITY_CHECK_NAMES);
  assert.ok(clean.checks.every(row=>row.violations===0));
  const tx=await db.transaction('write');
  async function insert(sql,args){
    const row=await tx.execute({sql,args});
    const id=Number(row.lastInsertRowid);
    assert.ok(Number.isSafeInteger(id)&&id>0);
    return id;
  }
  try{
    const product=await insert('INSERT INTO products(name,slug,sku,price_cents,stock,reserved_stock) VALUES(?,?,?,?,?,?)',['Synthetic audit product','backend-audit-12-fixture','BACKEND-AUDIT-12',1000,10,2]);
    const variant=await insert('INSERT INTO product_variants(product_id,option_value,sku,stock,reserved_stock) VALUES(?,?,?,?,?)',[product,'Audit variant','BACKEND-AUDIT-12-V',4,1]);
    const card=await insert('INSERT INTO gift_cards(code_hash,currency,original_amount_cents,balance_cents) VALUES(?,?,?,?)',['12'.repeat(32),'EUR',5000,4000]);
    const orderSql='INSERT INTO orders(email,shipping_name,shipping_address,shipping_city,shipping_postal_code,shipping_country,subtotal_cents,total_cents,currency,client_token,gift_card_id,payment_provider) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)';
    const orderArgs=['synthetic@example.test','Synthetic QA','Fixture street','Fixture city','1000','BE',1000,1000,'EUR'];
    const order=await insert(orderSql,[...orderArgs,'backend-audit-12-order-token',card,'gift_card']);
    const second=await insert(orderSql,[...orderArgs,'backend-audit-12-second-token',null,'cash_on_delivery']);
    const item=await insert('INSERT INTO order_items(order_id,product_id,product_name,sku,variant_id,quantity,unit_price_cents,total_cents) VALUES(?,?,?,?,?,?,?,?)',[order,product,'Synthetic QA product','BACKEND-AUDIT-12-V',variant,1,1000,1000]);
    const ret=await insert("INSERT INTO order_returns(order_id,order_item_id,request_type,quantity,reason) VALUES(?,?,'return',1,?)",[order,item,'Synthetic audit return']);
    await tx.execute({sql:"INSERT INTO return_requests(id,order_id,order_item_id,request_type,quantity,reason) VALUES(?,?,?,'return',1,?)",args:[ret,order,item,'Synthetic legacy return']});
    await tx.execute({sql:"INSERT INTO gift_card_ledger(gift_card_id,event,amount_cents) VALUES(?,'issue',?)",args:[card,5000]});
    await tx.execute({sql:"INSERT INTO gift_card_ledger(gift_card_id,order_id,event,amount_cents) VALUES(?,?,'redeem',?)",args:[card,order,1000]});
    assert.equal((await inspectDatabaseIntegrity(tx)).status,'PASS');
    // Simulate inconsistent legacy/import data without touching real customer data.
    await tx.execute({sql:'UPDATE products SET reserved_stock=11 WHERE id=?',args:[product]});
    await tx.execute({sql:'UPDATE product_variants SET reserved_stock=5 WHERE id=?',args:[variant]});
    await tx.execute({sql:'UPDATE order_returns SET order_id=? WHERE id=?',args:[second,ret]});
    await tx.execute({sql:'UPDATE return_requests SET quantity=2 WHERE id=?',args:[ret]});
    await tx.execute({sql:'UPDATE gift_cards SET balance_cents=3999 WHERE id=?',args:[card]});
    await tx.execute({sql:'UPDATE orders SET gift_card_id=NULL WHERE id=?',args:[order]});
    const corrupted=await inspectDatabaseIntegrity(tx);
    assert.equal(corrupted.status,'NEEDS_REVIEW');
    const expected=['product_stock','variant_stock','return_order_item','legacy_return_order_item','gift_ledger_reference','gift_ledger_balance'];
    assert.deepEqual(corrupted.checks.filter(row=>row.violations>0).map(row=>row.name),expected);
    assert.ok(corrupted.checks.filter(row=>row.violations>0).every(row=>row.violations===1));
    assert.doesNotMatch(JSON.stringify(corrupted),/synthetic@example|BACKEND-AUDIT|Fixture street/);
  }finally{try{await tx.rollback();}finally{await tx.close();}}
  assert.deepEqual(await readAudit(db),clean,'rollback restores original clean snapshot');
}
