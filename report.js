import {compare} from './review.js';

const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;');
const short = sha => esc(sha.slice(0,8));
const mark = value => value === null ? 'Missing' : value ? 'Pass' : 'Fail';

export function render(r,evidence,source) {
  const checks = compare(r,evidence);
  const regressions = checks.filter(c=>c.status==='Regression').length;
  const verdict = regressions ? regressions+' new failure'+(regressions===1?'':'s')
    : !checks.length ? 'Unverified' : checks.some(c=>c.status==='Incomplete') ?
    'Incomplete evidence' : 'No new failures in supplied checks';
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>ProofLayer · ${esc(r.repo)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f5f8;color:#172438;font:15px/1.55 system-ui}
main,nav{max-width:1120px;margin:auto;padding:0 4%}header{background:#112138;color:white}
nav,.row{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
nav{min-height:68px}nav b{letter-spacing:-.8px;font-size:21px}nav b:before{content:'◈';color:#74edd0;margin-right:9px}
h1{font-size:clamp(26px,4vw,39px);letter-spacing:-1.3px;line-height:1.2;margin:10px 0}
h2{font-size:20px;margin:30px 0 10px}small,code,pre,label{font:13px/1.65 Consolas,monospace}
label{display:block;color:#526584;letter-spacing:1.3px;margin-top:36px}
small,p{color:#53627a}p{margin:5px 0}a{color:#2359a9}
section,details{border:1px solid #dbe1ea;border-radius:12px;background:white;margin:12px 0;overflow:hidden}
.row,summary,article{padding:16px 20px}.row+.row{border-top:1px solid #e6ebf1}
strong{background:#edf1fa;color:#35547c;border-radius:6px;padding:5px 10px;font-size:14px}
.bad{background:#ffebe6;color:#a1321d}.good{background:#dbf7ef;color:#08654e}
summary{cursor:pointer;font-weight:600;overflow-wrap:anywhere}summary:hover{background:#edf1fa}
pre{background:#132238;color:#dae4ee;margin:0;padding:16px 0;overflow:auto}
pre span{display:block;padding:0 18px;min-width:max-content}.add{background:#144438;color:#9cf5cb}.del{background:#522d3a;color:#ffc5bb}
article div{border-left:2px solid #ced8ec;padding:0 16px 16px;overflow-wrap:anywhere}
article div:last-child{padding-bottom:0}article b{display:block}footer{padding:28px 0 60px;overflow-wrap:anywhere}
</style><header><nav><b>ProofLayer</b> ${esc(r.repo)}</nav></header>
<main><label>CHANGE REVIEW &nbsp; / &nbsp; ${short(r.start)} → ${short(r.tip)}</label>
<h1>${esc(r.title)}</h1>
<div class="row" style="padding:12px 0"><strong class="${regressions?'bad':''}">${verdict}</strong>
<span>${r.files.length} changed files &nbsp; · &nbsp; ${checks.length} checks &nbsp; · &nbsp; AI involvement unknown</span></div>
<h2>Behavior checks</h2><p>${esc(source)}</p>
<section>${checks.map(c=>`<div class="row"><div><b>${esc(c.name)}</b>
<p>${esc(c.detail)}</p>${c.file?`<a href="#f${r.files.findIndex(f=>f.path===c.file)}">${esc(c.file)} ↓</a>`:''}</div>
<code>${mark(c.before)} → ${mark(c.after)}</code>
<strong class="${c.after===false?'bad':c.status==='Incomplete'?'':'good'}">${c.status}</strong></div>`).join('')||'<div class="row">No paired test results available.</div>'}</section>
<h2>Chronicle</h2><p>Expand a file to inspect its patch and up to eight earlier commits.</p>
${r.files.map((f,i)=>`<details id="f${i}" ${i===0?'open':''}><summary>${esc(f.path)}</summary>
<pre>${f.patch.split('\n').map(line=>`<span class="${line.startsWith('+')?'add':line.startsWith('-')?'del':''}">${esc(line)}</span>`).join('')}</pre>
<article>${f.history.map(h=>`<div><small>${esc(h.date)} · ${esc(h.sha)}</small><b>${esc(h.subject)}</b></div>`).join('')||'No earlier commits at this path.'}</article></details>`).join('')||'<p>No file changes.</p>'}
<footer><small>Target &nbsp;${esc(r.target)}<br>Base &nbsp;&nbsp;&nbsp;${esc(r.start)}<br>Head &nbsp;&nbsp;&nbsp;${esc(r.tip)}</small></footer></main></html>`;
}
