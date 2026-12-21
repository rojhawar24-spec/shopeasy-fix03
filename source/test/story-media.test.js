import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { isStoryClip, validStoryClip, serveStoryClip } from '../src/story-media.js';
import { renderStoryMarquee } from '../src/story-ui.js';

// Minimal container for structural validation. Playback uses a real H.264 file in browser QA.
function box(name,...parts) {
  const size=Buffer.alloc(4);
  const buffer=Buffer.concat([size,Buffer.from(name),...parts]);
  buffer.writeUInt32BE(buffer.length);
  return buffer;
}
function container(width=720,height=1080,codec='avc1') {
  const info=Buffer.alloc(78);
  info.writeUInt16BE(width,24);
  info.writeUInt16BE(height,26);
  const sample=box(codec,info,box('avcC',Buffer.alloc(16)));
  const table=box('stbl',box('stsd',Buffer.alloc(8),sample));
  const media=box('mdia',box('hdlr',Buffer.alloc(8),Buffer.from('vide')),box('minf',table));
  return Buffer.concat([box('ftyp',Buffer.from('isom0000')),box('moov',box('trak',media)),box('mdat',Buffer.alloc(12))]);
}

test('only bounded H.264 story containers and local MP4 IDs are accepted',()=>{
  const data=container();
  assert.ok(validStoryClip(data));
  for (const bad of [container(0),container(2000),container(1500,1500),container(720,1080,'hvc1'),
      data.subarray(0,-1),Buffer.concat([data,box('free',Buffer.alloc(2097152))]),Buffer.alloc(500),null]) {
    assert.equal(validStoryClip(bad),false);
  }
  const id='/uploads/'+'a'.repeat(32)+'.mp4';
  assert.ok(isStoryClip(id));
  for(const other of ['https://example.org'+id,id+'?query',id+'.jpg','/uploads/a.mp4'])assert.equal(isStoryClip(other),false);
});

test('story clip streaming returns the requested bytes, total length and correct range errors',async t=>{
  const bytes=container();
  const app=express();
  app.get('/clip',(req,res)=>serveStoryClip(req,res,bytes));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/clip';
  const head=await fetch(url,{method:'HEAD'});
  assert.equal(head.headers.get('content-length'),String(bytes.length));
  assert.equal(head.headers.get('content-type'),'video/mp4');
  assert.equal(head.headers.get('accept-ranges'),'bytes');
  for(const [range,start,end] of [['bytes=1-7',1,7],['bytes=-4',bytes.length-4,bytes.length-1]]) {
    const res=await fetch(url,{headers:{range}});
    assert.equal(res.status,206);
    assert.equal(res.headers.get('content-range'),'bytes '+start+'-'+end+'/'+bytes.length);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),bytes.subarray(start,end+1));
  }
  const invalid=await fetch(url,{headers:{range:'bytes=99999-'}});
  assert.equal(invalid.status,416);
  assert.equal(invalid.headers.get('content-range'),'bytes */'+bytes.length);
});

test('story marquee escapes merchant text and defers offscreen video loads',()=>{
  const image='/uploads/'+'b'.repeat(32)+'.mp4';
  const html=renderStoryMarquee([{title:'<script>test</script>',body:'"><img src=x>',image,video:true}]);
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/<script>|<img|<video[^>]+ src=|shadcnspace/);
  assert.ok(html.includes('data-clip="'+image+'"'));
  assert.equal(renderStoryMarquee([]).includes('data-story-open'),false);
});
