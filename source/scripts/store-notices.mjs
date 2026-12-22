// Expose the exact license text for browser-visible library output without
// exposing package metadata, internal paths or the server dependency tree.
import { readFileSync, writeFileSync } from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const {packages}=JSON.parse(read('package-lock.json'));
export function browserNotices(){
  return ['lucide-react','tailwindcss','react','react-dom'].map(name=>{
    const version=packages['node_modules/'+name].version;
    return name+' '+version+'\n\n'+read('third-party/texts/'+name+'-'+version+'/LICENSE');
  }).join('\n\n')+'\nNoto Sans Arabic 5.3.0\n\n'+read('public/fonts/noto-sans-arabic-OFL.txt');
}
if(import.meta.main && process.argv.includes('--write')){
  writeFileSync(new URL('../public/open-source.txt',import.meta.url),browserNotices());
}
