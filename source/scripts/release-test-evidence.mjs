// Release CI diagnostics intentionally retain only bounded, non-secret evidence.
// Never print private assertion values, stack traces, cookies or full subprocess logs.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const countKeys=['tests','pass','fail','cancelled','skipped','todo'];
const labels=new Set(['Input archive integrity','Fresh locked install','check','lint','typecheck:core','audit:static','preflight:release','Templates','Optional Cloudflare source build (not deployment)','Complete test suite','All dependency advisories','Production dependency advisories','Exact installed third-party notices','Final staged archive integrity','Actual ZIP re-extraction integrity']);

export function summarizeTests(output, knownFiles) {
  const clean=String(output??'').replace(/\x1b\[[0-9;]*m/g,'');
  const counts={}, duplicates=new Set(), failures=new Map();
  for(const match of clean.matchAll(/^ℹ (tests|pass|fail|cancelled|skipped|todo) ([0-9]{1,9})\s*$/gm)) {
    if(Object.hasOwn(counts,match[1]))duplicates.add(match[1]);
    counts[match[1]]=Number(match[2]);
  }
  // Accept only filenames that are present in this exact checked-out test suite.
  // The absolute working directory and exception text are never emitted.
  const allowed=new Set(knownFiles);
  for(const match of clean.matchAll(/^(?:test at )(?:(?:file:\/\/\/)?[^\r\n]*[\\/])?(test[\\/][A-Za-z0-9_.-]+\.test\.js)(?::([0-9]{1,7}):([0-9]{1,7}))?\s*$/gm)) {
    const file=match[1].replace(/\\/g,'/');
    if(!allowed.has(file))continue;
    const location={file,line:Number(match[2])||null,column:Number(match[3])||null};
    failures.set(JSON.stringify(location),location);
    if(failures.size>=100)break;
  }
  let performance=null;
  for(const match of clean.matchAll(/^PERF_HTTP (\{[^\r\n]{1,12000}\})\r?$/gm)) {
    try {
      const raw=JSON.parse(match[1]), fields=['requests','completed','p95Ms','p99Ms'];
      if(fields.every(key=>typeof raw[key]==='number'&&Number.isFinite(raw[key])&&raw[key]>=0)) {
        performance=Object.fromEntries(fields.map(key=>[key,raw[key]]));
      }
    } catch { /* malformed diagnostic data is not evidence */ }
  }
  const complete=countKeys.every(key=>Object.hasOwn(counts,key)) && duplicates.size===0 &&
    counts.tests>0 && counts.pass===counts.tests &&
    ['fail','cancelled','skipped','todo'].every(key=>counts[key]===0);
  return {counts,ambiguous_summary:duplicates.size>0,complete,failures:[...failures.values()],performance};
}

export function inspectPackageLog(log,knownFiles) {
  const checks=Array.isArray(log?.results)?log.results:[];
  const testChecks=checks.filter(check=>check?.name==='Complete test suite');
  const test=testChecks.length===1?testChecks[0]:null;
  const summary=summarizeTests(test?.output,knownFiles);
  return {
    package_status:log?.label==='VERIFIED'?'VERIFIED':log?.label==='FAILED'?'FAILED':'UNVERIFIED',
    checks:checks.filter(check=>labels.has(check?.name)).map(check=>({check:check.name,exit_code:Number.isInteger(check.exit_code)?check.exit_code:null})),
    test_exit_code:Number.isInteger(test?.exit_code)?test.exit_code:null,
    tests:summary,
    complete:log?.label==='VERIFIED'&&test?.exit_code===0&&summary.complete
  };
}

function main() {
  const [mode,filename,expected,...extra]=process.argv.slice(2);
  if(extra.length||!filename||!['test-output','package-log'].includes(mode))throw Error('Usage: release-test-evidence.mjs test-output|package-log LOG [EXPECTED_COUNT]');
  if(expected!==undefined&&!/^[1-9]\d{0,8}$/.test(expected))throw Error('Expected count must be a positive integer');
  const root=fileURLToPath(new URL('../',import.meta.url));
  const known=fs.readdirSync(path.join(root,'test')).filter(file=>/^[A-Za-z0-9_.-]+\.test\.js$/.test(file)).map(file=>'test/'+file);
  if(!known.length)throw Error('No checked-out tests');
  if(fs.statSync(filename).size>64*1024*1024)throw Error('Diagnostic input exceeds limit');
  const input=fs.readFileSync(filename,'utf8');
  const report=mode==='test-output'?summarizeTests(input,known):inspectPackageLog(JSON.parse(input),known);
  const counts=mode==='test-output'?report.counts:report.tests.counts;
  const matches=expected===undefined||counts.tests===Number(expected);
  console.log(JSON.stringify({...report,expected_count:expected===undefined?null:Number(expected),matches_expected_count:matches}));
  if(!report.complete||!matches)process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try{main();}catch{console.error('Release test evidence unavailable or invalid; inspect the private log locally.');process.exitCode=1;}
}
