import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeTests,inspectPackageLog} from '../scripts/release-test-evidence.mjs';

const known=['test/sample.test.js','test/performance-load.integration.test.js'];
const pass='ℹ tests 3\nℹ suites 0\nℹ pass 3\nℹ fail 0\nℹ cancelled 0\nℹ skipped 0\nℹ todo 0\n';
test('release evidence requires one complete non-skipped Node test summary',()=>{
  assert.equal(summarizeTests(pass,known).complete,true);
  for(const altered of [
    pass.replace('ℹ pass 3','ℹ pass 2').replace('ℹ skipped 0','ℹ skipped 1'),
    pass.replace('ℹ cancelled 0','ℹ cancelled 1'),
    pass.replace('ℹ todo 0','ℹ todo 1'),
    pass.replace('ℹ fail 0','ℹ fail 1'),
    pass.replace('ℹ tests 3','ℹ tests 0'),
    pass.replace('ℹ todo 0\n',''),
    pass+pass
  ])assert.equal(summarizeTests(altered,known).complete,false);
});
test('release evidence emits allowlisted relative failure locations, not private log contents',()=>{
  const text='test at /tmp/private-profile/test/sample.test.js:17:2\n'+
    'test at /tmp/private-profile/test/unknown.test.js:4:1\n'+
    'test at test/performance-load.integration.test.js:8:1\n'+
    'AssertionError: private-inherited-sentinel\nactual: secret-value\n';
  const result=summarizeTests(text,known);
  assert.deepEqual(result.failures,[{file:'test/sample.test.js',line:17,column:2},{file:'test/performance-load.integration.test.js',line:8,column:1}]);
  assert.doesNotMatch(JSON.stringify(result),/private-profile|private-inherited-sentinel|secret-value|unknown\.test/);
  assert.equal(result.complete,false);
});
test('release evidence retains numeric benchmark results without leaking request detail',()=>{
  const result=summarizeTests('PERF_HTTP {"requests":96,"completed":96,"p95Ms":208,"p99Ms":310,"cookie":"secret-fixture","routes":{"private":{}}}\n'+pass,known);
  assert.deepEqual(result.performance,{requests:96,completed:96,p95Ms:208,p99Ms:310});
  assert.doesNotMatch(JSON.stringify(result),/secret-fixture|private|cookie/);
  assert.equal(summarizeTests('PERF_HTTP {"requests":96,"completed":96,"p95Ms":"208","p99Ms":310}\n'+pass,known).performance,null);
});
test('package evidence requires verified package status, successful test exit and real summary',()=>{
  const run={name:'Complete test suite',exit_code:0,output:pass};
  assert.equal(inspectPackageLog({label:'VERIFIED',results:[run]},known).complete,true);
  assert.equal(inspectPackageLog({label:'FAILED',results:[run]},known).complete,false);
  assert.equal(inspectPackageLog({label:'VERIFIED',results:[{...run,exit_code:1}]},known).complete,false);
  assert.equal(inspectPackageLog({label:'VERIFIED',results:[{...run,output:''}]},known).complete,false);
  assert.equal(inspectPackageLog({label:'VERIFIED',results:[run,run]},known).complete,false);
});
