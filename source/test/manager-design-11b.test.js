import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync(new URL('../public/js/manager-workspace-easy.js',import.meta.url),'utf8');
function fixture(isMobile=true){
  const document={activeElement:null};
  class El{
    constructor(text='',href=''){Object.assign(this,{textContent:text,href,dataset:{},hidden:false,value:'',events:{},attrs:{}});}
    addEventListener(name,fn){this.events[name]=fn;}
    setAttribute(name,value){this.attrs[name]=value;}
    getAttribute(name){return name==='href'?this.href:this.attrs[name];}
    focus(){document.activeElement=this;}
    fire(name,event={}){this.events[name]?.(event);}
  }
  const nav=new El(),toggle=new El(),search=new El(),query=new El(),clear=new El(),empty=new El(),outside=new El();
  const links=[new El('Producten','/admin/products'),new El('Categorieën','/admin/categories'),new El('Bestellingen','/admin/orders')];
  const group=(label,items)=>Object.assign(new El(),{querySelector:()=>new El(label),querySelectorAll:()=>items});
  const groups=[group('Catalogus',links.slice(0,2)),group('Verkoop',links.slice(2))];
  nav.querySelector=s=>({'[data-manager-nav-toggle]':toggle,'[data-manager-nav-search]':search,'[data-manager-nav-query]':query,'[data-manager-nav-clear]':clear,'[data-manager-nav-empty]':empty})[s];
  nav.querySelectorAll=()=>groups;
  nav.contains=el=>[nav,toggle,search,query,clear,empty,...links,...groups].includes(el);
  document.querySelector=()=>nav;
  const mobile={matches:isMobile,addEventListener(_,fn){this.resize=fn;}};
  vm.runInNewContext(script,{document,window:{matchMedia:()=>mobile}});
  return {nav,toggle,search,query,clear,empty,links,groups,mobile,document,outside};
}
test('mobile starts collapsed and does not steal focus',()=>{const f=fixture();assert.equal(f.nav.dataset.mobileClosed,'true');assert.equal(f.toggle.attrs['aria-expanded'],'false');assert.equal(f.document.activeElement,null);});
test('opening moves focus into the search field',()=>{const f=fixture();f.toggle.fire('click');assert.equal(f.toggle.attrs['aria-expanded'],'true');assert.equal(f.document.activeElement,f.query);});
test('closing restores focus to the toggle and clears search',()=>{const f=fixture();f.toggle.fire('click');f.query.value='product';f.query.fire('input');f.toggle.fire('click');assert.equal(f.query.value,'');assert.equal(f.document.activeElement,f.toggle);assert.equal(f.nav.dataset.mobileClosed,'true');assert.ok(f.links.every(l=>!l.hidden));});
test('escape closes the disclosure and restores focus',()=>{const f=fixture();f.toggle.fire('click');let prevented=false;f.nav.fire('keydown',{key:'Escape',preventDefault(){prevented=true;}});assert.ok(prevented);assert.equal(f.document.activeElement,f.toggle);assert.equal(f.toggle.attrs['aria-expanded'],'false');});
test('accent-insensitive search and clear still work',()=>{const f=fixture();f.toggle.fire('click');f.query.value='categorieen';f.query.fire('input');assert.equal(f.links[0].hidden,true);assert.equal(f.links[1].hidden,false);assert.equal(f.groups[1].hidden,true);f.query.value='missing';f.query.fire('input');assert.equal(f.empty.hidden,false);f.clear.fire('click');assert.ok(f.links.every(l=>!l.hidden));assert.equal(f.document.activeElement,f.query);});
test('desktop to mobile moves focus away from a now hidden nav link',()=>{const f=fixture(false);f.links[0].focus();f.mobile.matches=true;f.mobile.resize();assert.equal(f.document.activeElement,f.toggle);assert.equal(f.nav.dataset.mobileClosed,'true');});
test('mobile to desktop moves focus away from hidden toggle',()=>{const f=fixture();f.toggle.focus();f.mobile.matches=false;f.mobile.resize();assert.equal(f.document.activeElement,f.query);assert.equal(f.toggle.hidden,true);assert.equal(f.nav.dataset.mobileClosed,'false');});
test('resize does not move focus outside the navigation',()=>{const f=fixture(false);f.outside.focus();f.mobile.matches=true;f.mobile.resize();assert.equal(f.document.activeElement,f.outside);});
