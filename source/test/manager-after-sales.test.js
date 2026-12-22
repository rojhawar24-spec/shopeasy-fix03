import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('refund, inspection and exchange forms require explicit confirmation and do not claim to send money',()=>{
 const view=read('views/admin/returns.ejs');
 for(const field of ['refundConfirmed','inspectionConfirmed','exchangeDispatched','exchangeDelivered'])assert.match(view,new RegExp('name="'+field+'" value="yes" required'));
 assert.equal((view.match(/if\(Number\(r.refund_max_cents\)>0\)/g)||[]).length,2);
 assert.match(view,/audit record only/);
 assert.match(view,/No remaining refundable amount/);
 assert.match(view,/manager-return-tabs/);
 const cash=read('views/admin/order-cash.ejs');
 assert.match(cash,/name="confirmCashReceived" value="yes" required/);
 assert.match(cash,/cannot verify physical cash independently/);
});
test('cash confirmation is required server-side and refund currency remains the original order currency',()=>{
 const server=read('src/server.js');
 assert.match(server,/payment_provider==='cash_on_delivery'&&req.body.confirmCashReceived!=='yes'/);
 assert.match(server,/req.body\[confirmations\[action\]\]!=='yes'/);
 assert.match(server,/moneyCents\(req.body.refundAmount,currency\)/);
 assert.match(server,/action==='reject'&&note.length<3/);
});
test('refund forms disappear when no eligible refund amount remains',()=>{
 const view=read('views/admin/returns.ejs');
 const start=view.indexOf("<% } else if(r.status==='approved' && r.request_type==='refund'){ %>");
 const end=view.indexOf("<% } else if(r.status==='item_received' && r.request_type==='return'){ %>",start);
 assert.ok(start>=0&&end>start);
 const fragment=view.slice(start+"<% } else if(r.status==='approved' && r.request_type==='refund'){ %>".length,end);
 const render=amount=>ejs.render(fragment,{r:{id:5,currency:'EUR',refund_max_cents:amount},csrf:'fixture',formatMoneyInput:v=>(v/100).toFixed(2),formatPrice:v=>'€'+(v/100).toFixed(2)});
 assert.doesNotMatch(render(0),/name="refundAmount"/);
 assert.match(render(0),/No remaining refundable amount/);
 assert.match(render(1250),/max="12.50"/);
 assert.match(render(1250),/name="refundConfirmed"/);
});