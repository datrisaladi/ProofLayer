import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './demo.js';
import {compare} from './review.js';
import {render} from './report.js';
import {git,inspect} from './review.js';
import {generate} from './regress.js';
import {functions,observe} from './expressions.js';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const {review,evidence}=demo();
test('isolates the boundary regression and shows the old fix',()=>{
  assert.deepEqual(compare(review,evidence).map(c=>c.status),['Regression']);
  assert.deepEqual(evidence.checks[0].test,{function:'shipping',input:50,expected:0});
  assert.equal(evidence.checks[0].history.buggy,5);
  assert.equal(evidence.checks[0].history.fix,review.start);
  assert.match(review.files[0].history[0].subject,/Fix #42/);
  assert.match(render(review,evidence,'demo'),/Expected 0 · Base 0 · Head 5/);
});
test('classifies existing failures, fixes and missing observations',()=>{
  const checks=[[false,false],[false,true],[true,null],[null,false]].map(([before,after],i)=>({before,after,name:String(i)}));
  assert.deepEqual(compare(review,{...evidence,checks}).map(c=>c.status),['Existing failure','Fixed','Incomplete','Incomplete']);
});
test('rejects mismatched commits',()=>{
  assert.throws(()=>compare(review,{...evidence,base:review.tip}),/revisions/);
});
test('rejects duplicate checks',()=>{
  assert.throws(()=>compare(review,{...evidence,checks:evidence.checks.concat(evidence.checks)}),/duplicate/);
});
test('escapes git text and reports missing evidence',()=>{
  const html=render({...review,title:'<script>alert(1)</script>'},undefined,'');
  assert.ok(!html.includes('<script>'));
  assert.match(html,/Unverified/);
});

test('reads guards and arrows without invoking module code or unsupported calls',()=>{
  const parsed=functions(`
    throw Error("module must not be loaded");
    export const cold = t => t <= -3;
    function rate(n) { if(n < 19) return "low"; return "high"; }
    function unsafe(x) { return process.exit(x); }
  `);
  assert.deepEqual(observe(parsed.get('cold'),-3),{value:true});
  assert.deepEqual(observe(parsed.get('rate'),18),{value:'low'});
  assert.deepEqual(observe(parsed.get('rate'),19),{value:'high'});
  assert.equal(observe(parsed.get('unsafe'),1),null);
});

test('mines non-demo history and replays on a later base and head',t=>{
  const dir=mkdtempSync(join(tmpdir(),'prooflayer-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const run=(...args)=>git(dir,...args);
  run('init','-q','--template=');
  const file='price rules.mjs';
  function save(message,source) {
    writeFileSync(join(dir,file),source);
    run('add',file);
    run('-c','user.name=Tester','-c','user.email=test@example.invalid',
      '-c','commit.gpgsign=false','-c','core.hooksPath=disabled-hooks','commit','-qm',message);
  }
  save('Initial rules','export const eligible = age => age > 23;');
  save('fix: include age 23','export const eligible = age => age >= 23;');
  save('Fix formatting','export const eligible = age => 23 <= age;');
  save('Refactor','export const eligible = age => age > 23;');
  save('Use external rules','export const eligible = age => remote(age);');
  function replay(base,head) {
    const r=inspect(dir,base,head);
    return compare(r,generate(dir,r)).map(c=>c.status);
  }
  assert.deepEqual(replay('HEAD~4','HEAD~3'),[]);
  assert.deepEqual(replay('HEAD~3','HEAD~2'),['Passed']);
  assert.deepEqual(replay('HEAD~2','HEAD~1'),['Regression']);
  assert.deepEqual(replay('HEAD~2','HEAD'),['Incomplete']);
});
