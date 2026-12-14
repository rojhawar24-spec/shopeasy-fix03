// Read-only, aggregate-only checks shared by SQLite and PostgreSQL.
// Call with an explicit authorized transaction. Never opens a database, reads
// credentials or returns customer details. One statement = one consistent snapshot.
const checks=Object.freeze([
  ['product_stock','SELECT COUNT(*) AS violations FROM products WHERE stock<0 OR reserved_stock<0 OR reserved_stock>stock'],
  ['variant_stock','SELECT COUNT(*) AS violations FROM product_variants WHERE stock<0 OR reserved_stock<0 OR reserved_stock>stock'],
  ['variant_parent','SELECT COUNT(*) AS violations FROM product_variants v LEFT JOIN products p ON p.id=v.product_id WHERE p.id IS NULL'],
  ['image_parent','SELECT COUNT(*) AS violations FROM product_images i LEFT JOIN products p ON p.id=i.product_id WHERE p.id IS NULL'],
  ['order_item_order','SELECT COUNT(*) AS violations FROM order_items i LEFT JOIN orders o ON o.id=i.order_id WHERE o.id IS NULL'],
  ['return_order_item','SELECT COUNT(*) AS violations FROM order_returns r LEFT JOIN order_items i ON i.id=r.order_item_id LEFT JOIN orders o ON o.id=r.order_id WHERE o.id IS NULL OR i.id IS NULL OR i.order_id<>r.order_id OR r.quantity>i.quantity'],
  ['legacy_return_order_item','SELECT COUNT(*) AS violations FROM return_requests r LEFT JOIN order_items i ON i.id=r.order_item_id LEFT JOIN orders o ON o.id=r.order_id WHERE o.id IS NULL OR i.id IS NULL OR i.order_id<>r.order_id OR r.quantity>i.quantity'],
  ['gift_balance','SELECT COUNT(*) AS violations FROM gift_cards WHERE original_amount_cents<=0 OR balance_cents<0 OR balance_cents>original_amount_cents'],
  ['gift_ledger_reference',"SELECT COUNT(*) AS violations FROM gift_card_ledger l LEFT JOIN gift_cards g ON g.id=l.gift_card_id LEFT JOIN orders o ON o.id=l.order_id WHERE g.id IS NULL OR l.amount_cents<=0 OR (l.event='issue' AND l.order_id IS NOT NULL) OR (l.event IN ('redeem','refund') AND (o.id IS NULL OR o.gift_card_id IS NULL OR o.gift_card_id<>l.gift_card_id))"],
  ['gift_ledger_balance',"SELECT COUNT(*) AS violations FROM gift_cards g LEFT JOIN (SELECT gift_card_id,SUM(CASE WHEN event='redeem' THEN amount_cents WHEN event='refund' THEN -amount_cents ELSE 0 END) AS net_redeemed FROM gift_card_ledger GROUP BY gift_card_id) l ON l.gift_card_id=g.id WHERE g.balance_cents<>g.original_amount_cents-COALESCE(l.net_redeemed,0)"],
  ['duplicate_client_token',"SELECT COUNT(*) AS violations FROM (SELECT client_token FROM orders WHERE client_token IS NOT NULL AND client_token<>'' GROUP BY client_token HAVING COUNT(*)>1) duplicate_tokens"],
  ['duplicate_payment_reference','SELECT COUNT(*) AS violations FROM (SELECT payment_reference FROM orders WHERE payment_reference IS NOT NULL GROUP BY payment_reference HAVING COUNT(*)>1) duplicate_references']
]);
const auditSql=checks.map(([name,query])=>"SELECT '"+name+"' AS check_name, result.violations FROM ("+query+") result").join(' UNION ALL ');
export const DATABASE_INTEGRITY_CHECK_NAMES=Object.freeze(checks.map(([name])=>name));

export async function inspectDatabaseIntegrity(transaction){
  if(!transaction||typeof transaction.execute!=='function')throw new TypeError('An explicit database transaction is required');
  const response=await transaction.execute(auditSql);
  const rows=response?.rows;
  if(!Array.isArray(rows)||rows.length!==checks.length)throw new Error('DATABASE_INTEGRITY_INCOMPLETE');
  const results=new Map();
  for(const row of rows){
    if(!DATABASE_INTEGRITY_CHECK_NAMES.includes(row.check_name)||results.has(row.check_name)||row.violations===null||row.violations===undefined)throw new Error('DATABASE_INTEGRITY_INCOMPLETE');
    const count=Number(row.violations);
    if(!Number.isSafeInteger(count)||count<0)throw new Error('DATABASE_INTEGRITY_INVALID_COUNT');
    results.set(row.check_name,count);
  }
  const findings=DATABASE_INTEGRITY_CHECK_NAMES.map(name=>({name,violations:results.get(name)}));
  return {status:findings.every(row=>row.violations===0)?'PASS':'NEEDS_REVIEW',checks:findings};
}
