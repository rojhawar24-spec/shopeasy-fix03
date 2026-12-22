import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import ejs from 'ejs';
import {verifyRuntimeStyles} from '../scripts/design-css-contract.mjs';

const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const checkout=read('views/checkout.ejs');
const account=read('views/account.ejs');
const footer=read('views/partials/footer.ejs');
const server=read('src/server.js');
const modeStart=checkout.indexOf('<%\nconst checkoutModeCopy =');
const modeEnd=checkout.indexOf('%>',modeStart)+2;
assert.ok(modeStart>=0&&modeEnd>modeStart);
const block=checkout.slice(modeStart,modeEnd);
const renderMode=(locale,managerTestCheckout)=>JSON.parse(ejs.render(block+'<%- JSON.stringify({copy:checkoutModeCopy,label:checkoutFinalLabel}) %>',{locale,managerTestCheckout,customerText:x=>x}));

for(const locale of ['en','nl','fr','ckb','kmr','ar']){
  test('legacy manager flag cannot change the payment obligation: '+locale,()=>{
    const real=renderMode(locale,false),sandbox=renderMode(locale,true);
    assert.equal(real.copy.length,3);
    assert.ok(real.copy.every(x=>typeof x==='string'&&x.trim()));
    assert.equal(sandbox.label,real.label);
    assert.ok(real.label.trim());
    assert.doesNotMatch(checkout,/checkoutManagerTest|Save test order|Testwinkel/);
  });
}
test('quote-only screens do not show the real payment obligation note',()=>{
  assert.match(checkout,/if\(!demoCheckoutOnly&&\(!pricingRulesActive\|\|quoteReady\)\)/);
  assert.match(checkout,/data-final-label="<%= checkoutFinalLabel %>"/);
  assert.match(checkout,/demoCheckoutOnly\?checkoutModeCopy\[1\]:pricingRulesActive/);
  assert.match(checkout,/checkoutModeCopy\[0\]/);
});
test('checkout preserves provider and server payment gates; no raw card fields',()=>{
  assert.match(checkout,/<% if\(checkoutCardEnabled\)\{ %>/);
  assert.match(checkout,/Mollie’s secure hosted checkout/);
  assert.doesNotMatch(checkout,/data-card-unavailable|unavailableCardCopy|Bancontact · Visa · Mastercard/);
  assert.match(server,/if\(isPostgresPreview&&\['bank_transfer','gift_card'\]\.includes\(requestedPaymentMethod\)\)/);
  assert.match(server,/requestedPaymentMethod==='card'&&!checkoutCardEnabled/);
  assert.match(server,/const checkoutCardEnabled=cardCheckoutAvailable\(payments\.status,access\)/);
  assert.doesNotMatch(checkout,/name="(?:cardNumber|card_number|cvv|cvc|expiry)"/i);
  for(const name of ['_csrf','idempotencyKey','guestAccessToken','pricingQuoteId','termsAccepted'])
    assert.ok(checkout.includes('name="'+name+'"'),name);
});
test('account remains protected and footer cannot reference retired license metadata',()=>{
  assert.doesNotMatch(footer,/licenseInfo|Licensed to:/);
  assert.doesNotMatch(account,/licentiegegevens|license information/);
  assert.equal(existsSync(new URL('views/admin/license.ejs',root)),false);
  assert.match(server,/app\.get\('\/account',requireAuth/);
  assert.match(server,/app\.get\('\/account\/order\/:id',requireAuth/);
  assert.match(account,/method="post" action="\/logout"/);
  assert.match(account,/orderStatusLabels=\{kmr:/);
});
test('new customer and storefront CSS participate in the verified cascade',()=>{
  const header=read('views/partials/header.ejs');
  const css=read('public/css/customer-11d.css');
  const links=verifyRuntimeStyles(decodeURIComponent(root.pathname),header);
  assert.ok(links.some(x=>x.startsWith('/css/storefront-11c.css?v=')));
  assert.ok(links.some(x=>x.startsWith('/css/customer-11d.css?v=')));
  assert.match(css,/--customer-target:44px/);
  assert.match(css,/:focus-visible/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});
test('cart keeps stock and CSRF contracts; input direction and links are safe',()=>{
  const cart=read('views/cart.ejs');
  for(const action of ['update','remove','coupon'])assert.ok(cart.includes('action="/cart/'+action+'"'));
  assert.match(cart,/if\(items\.length&&!hasStockIssues\)/);
  assert.match(cart,/name="_csrf"/);
  assert.match(cart,/name="code" dir="ltr"/);
  assert.equal((cart.match(/encodeURIComponent\(i\.product\.slug\)/g)||[]).length,2);
});
