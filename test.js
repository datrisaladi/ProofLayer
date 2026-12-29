import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './demo.js';
import {compare,summarize} from './review.js';
import {render} from './report.js';
import {git,inspect,readSnapshots} from './review.js';
import {generate} from './regress.js';
import {functions,observe} from './expressions.js';
import {pythonSnapshots} from './python.js';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const {review,evidence}=demo();
test('mixed review tracks a moved file and preserves a Python behavior',()=>{
  const {review:r,evidence:e}=demo('mixed');
  assert.equal(r.files.find(f=>f.path==='benefits.js').previousPath,'plans.js');
  const summary=summarize(r,e);
  assert.deepEqual(summary.counts,{Regression:1,Passed:1});
  assert.equal(summary.exitCode,2);
  assert.deepEqual(e.checks.map(c=>c.test.input),['student','shipped']);
  const html=render(r,e,'demo');
  assert.match(html,/Original bug/);
  assert.match(html,/plans.js → benefits.js/);
});
test('CI distinguishes incomplete evidence, established failures and new regressions',()=>{
  const judge=(before,after,notes=[])=>summarize(review,{...evidence,notes,
    checks:[{name:'sample',file:'shipping.js',before,after}]}).exitCode;
  assert.equal(judge(true,true),0);
  assert.equal(judge(false,false),0);
  assert.equal(judge(true,null),3);
  assert.equal(judge(true,true,['Skipped']),3);
  assert.equal(judge(true,false,['Skipped']),2);
  assert.equal(summarize(review,undefined).exitCode,3);
});
test('typed inputs remain distinct across both interpreters',()=>{
  const js=functions('const ok = x => x === null || x === true || ["1"].includes(x)');
  const py=pythonSnapshots({old:'def ok(x): return x is None or x is True or x in ("1",)'},[],'test.py');
  for(const fn of [js.get('ok'),py.get('old').get('ok')]) {
    for(const v of [null,true,'1']) assert.deepEqual(observe(fn,v),{value:true});
    assert.deepEqual(observe(fn,false),{value:false});
  }
});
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
  save('Initial rules','// âge\nexport const eligible = age => age > 23;');
  save('fix: include age 23','export const eligible = age => age >= 23;');
  save('Fix formatting','export const eligible = age => 23 <= age;');
  save('Refactor','export const eligible = age => age > 23;');
  save('Use external rules','export const eligible = age => remote(age);');
  const notes=[];
  const batch=readSnapshots(dir,file,['HEAD~4','HEAD~9','HEAD'],notes);
  assert.match(batch['HEAD~4'],/âge/);
  assert.match(batch.HEAD,/remote/);
  assert.equal(notes.length,1);
  assert.match(notes[0],/missing source/);
  function replay(base,head) {
    const r=inspect(dir,base,head);
    return compare(r,generate(dir,r)).map(c=>c.status);
  }
  assert.deepEqual(replay('HEAD~4','HEAD~3'),[]);
  assert.deepEqual(replay('HEAD~3','HEAD~2'),['Passed']);
  assert.deepEqual(replay('HEAD~2','HEAD~1'),['Regression']);
  assert.deepEqual(replay('HEAD~2','HEAD'),['Incomplete']);
});

test('Python replay discovers the historical grace period and checks a later refactor',()=>{
  const {review:r,evidence:e}=demo('python');
  assert.deepEqual(e.notes,[]);
  assert.deepEqual(compare(r,e).map(c=>c.status),['Regression']);
  const [c]=e.checks;
  assert.deepEqual(c.test,{function:'late_fee',input:7,expected:0});
  assert.deepEqual(c.observations,{base:{value:0},head:{value:20}});
  assert.equal(c.history.buggy,20);
  assert.equal(c.history.fix,r.files[0].history[1].sha);
  assert.notEqual(c.history.fix,r.start);
  assert.match(render(r,e,'Python'),/late_fee\(7\)/);
});

test('Python batches preserve None, negative boundaries and unsupported observations',()=>{
  const notes=[];
  const versions=pythonSnapshots({
    initial:`
raise Exception("do not import this module")
def band(x: int):
    """Classification."""
    if -4 <= x < 10:
        return None
    elif x < -4:
        return "frío"
    else:
        return x // 3
def valid(x):
    return not (x < 1) and x <= 10
def risky(n):
    return 1 / n if n == 0 else 0
@wrap
def decorated(n): return n < 3
def pair(x, y): return x < 2
`,
    later:'def band(x): return 99\ndef valid(x): return remote(x)',
    malformed:'def invalid(:'
  },notes,'bands.py');
  assert.match(notes.join(' '),/parse error/);
  const f=versions.get('initial');
  assert.deepEqual(f.get('band').thresholds,[-4,10]);
  assert.deepEqual(observe(f.get('band'),-5),{value:'frío'});
  assert.deepEqual(observe(f.get('band'),-4),{value:null});
  assert.deepEqual(observe(f.get('band'),10),{value:3});
  assert.deepEqual(observe(f.get('valid'),1),{value:true});
  assert.equal(observe(f.get('risky'),0),null);
  assert.equal(f.has('pair'),false);
  assert.equal(f.has('decorated'),false);
  assert.equal(observe(versions.get('later').get('valid'),1),null);
  assert.deepEqual(observe(versions.get('later').get('band'),-4),{value:99});
});
