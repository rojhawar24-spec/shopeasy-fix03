import assert from 'node:assert/strict';
import test from 'node:test';
import { isPrivateStorefrontPath, privatePageRobotsHeader } from '../src/robots-policy.js';

test('only private routes receive a non-index response header', () => {
  const privatePaths=['/login','/mfa/setup','/checkout/success','/admin/orders','/account','/order-lookup','/api/ai/search-assistant','/payments/mollie/webhook','/verify-email'];
  for(const path of privatePaths){
    assert.equal(isPrivateStorefrontPath(path),true);
    let value='';let nextCalled=false;
    privatePageRobotsHeader({path},{set:(name,v)=>{assert.equal(name,'X-Robots-Tag');value=v;}},()=>{nextCalled=true;});
    assert.equal(value,'noindex, nofollow, noarchive');assert.equal(nextCalled,true);
  }
  for(const path of ['/','/shop','/product/example','/privacy','/robots.txt','/sitemap.xml','/logins','/products']){
    assert.equal(isPrivateStorefrontPath(path),false);
    let touched=false;
    privatePageRobotsHeader({path},{set:()=>{touched=true;}},()=>{});
    assert.equal(touched,false);
  }
});
