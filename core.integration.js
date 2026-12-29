import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {git,inspect,compare} from './review.js';
import {scanHistory} from './history.js';
import {generate} from './regress.js';

test('Rust and JS agree on mixed-language fix history, ordering and replay',t=>{
  const dir=mkdtempSync(join(tmpdir(),'prooflayer-core-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  const run=(...args)=>git(dir,...args);
  run('init','-q','--template=');
  function commit(subject,files) {
    for (const [name,source] of Object.entries(files)) writeFileSync(join(dir,name),source);
    run('add','--',...Object.keys(files));
    run('-c','user.name=Tester','-c','user.email=test@example.invalid',
      '-c','commit.gpgsign=false','-c','core.hooksPath=disabled-hooks','commit','-qm',subject);
  }
  const js='shipping cost.js', py='grâce.py';
  const buggy={[js]:'const free = x => x > 50;', [py]:'def waived(d): return d < 7'};
  commit('Fix initial setup',buggy);
  commit('FIX: include minimum total',{[js]:'const free = x => x >= 50;'});
  commit('Corrected grâce period',{[py]:'def waived(d): return d <= 7'});
  commit('prefix rename',{'notes.md':'No logic'});
  commit('Proposed checkout refactor',buggy);
  const review=inspect(dir,'HEAD~1','HEAD');
  const paths=['missing.py',py,'notes.md','unused.js',js];
  const rust=scanHistory(dir,review.start,paths,'rust');
  assert.deepEqual(rust.results,scanHistory(dir,review.start,paths,'js').results);
  assert.deepEqual(rust.results.map(list=>list.length),[0,1,0,0,1]);
  assert.equal(rust.results[1][0].subject,'Corrected grâce period');
  const jsEvidence=generate(dir,review,'js');
  const evidence=generate(dir,review,'rust');
  assert.equal(evidence.engine,'rust');
  assert.equal(jsEvidence.engine,'js');
  assert.deepEqual(evidence,{...jsEvidence,engine:'rust'});
  assert.deepEqual(compare(review,evidence).map(c=>c.status),['Regression','Regression']);
});
