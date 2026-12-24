import {readFileSync,readdirSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const pending=new Map();
for(const row of readFileSync(join(root,'SHA256SUMS.txt'),'utf8').trimEnd().split(/\r?\n/)){
  const match=/^([a-f0-9]{64})  (.+)$/.exec(row);
  if(!match || pending.has(match[2]))throw Error('Invalid manifest entry');
  pending.set(match[2],match[1]);
}
const count=pending.size;
function walk(dir=''){
  for(const name of readdirSync(join(root,dir))){
    const key=dir+name;
    const full=join(root,key);
    const stat=lstatSync(full);
    if(stat.isDirectory()){walk(key+'/');continue;}
    if(!stat.isFile())throw Error('Non-regular file '+key);
    if(key==='SHA256SUMS.txt')continue;
    if(!pending.has(key)||createHash('sha256').update(readFileSync(full)).digest('hex')!==pending.get(key))throw Error('Unexpected or changed file '+key);
    pending.delete(key);
  }
}
walk();
if(!count||pending.size)throw Error('Empty manifest or missing files');
console.log(count+' source file hashes match. This check is for a fresh extraction only.');
