// Only manager-uploaded, bounded MP4s may play as video. Image URLs never
// turn into remote video sources. Check container structure without decoding.
export const isStoryClip = value => /^\/uploads\/[a-f0-9]{32}\.mp4$/.test(value || '');

export function validStoryClip(data) {
  if (!Buffer.isBuffer(data) || data.length > 2*1024*1024 || data.length < 128) return false;
  let budget = 2048;
  function boxes(start, end) {
    const list = [];
    while (start < end) {
      if (--budget < 0 || start+8 > end) throw new Error('box');
      const size = data.readUInt32BE(start);
      if (size < 8 || start+size > end) throw new Error('size');
      list.push({type:data.toString('latin1',start+4,start+8), start:start+8, end:start+size});
      start += size;
    }
    return list;
  }
  const children = (b,skip=0) => boxes(b.start+skip,b.end);
  const one = (list,type) => list.find(b=>b.type===type);
  try {
    const top=boxes(0,data.length);
    if(top[0].type!=='ftyp' || top[0].end<16 || !top.some(b=>b.type==='mdat' && b.end>b.start))return false;
    const movie=children(one(top,'moov'));
    let video=false;
    for(const track of movie.filter(b=>b.type==='trak')) {
      const media=children(one(children(track),'mdia'));
      const h=one(media,'hdlr');
      if(h.end-h.start<12)return false;
      const handler=data.toString('latin1',h.start+8,h.start+12);
      if(handler==='soun')continue;
      if(handler!=='vide'||video)return false;
      const info=children(one(media,'minf'));
      const table=children(one(info,'stbl'));
      const entry=one(children(one(table,'stsd'),8),'avc1');
      if(!entry || entry.end-entry.start<78 || !one(children(entry,78),'avcC'))return false;
      const w=data.readUInt16BE(entry.start+24), height=data.readUInt16BE(entry.start+26);
      if(!w||!height||Math.max(w,height)>1920||w*height>1920*1080)return false;
      video=true;
    }
    return video;
  } catch { return false; }
}

export function serveStoryClip(req,res,bytes) {
  res.type('video/mp4').set('Accept-Ranges','bytes').set('X-Content-Type-Options','nosniff')
    .set('Cache-Control','public, max-age=3600');
  if (req.method==='HEAD' || !req.headers.range) return res.send(bytes);
  const ranges = req.range(bytes.length);
  if (!Array.isArray(ranges) || ranges.type!=='bytes' || ranges.length!==1)
    return res.status(416).set('Content-Range','bytes */'+bytes.length).end();
  const {start,end}=ranges[0];
  return res.status(206).set('Content-Range',`bytes ${start}-${end}/${bytes.length}`).send(bytes.subarray(start,end+1));
}
