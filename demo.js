import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, inspect } from './review.js';
import { generate } from './regress.js';

// Build a disposable history and use the same generator as real reviews.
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
    return {review,evidence:generate(dir,review)};
  } finally {
    rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}
