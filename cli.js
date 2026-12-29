import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {demo} from './demo.js';
import {inspect} from './review.js';
import {render} from './report.js';
import {generate,describe} from './regress.js';
import {compare,summarize} from './review.js';

try {
  const args=process.argv.slice(2);
  const ci=args.at(-1)==='--ci';
  if(ci) args.pop();
  const [mode,repo,base,head,path] = args;
  if(ci && mode==='review') throw Error('Use --ci with regress or demo to run independent checks.');
  let result,source;
  if (mode==='demo') {
    result=demo(repo);
    source='Built-in demo · '+describe(result.evidence);
  } else if (mode==='regress' && repo && base && head && !path) {
    const review=inspect(repo,base,head);
    result={review,evidence:generate(repo,review)};
    source=describe(result.evidence);
  } else if (mode==='review' && repo && base && head) {
    result={review:inspect(repo,base,head),evidence:path?JSON.parse(readFileSync(path,'utf8')):undefined};
    source=path?'Imported observations · Results supplied by caller, not independently verified.':'History only · No project code executed.';
  } else throw Error('Use demo [python], regress <repo> <base> <head> or review <repo> <base> <head> [evidence.json]');
  const html=render(result.review,result.evidence,source);
  mkdirSync('reports',{recursive:true});
  const output=resolve('reports',mode+'-'+result.review.tip.slice(0,10)+'-'+Date.now()+'.html');
  writeFileSync(output,html,{flag:'wx'});
  if (mode!=='review') {
    const rows=compare(result.review,result.evidence);
    const summary=summarize(result.review,result.evidence,rows);
    result.evidence.summary=summary;
    if(ci) process.exitCode=summary.exitCode;
    console.log(summary.verdict+' · '+rows.length+' checks · '+summary.uncovered.length+' files without checks');
    const json=output.replace(/\.html$/,'.json');
    writeFileSync(json,JSON.stringify(result.evidence,null,2)+'\n',{flag:'wx'});
    console.log(source);
    for (const c of rows)
      console.log(c.status, c.name, c.detail);
    console.log(json);
  }
  console.log(output);
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
