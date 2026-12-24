import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { symbols } from '../scripts/store-symbols.mjs';
import { browserNotices } from '../scripts/store-notices.mjs';
import { checkoutTaxi, renderOrderTracking } from '../src/order-ui.js';

const root=new URL('../',import.meta.url);
const read=file=>readFileSync(new URL(file,root),'utf8');

test('all store symbols match the local drawing source and carry no embedded resources',()=>{
  assert.deepEqual(readdirSync(new URL('public/assets/',root)).sort(),Object.keys(symbols).sort());
  for(const [name,svg] of Object.entries(symbols)){
    assert.equal(read('public/assets/'+name),svg);
    assert.doesNotMatch(svg,/<(?:script|image|use|foreignObject)\b|href=|data:|on\w+=/i);
  }
  assert.deepEqual(readdirSync(new URL('public/fonts/',root)).filter(file=>!file.endsWith('.txt')&&!file.endsWith('.md')),['noto-sans-arabic-5.3.0.woff2']);
});

test('public notices reproduce pinned upstream texts and new license types require review',()=>{
  assert.equal(read('public/open-source.txt'),browserNotices());
  const {packages}=JSON.parse(read('package-lock.json'));
  for(const [path,pkg] of Object.entries(packages)){
    if(!path.startsWith('node_modules/'))continue;
    if(path==='node_modules/libsql'){
      assert.ok(pkg.link && pkg.resolved==='vendor/node-store');
      continue;
    }
    if(path==='node_modules/promise-limit'){
      assert.ok(pkg.link && pkg.resolved==='vendor/promise-limit');
      continue;
    }
    const id=path.slice(13)+'-'+pkg.version;
    if(['busboy-1.6.0','streamsearch-1.1.0'].includes(id)&&!pkg.license){
      assert.match(read('third-party/texts/'+id+'/LICENSE'),/Permission is hereby granted, free of charge/);
      continue;
    }
    assert.ok(['MIT','ISC','BSD-2-Clause','BSD-3-Clause','Apache-2.0'].includes(pkg.license),path+' requires a new license review');
  }
});

test('no retired checkout exports, template demo or external media presets ship in the store UI',()=>{
  for(const file of ['components/demo.tsx','components/ui/depot-order-button.tsx','generated/order-ui/components/ui/depot-order-button.js']){
    assert.ok(!existsSync(new URL(file,root)),file);
  }
  for(const dir of ['components/','generated/','views/','styles/','public/css/','public/js/','src/','lib/','vendor/','postgres/']){
    for(const file of readdirSync(new URL(dir,root),{recursive:true}).filter(x=>/\.(tsx?|[cm]?js|ejs|css)$/.test(x))){
      const code=read(dir+file);
      if(!file.endsWith('.css'))assert.doesNotMatch(code,/<(?:script|iframe|embed|object|link|img|source|video)\b[^>]*?\s(?:data|src|href)=["'](?:https?:)?\/\//i,dir+file);
      else assert.doesNotMatch(code,/(?:@import\s+|(?<![a-z])url\(\s*)["']?(?:https?:)?\/\//i,dir+file);
      assert.doesNotMatch(code,/taxi-lane|DepotOrderButton|taxi-depart|story-marquee|(?:images\.shadcnspace\.com|21st\.dev|images\.unsplash\.com|images\.pexels\.com)\//i,dir+file);
    }
  }
  assert.match(checkoutTaxi,/dispatch-mark/);
  assert.doesNotMatch(checkoutTaxi,/<button|<script|<image/);
  const html=renderOrderTracking([{state:'paid',name:'<test>',isCompleted:true},{state:'completed',name:'Later',isCompleted:false}]);
  assert.match(html,/&lt;test&gt;/);
  assert.match(html,/data-stage="paid" aria-current="step"/);
  assert.match(html,/data-upcoming="completed"/);
});
