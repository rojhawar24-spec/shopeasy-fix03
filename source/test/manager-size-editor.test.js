import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = file => fs.readFileSync(file, 'utf8');

test('manager product editor supports many size options with separate stock fields', () => {
  const view = read('views/admin/product-form.ejs');
  const app = read('public/js/app.js');
  const server = read('src/server.js');
  assert.match(view, /data-variant-editor/);
  assert.match(view, /name="variantValue"/);
  assert.match(view, /name="variantStock"/);
  assert.match(view, /data-variant-add/);
  assert.match(view, /data-variant-remove/);
  assert.match(view, /data-variant-preset="XS"/);
  assert.match(view, /data-variant-preset="36,37,38,39,40,41,42,43,44,45,46,47,48"/);
  assert.match(app, /const createVariantRow/);
  assert.match(view, /Maximum 50 combinations/);
  assert.match(view, /name="variantValue2"/);
  assert.match(view, /name="variantOptionName2"/);
  assert.match(view, /data-generate-matrix/);
  assert.match(view, /name="variantImageUrl"/);
  assert.match(app, /data-variant-preset/);
  assert.match(server, /req\.body\.variantValue/);
  assert.match(server, /req\.body\.variantStock/);
  assert.match(server, /valueFields\.length!==stockFields\.length/);
  assert.match(server, /variants=parseLegacyVariantRows\(req\.body\.variantRows\)/);
});

test('manager size editor keeps blank extra rows harmless but rejects partial rows and duplicates in the browser', () => {
  const app = read('public/js/app.js');
  assert.match(app, /const hasPartial = rows\.some/);
  assert.match(app, /const hasDuplicate = Array\.from\(counts\.values\(\)\)\.some/);
  assert.match(app, /event\.preventDefault\(\)/);
});

test('quick size buttons target the size axis and never append a size to a single colour',()=>{
  const app=read('public/js/app.js');
  const begin=app.indexOf('    const colourKey=');
  const end=app.indexOf('    const syncPalette=',begin);
  assert.ok(begin>0&&end>begin);
  const choose=new Function('variantNameInput','variantNameTwoInput','matrixOneInput','matrixTwoInput',
    app.slice(begin,end)+'\nreturn sizeTarget();');
  for(const [first,second,expected] of [
    ['Size','Colour',1],['Colour','Size',2],['Colour','',null],['Size','',1],
    ['Maat','Kleur',1],['ڕەنگ','قەبارە',2],['قەبارە','ڕەنگ',1],['Size','Material',1]
  ])assert.equal(choose({value:first},{value:second},1,2),expected);
  assert.match(app,/button\.dataset\.variantPreset[\s\S]*?const target = sizeTarget\(\)/);
});

test('changing colour presets carries over draft colours and protects saved combinations',()=>{
  const app=read('public/js/app.js');
  const start=app.indexOf("    document.querySelectorAll('[data-colour-preset]')");
  const end=app.indexOf("    document.querySelectorAll('[data-add-variant-colour]')",start);
  assert.ok(end>start&&start>0);
  let choose;
  const presets=[{dataset:{colourPreset:'size-colour'},addEventListener(_,fn){choose=fn;}}];
  const field=value=>({value,dispatchEvent(){}});
  const first=field('Colour'),second=field(''),values=field('Black, Green'),more=field('');
  const rows=[],message={};
  const source=app.slice(app.indexOf('    const colourKey='),app.indexOf('    const syncPalette='))+app.slice(start,end);
  new Function('document','variantEditor','variantNameInput','variantNameTwoInput','matrixOneInput','matrixTwoInput','normalizeOptionKey','syncPalette','matrixMessage',source)(
    {querySelectorAll:()=>presets,documentElement:{lang:'nl'}},{querySelectorAll:()=>rows},
    first,second,values,more,x=>x.toLowerCase(),()=>{},message);
  choose();
  assert.deepEqual([first.value,second.value,values.value,more.value],['Size','Colour','','Black, Green']);
  rows.push(field('M'));
  presets[0].dataset.colourPreset='colour';
  choose();
  assert.deepEqual([first.value,second.value,more.value],['Size','Colour','Black, Green']);
  assert.ok(message.textContent);
});
