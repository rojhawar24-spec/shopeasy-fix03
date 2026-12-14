import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ejs from 'ejs';
import {managerWorkspaceText} from '../src/manager-workspace-copy.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const routes=['/admin','/admin/products','/admin/categories','/admin/orders','/admin/returns','/admin/customers','/admin/coupons','/admin/bundles','/admin/gift-cards','/admin/newsletter','/admin/reviews','/admin/stories','/admin/appearance','/admin/branding','/admin/settings','/admin/e-invoicing','/admin/staff','/admin/audit','/admin/gdpr'];
test('all nineteen manager destinations render for every locale and identify the current section',()=>{
  const view=read('views/partials/admin-nav.ejs');
  for(const locale of ['en','nl','fr','ar','ckb','kmr']){
    const html=ejs.render(view,{user:{role:'manager'},path:'/admin/products/new',locale,managerWorkspaceText});
    for(const route of routes)assert.ok(html.includes('href="'+route+'"'),locale+' '+route);
    assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
    assert.match(html,/href="\/admin\/products" class="active" aria-current="page"/);
    assert.ok(html.includes(managerWorkspaceText(locale,'Search sections')));
    assert.ok(html.includes(managerWorkspaceText(locale,'Products')));
    assert.match(html,/id="manager-nav-links"/);
    assert.doesNotMatch(html,/href="\/admin\/license"/);
    assert.equal((html.match(/<a href="\/admin(?:\/[^\"]+)?"/g)||[]).length,19);
    assert.doesNotMatch(html,/role="menu"/);
  }
  for(const role of ['admin','customer',null])assert.doesNotMatch(ejs.render(view,{path:'/admin',user:role?{role}:null}),/data-manager-nav/);
});
test('navigation search, clear, mobile toggle, escape and desktop resize preserve all destinations',()=>{
  class El{
    constructor(text='',href=''){this.textContent=text;this.href=href;this.dataset={};this.hidden=false;this.value='';this.events={};this.attrs={};this.focused=false;}
    addEventListener(name,fn){this.events[name]=fn;}
    setAttribute(name,value){this.attrs[name]=value;}
    getAttribute(name){return name==='href'?this.href:this.attrs[name];}
    focus(){this.focused=true;}
    fire(name,event={}){this.events[name]?.(event);}
  }
  const nav=new El(),toggle=new El(),search=new El(),query=new El(),clear=new El(),empty=new El();
  const links=[new El('Producten','/admin/products'),new El('Categorieën','/admin/categories'),new El('Bestellingen','/admin/orders')];
  const makeGroup=(name,items)=>{const g=new El();g.querySelector=()=>new El(name);g.querySelectorAll=()=>items;return g;};
  const groups=[makeGroup('Catalogus',links.slice(0,2)),makeGroup('Verkoop',links.slice(2))];
  nav.querySelector=s=>({'[data-manager-nav-toggle]':toggle,'[data-manager-nav-search]':search,'[data-manager-nav-query]':query,'[data-manager-nav-clear]':clear,'[data-manager-nav-empty]':empty})[s];
  nav.querySelectorAll=()=>groups;
  const mobile={matches:true,addEventListener(_,fn){this.resize=fn;}};
  vm.runInNewContext(read('public/js/manager-workspace-easy.js'),{document:{querySelector:()=>nav},window:{matchMedia:()=>mobile}});
  assert.equal(nav.dataset.mobileClosed,'true');
  toggle.fire('click');assert.equal(toggle.attrs['aria-expanded'],'true');
  query.value='categorieen';query.fire('input');
  assert.equal(links[0].hidden,true);assert.equal(links[1].hidden,false);assert.equal(groups[1].hidden,true);
  query.value='not found';query.fire('input');assert.equal(empty.hidden,false);
  clear.fire('click');assert.equal(query.value,'');assert.ok(links.every(link=>!link.hidden));assert.equal(query.focused,true);
  nav.fire('keydown',{key:'Escape',preventDefault(){}});assert.equal(nav.dataset.mobileClosed,'true');assert.equal(toggle.focused,true);
  mobile.matches=false;mobile.resize();assert.equal(nav.dataset.mobileClosed,'false');assert.equal(toggle.hidden,true);
});
test('dashboard keeps daily actions, order overview, stock and financial metrics; advanced advertising is still reachable',()=>{
  const view=read('views/admin/dashboard.ejs');
  for(const route of ['/admin/products/new','/admin/products','/admin/orders','/admin/categories','/admin/branding#homepage-spotlight','/admin/appearance'])assert.ok(view.includes(route));
  for(const field of ['productCount','orderCount','customerCount','paidRevenue','grossProfitCents','lowStockInventory','recentOrders','manager-ad-checklist','manager-setup-panel'])assert.ok(view.includes(field),field);
  assert.match(view,/<details class="panel manager-advanced-checklist"/);
  assert.ok(view.indexOf('LATEST ACTIVITY')<view.indexOf('GOOGLE ADS'));
  const css=read('public/css/manager-workspace-easy.css');
  assert.match(css,/data-mobile-closed="true"/);assert.match(css,/min-block-size:44px/);assert.match(css,/forced-colors:active/);
});
