import {git,readSnapshots} from './review.js';
import {functions,observe} from './expressions.js';
import {pythonSnapshots} from './python.js';

const fixPattern=/\b(fix(?:es|ed|ing)?|bugfix|hotfix|regression|correct(?:ed|s)?)\b/i;
const display=result=>result?JSON.stringify(result.value):'unavailable';

export function generate(repo,review) {
  const {start:base,tip:head}=review;
  const checks=[], notes=[], seen=new Set();
  const files=review.files.filter(f=>/\.(m?js|py)$/i.test(f.path));
  if (files.length!==review.files.length) notes.push('Only .js, .mjs and .py changes are inspected.');
  if (files.length>12) notes.push('Stopped after the first 12 supported files.');
  let candidates=0;
  for (const {path:file} of files.slice(0,12)) {
    const history=git(repo,'log','-50','--no-merges','--format=%H%x09%P%x09%s',base,'--',file);
    const fixes=history.trimEnd().split('\n').map(line=>line.split('\t'))
      .filter(([,parent,...subject])=>parent && fixPattern.test(subject.join(' ')));
    if (fixes.length>6) notes.push(file+': inspected the six most recent matching fixes.');
    const selected=fixes.slice(0,6);
    if (!selected.length) continue;
    const revisions=[...new Set([base,head,...selected.flatMap(([fix,parent])=>[fix,parent])])];
    let cache=new Map();
    try {
      const sources=readSnapshots(repo,file,revisions,notes);
      if (/\.py$/i.test(file)) cache=pythonSnapshots(sources,notes,file);
      else {
        for (const [sha,source] of Object.entries(sources)) {
          try { cache.set(sha,functions(source)); }
          catch { notes.push(file+' @ '+sha.slice(0,8)+': JavaScript parse error.'); }
        }
      }
    } catch (error) { notes.push(file+': '+error.message); continue; }
    const snapshot=sha=>cache.get(sha) ?? new Map();
    for (const [fix,parent,...message] of selected) {
      candidates++;
      const buggy=snapshot(parent), fixed=snapshot(fix);
      for (const [name,fn] of fixed) {
        const previous=buggy.get(name);
        if (!fn || !previous) continue;
        const inputs=new Set();
        for (const n of [...fn.thresholds,...previous.thresholds]) {
          for (const x of [n,n-1,n+1]) if (Number.isSafeInteger(x)) inputs.add(x);
        }
        for (const input of inputs) {
          const broken=observe(previous,input), corrected=observe(fn,input);
          if (!broken || !corrected || broken.value===corrected.value) continue;
          // Use only the newest historical expectation for each input.
          const key=JSON.stringify([file,name,input]);
          if (seen.has(key)) continue;
          seen.add(key);
          const old=observe(snapshot(base).get(name),input);
          const next=observe(snapshot(head).get(name),input);
          const matches=result=>result ? result.value===corrected.value : null;
          checks.push({
            name:file+' · '+name+'('+input+')', file,
            before:matches(old), after:matches(next),
            detail:'Expected '+display(corrected)+' · Base '+display(old)+' · Head '+display(next)+
              ' · Historical bug returned '+display(broken)+' · '+fix.slice(0,8)+' '+message.join(' '),
            test:{function:name,input,expected:corrected.value},
            history:{parent,fix,subject:message.join(' '),buggy:broken.value},
            observations:{base:old,head:next}
          });
          if (checks.length===200) {
            notes.push('Stopped at 200 checks.');
            return {base,head,checks,candidates,notes};
          }
        }
      }
    }
  }
  if (!checks.length) notes.push('No supported input distinguished a historical bug from its fix.');
  return {base,head,checks,candidates,notes};
}

export function describe(evidence) {
  return 'Historical replay · '+evidence.candidates+' candidate fixes inspected. '+
    'Interpreted functions only. Historical expectations require review. '+evidence.notes.join(' ');
}
