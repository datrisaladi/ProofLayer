import test from 'node:test';
import assert from 'node:assert/strict';
import {demo} from './demo.js';
import {compare} from './review.js';
import {render} from './report.js';

const {review,evidence}=demo();
test('isolates the boundary regression and shows the old fix',()=>{
  assert.deepEqual(compare(review,evidence).map(c=>c.status),['Passed','Regression','Passed']);
  assert.match(review.files[0].history[0].subject,/Fix #42/);
  assert.match(render(review,evidence,'demo'),/Expected \$0 · Base \$0 · Head \$5/);
});
test('classifies existing failures, fixes and missing observations',()=>{
  const checks=[[false,false],[false,true],[true,null],[null,false]].map(([before,after],i)=>({before,after,name:String(i)}));
  assert.deepEqual(compare(review,{...evidence,checks}).map(c=>c.status),['Existing failure','Fixed','Incomplete','Incomplete']);
});
test('rejects mismatched commits',()=>{
  assert.throws(()=>compare(review,{...evidence,base:review.tip}),/revisions/);
});
test('rejects duplicate checks',()=>{
  assert.throws(()=>compare(review,{...evidence,checks:evidence.checks.concat(evidence.checks)}),/duplicate/);
});
test('escapes git text and reports missing evidence',()=>{
  const html=render({...review,title:'<script>alert(1)</script>'},undefined,'');
  assert.ok(!html.includes('<script>'));
  assert.match(html,/Unverified/);
});
