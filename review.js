import { execFileSync } from 'node:child_process';
import { basename, resolve } from 'node:path';

export function git(repo, ...args) {
  return execFileSync('git', ['--literal-pathspecs', '-C', repo, ...args], {
    encoding: 'utf8', maxBuffer: 16 * 1024 ** 2, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
}

// Batch responses are length-prefixed in bytes, not JavaScript characters.
export function readSnapshots(repo,file,revisions,notes) {
  if (/[\r\n]/.test(file)) throw Error('Cannot batch paths containing line breaks.');
  const input=revisions.map(sha=>sha+':'+file+'\n').join('');
  const data=execFileSync('git',['-C',repo,'cat-file','--batch'],{
    input,maxBuffer:16*1024**2,windowsHide:true,stdio:['pipe','pipe','pipe']
  });
  const sources={};
  let offset=0;
  for (const sha of revisions) {
    const end=data.indexOf(10,offset);
    if (end<0) throw Error('Truncated Git batch header.');
    const header=data.toString('utf8',offset,end);
    offset=end+1;
    const label=file+' @ '+sha.slice(0,8);
    if (header.endsWith(' missing')) {
      notes.push(label+': missing source.');
      continue;
    }
    const match=/^[0-9a-f]+ blob (\d+)$/.exec(header);
    if (!match) throw Error('Expected a Git blob for '+label);
    const limit=offset+Number(match[1]);
    if (data[limit]!==10) throw Error('Truncated Git batch body.');
    const source=data.toString('utf8',offset,limit);
    if (source.length>256000) notes.push(label+': source too large.');
    else sources[sha]=source;
    offset=limit+1;
  }
  return sources;
}

export function inspect(repo, base, head) {
  const run = (...args) => git(repo, ...args).trimEnd();
  const commit = ref => run('rev-parse', '--verify', '--end-of-options', ref + '^{commit}');
  const target = commit(base), tip = commit(head);
  const start = run('merge-base', target, tip);
  const diff = ['diff','--no-ext-diff','--no-textconv','--no-renames','--no-color'];
  const paths = git(repo, ...diff, '--name-only', '-z', start, tip, '--').split('\0').slice(0,-1);
  if (paths.length > 100) throw Error('Select a smaller change (100 files maximum).');
  const files = paths.map(path => {
    const patch = run(...diff, start, tip, '--', path);
    const history = run('log','-8','--format=%H%x09%cs%x09%s',start,'--',path)
      .split('\n').filter(Boolean).map(line => {
        const [sha,date,...subject] = line.split('\t');
        return {sha,date,subject:subject.join(' ')};
      });
    return {path,patch,history};
  });
  return {repo:basename(resolve(repo)), target, start, tip,
    title:run('log','-1','--format=%s',tip), files};
}

// A missing observation is never evidence of success.
export function compare(review, evidence) {
  if (!evidence) return [];
  if (evidence.base !== review.start || evidence.head !== review.tip)
    throw Error('Evidence revisions do not match the merge base and head.');
  if (!Array.isArray(evidence.checks)) throw Error('Expected an array of checks.');
  const names = new Set();
  return evidence.checks.map(({name,before,after,file,detail=''}) => {
    if (typeof name !== 'string' || !name.trim() || names.has(name) ||
        ![before,after].every(v => [true,false,null].includes(v)) ||
        typeof detail !== 'string' || (file !== undefined && !review.files.some(f=>f.path===file)))
      throw Error('Invalid or duplicate check: ' + name);
    names.add(name);
    const status = before === null || after === null ? 'Incomplete'
      : before ? (after ? 'Passed' : 'Regression') : (after ? 'Fixed' : 'Existing failure');
    return {name,before,after,file,detail,status};
  });
}
