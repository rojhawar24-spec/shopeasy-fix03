import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('gift-card management requires confirmations and keeps code and ledger separate',()=>{
 const view=read('views/admin/gift-cards.ejs'),server=read('src/server.js');
 assert.match(view,/name="confirmPayment" value="yes" required/);
 assert.match(view,/name="confirmRefund" value="yes" required/);
 assert.match(view,/View ledger/);assert.match(view,/already credited/);
 assert.match(server,/req.body.confirmPayment!=='yes'/);assert.match(server,/req.body.confirmRefund!=='yes'/);
 assert.match(server,/getGiftCardLedger\(Number\(selectedCard.id\)\)/);
 assert.match(server,/renderGiftManager[\s\S]*?private, no-store, max-age=0/);
});
test('newsletter distinguishes eligible recipients, provider acceptance and uncertain records',()=>{
 const view=read('views/admin/newsletter.ejs'),server=read('src/server.js'),engagement=read('src/customer-engagement.js');
 assert.match(view,/name="confirmSend" value="yes" required/);assert.match(server,/req.body.confirmSend!=='yes'/);
 assert.match(view,/Inbox delivery is not confirmed/);assert.match(view,/Sending \/ uncertain/);
 assert.match(view,/Save campaign \(do not send\)/);assert.match(engagement,/AS eligible/);
 assert.match(engagement,/s.status='active'/);
});
test('moderation has pending and read-only decision history, stale content guard and explicit actions',()=>{
 const view=read('views/admin/reviews.ejs'),engagement=read('src/customer-engagement.js');
 assert.match(view,/name="revision"/);assert.match(view,/review.status==='pending'/);
 assert.match(view,/\['approved','Approved'\]/);assert.match(view,/\['rejected','Rejected'\]/);
 assert.match(engagement,/expectedRevision!==reviewModerationRevision\(row\)/);
 assert.match(engagement,/AND rating=\? AND title=\? AND body=\?/);
});
