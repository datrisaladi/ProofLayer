import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, inspect } from './review.js';
import { generate } from './regress.js';

// Build a disposable history and use the same generator as real reviews.
export function demo(language='js') {
  if (!['js','python'].includes(language)) throw Error('Use demo or demo python');
  const python=language==='python';
  const dir = mkdtempSync(join(tmpdir(), 'prooflayer-'));
  try {
    const run = (...args) => git(dir, ...args);
    run('init','-q','--template=');
    const file = python?'fees.py':'shipping.js';
    function save(body, message) {
      const source=python?'def late_fee(days: int) -> int:\n    '+body+'\n'
        :'function shipping(total) {\n  '+body+'\n}\n';
      writeFileSync(join(dir,file),source);
      run('add',file);
      run('-c','user.name=ProofLayer Demo','-c','user.email=demo@example.invalid',
        '-c','commit.gpgsign=false','-c','core.hooksPath=disabled-hooks','commit','-qm',message);
    }
    if (python) {
      save('return 0 if days < 7 else 20','Add a grace period');
      save('return 0 if days <= 7 else 20','Fix #18: include the seventh day in the grace period');
      save('if days <= 7:\n        return 0\n    return 20','Expand fee calculation for readability');
      save('overdue = days >= 7\n    return 20 if overdue else 0','Refactor overdue check');
    } else {
      save('return 5;', 'Introduce a flat $5 delivery fee');
      save('return total > 50 ? 0 : 5;', 'Offer free delivery on larger orders');
      save('return total >= 50 ? 0 : 5;', 'Fix #42: include orders exactly at the $50 threshold');
      save('const qualifies = total > 50;\n  return qualifies ? 0 : 5;', 'Refactor checkout eligibility');
    }
    const review = inspect(dir,'HEAD~1','HEAD');
    review.repo = python?'demo / billing (Python)':'demo / checkout';
    return {review,evidence:generate(dir,review)};
  } finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}
