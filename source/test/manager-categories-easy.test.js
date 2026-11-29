import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('category workspace preserves fields and shows effective visibility and actions',()=>{
 const view=read('views/admin/categories.ejs');
 for(const key of ['name','parentId','description','image','imageUrl','removeImage','sortOrder','active','_csrf'])assert.ok(view.includes('name="'+key+'"'),key);
 assert.match(view,/visibleIds.has\(Number\(c.id\)\)/);
 assert.match(view,/Hidden by parent/);
 assert.match(view,/href="\/admin\/products\?category=/);
 assert.match(view,/href="\/admin\/categories\?parent=/);
 assert.match(view,/action="\/admin\/categories\/delete"/);
 assert.match(view,/data-refresh-csrf/);
 assert.match(view,/if\(!Number\(c.child_count\)\)/);
});
test('category search and visibility filtering preserve all links and restore the full list',()=>{
 class El {constructor(value=''){this.value=value;this.hidden=false;this.dataset={};this.events={};this.textContent='';} addEventListener(name,fn){this.events[name]=fn;} fire(name){this.events[name]?.();} focus(){this.focused=true;}}
 const search=new El(),filter=new El('all'),reset=new El(),results=new El(),empty=new El(),controls=new El();controls.hidden=true;
 const cards=[new El(),new El(),new El()];cards[0].dataset={categoryVisible:'visible',categorySearchText:'Clothing'};cards[1].dataset={categoryVisible:'hidden',categorySearchText:'Shoes Clothing'};cards[2].dataset={categoryVisible:'visible',categorySearchText:'Homeware'};
 controls.querySelector=sel=>({'[data-category-search]':search,'[data-category-filter]':filter,'[data-category-reset]':reset,'[data-category-results]':results})[sel]||null;
 vm.runInNewContext(read('public/js/manager-categories-easy.js'),{document:{querySelector:sel=>sel==='[data-category-filters]'?controls:sel==='[data-category-empty]'?empty:null,querySelectorAll:()=>cards}});
 assert.equal(controls.hidden,false);assert.equal(results.textContent,'3 / 3');
 search.value=' clothing ';search.fire('input');assert.equal(results.textContent,'2 / 3');assert.equal(cards[2].hidden,true);
 filter.value='hidden';filter.fire('change');assert.equal(results.textContent,'1 / 3');assert.equal(cards[0].hidden,true);assert.equal(cards[1].hidden,false);
 search.value='missing';search.fire('input');assert.equal(empty.hidden,false);
 reset.fire('click');assert.equal(results.textContent,'3 / 3');assert.equal(empty.hidden,true);assert.equal(search.focused,true);
});