import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {git} from './review.js';

const fixPattern=/\b(fix(?:es|ed|ing)?|bugfix|hotfix|regression|correct(?:ed|s)?)\b/i;
const binary=fileURLToPath(new URL('./core/target/release/prooflayer-core'+
  (process.platform==='win32'?'.exe':''),import.meta.url));

function jsHistory(repo,base,paths) {
  return paths.map(file=>{
    const log=git(repo,'log','-50','--no-merges','--no-show-signature','--format=%H%x09%P%x09%s',base,'--',file);
    return log.split('\n').map(line=>line.split('\t'))
      .filter(([,parent,...subject])=>parent && fixPattern.test(subject.join(' ')))
      .map(([commit,parent,...subject])=>({commit,parent,subject:subject.join('\t')}));
  });
}

function rustHistory(repo,base,paths) {
  const output=execFileSync(binary,['scan',repo,base,...paths],{
    encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:16*1024**2
  });
  const result=JSON.parse(output);
  if (result.version!==1 || result.base!==base || result.files?.length!==paths.length)
    throw Error('ProofLayer Core returned a mismatched scan. Run npm run core:build.');
  const oid=new RegExp('^[a-f0-9]{'+base.length+'}$');
  return result.files.map(({path,fixes},i)=>{
    if (path!==paths[i] || !Array.isArray(fixes) || fixes.some(f=>
      !oid.test(f.commit) || !oid.test(f.parent) || typeof f.subject!=='string'))
      throw Error('Invalid file history from ProofLayer Core.');
    return fixes;
  });
}

export function scanHistory(repo,base,paths,mode=process.env.PROOFLAYER_ENGINE || 'auto') {
  if (!['js','rust','auto'].includes(mode)) throw Error('PROOFLAYER_ENGINE must be js, rust or auto.');
  const rust=mode==='rust' || (mode==='auto' && existsSync(binary));
  if (rust && !existsSync(binary)) throw Error('ProofLayer Core missing. Run npm run core:build.');
  const results=paths.length ? (rust?rustHistory:jsHistory)(repo,base,paths) : [];
  return {engine:rust?'rust':'js',results};
}
