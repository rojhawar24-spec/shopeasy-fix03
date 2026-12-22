// Capture only public notice text for explicitly listed newly locked packages.
// This is evidence collection after npm ci, not a rights clearance or automatic
// provenance rewrite. Keep the existing offline collector fail-closed.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const lock=JSON.parse(fs.readFileSync(path.join(root,'package-lock.json'),'utf8'));
const names=["pg","pg-cloudflare","pg-connection-string","pg-int8","pg-pool","pg-protocol","pg-types","pgpass","postgres-array","postgres-bytea","postgres-date","postgres-interval","split2","xtend"];
const notice=name=>/^(?:licen[cs]e|copying|notice|copyright)(?:$|[._ -])|^third[-_ ]?party.*notice/i.test(name);
function walk(dir,base=''){
  const results=[];
  for(const entry of fs.readdirSync(path.join(dir,base),{withFileTypes:true})){
    if(['node_modules','.git'].includes(entry.name))continue;
    const relative=path.posix.join(base,entry.name);
    if(entry.isSymbolicLink()){if(notice(entry.name))throw new Error('Symlink notice: '+relative);continue;}
    if(entry.isDirectory())results.push(...walk(dir,relative));
    else if(entry.isFile()&&notice(entry.name))results.push(relative);
  }
  return results.sort();
}
let missingCount=0;
for(const name of names){
  const relative='node_modules/'+name,metadata=lock.packages[relative],dir=path.join(root,relative);
  if(!metadata||metadata.link||!/^https:\/\/registry\.npmjs\.org\//.test(metadata.resolved)||!metadata.integrity)throw new Error('Unexpected lock metadata: '+name);
  if(!fs.existsSync(path.join(dir,'package.json'))){console.error('PG_NOTICE_MISSING '+name+' not installed');missingCount++;continue;}
  if(fs.realpathSync(dir)!==dir)throw new Error('Unexpected linked dependency: '+name);
  const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
  if(pkg.name!==name||pkg.version!==metadata.version)throw new Error('Installed identity differs: '+name);
  const files=walk(dir);
  if(!files.length && ['pg-types','pgpass'].includes(name)){
    const readme=path.join(dir,'README.md');
    if(fs.existsSync(readme)&&!fs.lstatSync(readme).isSymbolicLink()){
      const bytes=fs.readFileSync(readme),original=bytes.toString('utf8');
      const heading=/^## license[ \t]*\r?$/im.exec(original);
      if(heading&&Buffer.from(original,'utf8').equals(bytes)){
        const text=original.slice(heading.index);
        if(/Copyright \(c\)/i.test(text)&&text.includes('Permission is hereby granted')&&text.includes('THE SOFTWARE IS PROVIDED')){
          console.log('PG_NOTICE_CAPTURE '+JSON.stringify({relative,name,version:metadata.version,integrity:metadata.integrity,resolved:metadata.resolved,optional:Boolean(metadata.optional),declaredLicense:metadata.license||'NOASSERTION',texts:[{path:'README.md',sha256:createHash('sha256').update(text).digest('hex'),text,installedSha256:createHash('sha256').update(bytes).digest('hex'),kind:'locked-package-readme-license-section'}]}));
          continue;
        }
      }
    }
  }
  if(!files.length){console.error('PG_NOTICE_MISSING '+name+' has no verified notice');missingCount++;continue;}
  const texts=files.map(file=>{
    const bytes=fs.readFileSync(path.join(dir,file)),text=bytes.toString('utf8');
    if(bytes.length>131072||!text.trim()||!Buffer.from(text,'utf8').equals(bytes))throw new Error('Invalid notice text: '+name+'/'+file);
    return {path:file,sha256:createHash('sha256').update(bytes).digest('hex'),text};
  });
  console.log('PG_NOTICE_CAPTURE '+JSON.stringify({relative,name,version:metadata.version,integrity:metadata.integrity,resolved:metadata.resolved,optional:Boolean(metadata.optional),declaredLicense:metadata.license||'NOASSERTION',texts}));
}
if(missingCount)process.exitCode=1;
