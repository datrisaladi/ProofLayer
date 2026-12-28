import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, inspect } from './review.js';
import { execFileSync } from 'node:child_process';

// Only these built-in sources are executed. No caller-supplied paths or code.
export function demo() {
  const dir = mkdtempSync(join(tmpdir(), 'prooflayer-'));
  try {
    const run = (...args) => git(dir, ...args);
    run('init','-q','--template=');
    const file = 'shipping.js';
    function save(body, message) {
      writeFileSync(join(dir,file), 'function shipping(total) {\n  '+body+'\n}\n');
      run('add',file);
      run('-c','user.name=ProofLayer Demo','-c','user.email=demo@example.invalid',
        '-c','commit.gpgsign=false','-c','core.hooksPath=disabled-hooks','commit','-qm',message);
    }
    save('return 5;', 'Introduce a flat $5 delivery fee');
    save('return total > 50 ? 0 : 5;', 'Offer free delivery on larger orders');
    save('return total >= 50 ? 0 : 5;', 'Fix #42: include orders exactly at the $50 threshold');
    save('const qualifies = total > 50;\n  return qualifies ? 0 : 5;', 'Refactor checkout eligibility');
    const review = inspect(dir,'HEAD~1','HEAD');
    review.repo = 'demo / checkout';
    const inputs = [49,50,51];
    function evaluate(sha) {
      const source = run('show',sha+':'+file);
      return JSON.parse(execFileSync(process.execPath,['--input-type=commonjs','-e',
        source+'console.log(JSON.stringify(['+inputs.join(',')+'].map(shipping)))'],
        {encoding:'utf8',timeout:5000,windowsHide:true}));
    }
    const old = evaluate(review.start), next = evaluate(review.tip);
    const checks = inputs.map((amount,i) => {
      const expected = [5,0,0][i];
      return {name:'Delivery fee on a $'+amount+' cart',file,
        before:old[i]===expected,after:next[i]===expected,
        detail:'Expected $'+expected+' · Base $'+old[i]+' · Head $'+next[i]};
    });
    return {review,evidence:{base:review.start,head:review.tip,checks}};
  } finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}
