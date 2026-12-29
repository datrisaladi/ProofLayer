import {compare} from './review.js';

const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const short=sha=>esc(String(sha).slice(0,8));
const color=status=>({'Regression':'red','Passed':'green','Fixed':'green'}[status]??'amber');
const value=v=>esc(JSON.stringify(v));
const observation=o=>o && Object.hasOwn(o,'value')?value(o.value):'Unavailable';

export function render(r,evidence,source) {
  const checks=compare(r,evidence);
  const order=['Regression','Incomplete','Existing failure','Fixed','Passed'];
  const counts=order.map(status=>checks.filter(c=>c.status===status).length);
  const gaps=r.files.filter(f=>!checks.some(c=>c.file===f.path));
  const verdict=counts[0]?counts[0]+' new regression'+(counts[0]===1?'':'s')
    : !checks.length?'Unverified':counts[1]||gaps.length||evidence?.notes?.length?'Partial coverage'
    :counts[2]?'Existing failures':'No new failures in replayed checks';
  const trace=(c,i)=>{
    const {history:h,observations:o,test:t}=evidence.checks[i];
    const target=r.files.findIndex(f=>f.path===c.file);
    const steps=h&&o&&t?[
      ['Original bug',h.parent,value(h.buggy)],['Historical fix',h.fix,value(t.expected)],
      ['Review base',r.start,observation(o.base)],['Proposed',r.tip,observation(o.head)]
    ]:null;
    return `<article class="${color(c.status)}"><div class="line"><b>${esc(c.name)}</b><strong>${esc(c.status)}</strong></div>
      ${steps?`<p>${esc(h.subject)} · ${esc(h.path??c.file)}</p>
      <div class="steps">${steps.map(([label,sha,v])=>`<div>${label} <code>${short(sha)}</code><b>${v}</b></div>`).join('')}</div>`:''}
      <details ${steps?'':'open'}><summary>Evidence details</summary><p>${esc(c.detail)}</p>
      <p>Base: ${esc(c.before)} · Head: ${esc(c.after)}</p></details>
      ${target>=0?`<a href="#file${target}">Inspect ${esc(c.file)} ↓</a>`:''}</article>`;
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>ProofLayer · ${esc(r.repo)}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:#182338;font:15px/1.55 system-ui;overflow-wrap:anywhere}
main,nav{width:min(94%,1080px);margin:auto}header{background:#102338;color:white}
nav,.line{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
nav{padding:17px 0}nav b{font-size:21px;letter-spacing:-.8px}nav b:before{content:'◈';color:#6eedd2;margin-right:9px}
h1{margin:6px 0;font-size:clamp(24px,4vw,38px);line-height:1.2;letter-spacing:-1px}
h2{margin:30px 0 10px;font-size:21px}small,code,pre{font:13px/1.6 Consolas,monospace}
small,p,code{color:#506079}p{margin:9px 0}a,summary{color:#1455a0}summary{cursor:pointer}
article,.file,.stats{background:white;border:1px solid #dae1e9;border-radius:12px;margin:14px 0}
article{padding:18px;border-left:4px solid var(--ink)}.red{--ink:#a12926;--bg:#ffeae7}.green{--ink:#10614d;--bg:#dff6ef}.amber{--ink:#805212;--bg:#fff0cb}
strong{color:var(--ink);background:var(--bg);padding:4px 10px;border-radius:6px;font-size:14px}
.steps,.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:#e3e9ef;overflow:hidden;border-radius:9px;margin:14px 0}
.stats{grid-template-columns:repeat(5,1fr)}.steps div,.stats div{background:white;padding:13px;color:#506079;font-size:13px}
.steps div{background:#f4f7fa}.steps div:last-child{background:var(--bg)}.steps b,.stats b{display:block;font-size:20px;color:#142b44}
article details{margin:8px 0}.file>summary,.timeline{padding:16px}.file:target{outline:3px solid #468ada}
pre{background:#132238;color:#dee7f4;margin:0;padding:14px 0;overflow:auto}
pre span{display:block;padding:0 16px;min-width:max-content}.add{background:#144438;color:#9cf5cb}.del{background:#522d3a;color:#ffc5bb}
.timeline div{border-left:2px solid #cbd9ea;padding:5px 14px}footer{padding:25px 0 54px}
@media(max-width:690px){.steps,.stats{grid-template-columns:repeat(2,1fr)}}
</style><header id="top"><nav><b>ProofLayer</b> ${esc(r.repo)}</nav></header>
<main><p style="margin-top:32px"><code>${short(r.start)} → ${short(r.tip)} · ${r.files.length} files · ${checks.length} checks</code></p>
<div class="line"><h1>${esc(r.title)}</h1><strong class="${counts[0]?'red':verdict.startsWith('No new')?'green':'amber'}">${verdict}</strong></div>
<div class="stats">${order.map((label,i)=>`<div>${label}<b>${counts[i]}</b></div>`).join('')}</div>
<p>${esc(source)}</p>
${gaps.length?`<details open><summary>${gaps.length} files without checks</summary><p>${gaps.map(f=>esc(f.path)).join(' · ')}</p></details>`:''}
<h2>Behavior checks</h2>
${order.map(label=>checks.map((c,i)=>c.status===label?trace(c,i):'').join('')).join('')||'No paired results available.'}
<h2>Chronicle</h2>
${r.files.map((f,i)=>`<details class="file" id="file${i}" ${i===0?'open':''}><summary><b>${f.previousPath?esc(f.previousPath)+' → ':''}${esc(f.path)}</b></summary>
<pre>${f.patch.split('\n').map(line=>`<span class="${line.startsWith('+')?'add':line.startsWith('-')?'del':''}">${esc(line)}</span>`).join('')}</pre>
<div class="timeline">${f.history.map(h=>`<div><code>${esc(h.date)} · ${short(h.sha)}</code><br>${esc(h.subject)}</div>`).join('')||'No previous history.'}</div></details>`).join('')}
<footer><a href="#top">Back to overview ↑</a><br><small>Target ${esc(r.target)}<br>Base ${esc(r.start)}<br>Head ${esc(r.tip)}</small></footer></main></html>`;
}
