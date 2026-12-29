import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const helper=fileURLToPath(new URL('./python_replay.py',import.meta.url));

// One process per path, regardless of the number of historical snapshots.
// Only ProofLayer's own helper is run. Reviewed source travels as JSON on stdin.
export function pythonSnapshots(sources,notes,file) {
  const command=process.env.PROOFLAYER_PYTHON || (process.platform==='win32'?'python':'python3');
  const child=spawnSync(command,['-I','-S','-B',helper],{
    input:JSON.stringify(sources),encoding:'utf8',windowsHide:true,
    timeout:10000,maxBuffer:16*1024**2
  });
  if (child.error?.code==='ENOENT')
    throw Error('Python unavailable. Set PROOFLAYER_PYTHON to a Python 3.10+ executable.');
  if (child.error || child.status!==0)
    throw Error('Python replay failed: '+(child.error?.code || 'check Python 3.10+ and helper installation'));
  const {results,errors,error}=JSON.parse(child.stdout);
  if (error) throw Error(error);
  for (const [sha,message] of Object.entries(errors))
    notes.push(file+' @ '+sha.slice(0,8)+': '+message+'.');
  const snapshots=new Map();
  for (const [sha,entries] of Object.entries(results)) {
    const functions=new Map();
    for (const [name,{thresholds,inputs,values}] of Object.entries(entries)) {
      const observations=new Map(values);
      functions.set(name,{thresholds,inputs,run:input=>observations.get(input)});
    }
    snapshots.set(sha,functions);
  }
  return snapshots;
}
