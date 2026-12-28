import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {demo} from './demo.js';
import {inspect} from './review.js';
import {render} from './report.js';

try {
  const [mode,repo,base,head,path] = process.argv.slice(2);
  let result,source;
  if (mode==='demo') {
    result=demo();
    source='Built-in demo · Same three shipping checks executed on both revisions.';
  } else if (mode==='review' && repo && base && head) {
    result={review:inspect(repo,base,head),evidence:path?JSON.parse(readFileSync(path,'utf8')):undefined};
    source=path?'Imported observations · Results supplied by caller, not independently verified.':'History only · No project code executed.';
  } else throw Error('Use demo or review <repo> <base> <head> [evidence.json]');
  const html=render(result.review,result.evidence,source);
  mkdirSync('reports',{recursive:true});
  const output=resolve('reports',mode+'-'+result.review.tip.slice(0,10)+'-'+Date.now()+'.html');
  writeFileSync(output,html,{flag:'wx'});
  console.log(output);
} catch (error) {
  console.error(error.message);
  process.exitCode=1;
}
