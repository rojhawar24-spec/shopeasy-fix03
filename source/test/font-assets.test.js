import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL(`../${name}`, import.meta.url),'utf8');

test('storefront uses system font stacks without external font requests or font file dependencies',()=>{
 const css=read('public/css/app.css')+'\n'+read('public/css/design-tokens.css');
 const head=read('views/partials/header.ejs');
 assert.doesNotMatch(css,/https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com)/i);
 assert.doesNotMatch(css,/@font-face/);
 assert.doesNotMatch(head,/<link rel="preload" href="\/fonts\//);
 assert.match(css,/--font-sorani/);assert.match(css,/--font-arabic/);
 assert.match(css,/system-ui/);
});

test('both deployed stylesheets resolve the local Arabic-script webfont and its original OFL notice',()=>{
 const name='noto-sans-arabic-5.3.0.woff2';
 for(const file of ['research-polish-2027.css','design-polish.min.css']){
  const style=read('public/css/'+file);
  assert.ok(style.includes('url("/fonts/'+name+'")'),file);
  assert.doesNotMatch(style,/https?:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com)/i);
 }
 const woff2=readFileSync(new URL('../public/fonts/'+name,import.meta.url));
 assert.equal(woff2.toString('ascii',0,4),'wOF2');
 assert.equal(woff2.readUInt32BE(8),woff2.length);
 assert.match(read('public/fonts/noto-sans-arabic-OFL.txt'),/Copyright 2022 The Noto Project Authors[\s\S]+SIL OPEN FONT LICENSE Version 1\.1/);
});
