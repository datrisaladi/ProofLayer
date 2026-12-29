import {parse} from 'acorn';

// Interpret a small pure subset. Never import or evaluate repository source.
function unsupported() { throw Error('Unsupported expression or statement'); }

const operators = new Map([
  ['>', (a,b)=>a>b], ['>=', (a,b)=>a>=b], ['<', (a,b)=>a<b], ['<=', (a,b)=>a<=b],
  ['===', (a,b)=>a===b], ['!==', (a,b)=>a!==b],
  ['+', (a,b)=>a+b], ['-', (a,b)=>a-b], ['*', (a,b)=>a*b], ['/', (a,b)=>a/b]
]);

function constant(node) {
  if (node.type==='Literal' && typeof node.value==='number') return node.value;
  if (node.type==='UnaryExpression' && node.operator==='-' &&
      node.argument.type==='Literal' && typeof node.argument.value==='number')
    return -node.argument.value;
}

function compile(fn) {
  if (fn.async || fn.generator || fn.params.length!==1 || fn.params[0].type!=='Identifier') unsupported();
  const param=fn.params[0].name;
  const values=new Map([[param, input=>input]]);
  const thresholds=new Set();
  const inputs=new Set();
  function addLiteral(node) {
    const n=constant(node);
    if (Number.isSafeInteger(n)) { thresholds.add(n); return n; }
    if (node.type!=='Literal') unsupported();
    const v=node.value;
    if (typeof v==='boolean') { inputs.add(true); inputs.add(false); }
    else if (v===null || (typeof v==='string' && v.length<=512)) inputs.add(v);
    else unsupported();
    return v;
  }

  function expression(node) {
    const n=constant(node);
    if (Number.isFinite(n)) return ()=>n;
    if (node.type==='Literal' && (node.value===null || ['string','boolean'].includes(typeof node.value)))
      return ()=>node.value;
    if (node.type==='UnaryExpression' && node.operator==='!') {
      const arg=expression(node.argument);
      return x=>!arg(x);
    }
    if (node.type==='LogicalExpression') {
      const a=expression(node.left), b=expression(node.right);
      if(node.operator==='&&') return x=>a(x)&&b(x);
      if(node.operator==='||') return x=>a(x)||b(x);
      return x=>a(x)??b(x);
    }
    // Model literal membership only. Never dispatch a call from parsed code.
    if (node.type==='CallExpression' && node.callee.type==='MemberExpression' &&
        !node.callee.computed && node.callee.property.name==='includes' &&
        node.callee.object.type==='ArrayExpression' && node.arguments.length===1 &&
        node.arguments[0].type==='Identifier' && node.arguments[0].name===param) {
      const list=new Set(node.callee.object.elements.map(addLiteral));
      return x=>list.has(x);
    }
    if (node.type==='Identifier' && values.has(node.name)) return values.get(node.name);
    if (node.type==='ConditionalExpression') {
      const test=expression(node.test), yes=expression(node.consequent), no=expression(node.alternate);
      return x=>test(x)?yes(x):no(x);
    }
    if (node.type==='BinaryExpression' && operators.has(node.operator)) {
      const {left,right,operator}=node;
      if (['>','>=','<','<=','===','!=='].includes(operator)) {
        for (const [arg,limit] of [[left,right],[right,left]]) {
          const threshold=constant(limit);
          if (arg.type!=='Identifier' || arg.name!==param) continue;
          if (Number.isSafeInteger(threshold)) thresholds.add(threshold);
          else if (['===','!=='].includes(operator) && limit.type==='Literal' && threshold===undefined)
            addLiteral(limit);
        }
      }
      const a=expression(left), b=expression(right), op=operators.get(operator);
      return x=>{
        const l=a(x), r=b(x);
        if (operator==='+' && (typeof l!=='number' || typeof r!=='number')) unsupported();
        return op(l,r);
      };
    }
    unsupported();
  }

  function statements(body) {
    const guards=[];
    for (const [i,s] of body.entries()) {
      if (s.type==='VariableDeclaration' && s.kind==='const') {
        for (const d of s.declarations) {
          if (d.id.type!=='Identifier') unsupported();
          values.set(d.id.name,expression(d.init));
        }
      } else if (s.type==='IfStatement' && !s.alternate) {
        const branch=s.consequent.type==='BlockStatement'?s.consequent.body:[s.consequent];
        if (branch.length!==1 || branch[0].type!=='ReturnStatement') unsupported();
        guards.push([expression(s.test),expression(branch[0].argument)]);
      } else if (s.type==='ReturnStatement' && i===body.length-1) {
        const fallback=expression(s.argument);
        return x=>{
          for (const [test,result] of guards) if (test(x)) return result(x);
          return fallback(x);
        };
      } else unsupported();
    }
    unsupported();
  }
  const run=fn.body.type==='BlockStatement'?statements(fn.body.body):expression(fn.body);
  if ([...inputs].some(v=>typeof v==='string')) inputs.add(inputs.has('')?'__other__':'');
  return {thresholds,inputs,run};
}

export function functions(source) {
  const result=new Map();
  if (source.length>256000) throw Error('Source exceeds 256 KB character limit');
  const tree=parse(source,{sourceType:'module',ecmaVersion:2024});
  for (const item of tree.body) {
    const node=item.type.startsWith('Export')?item.declaration:item;
    if (!node) continue;
    const entries=node.type==='FunctionDeclaration' && node.id ? [[node.id.name,node]]
      : node.type==='VariableDeclaration' && node.kind==='const'
        ? node.declarations.filter(d=>d.id.type==='Identifier' && d.init?.type==='ArrowFunctionExpression')
          .map(d=>[d.id.name,d.init]) : [];
    for (const [name,fn] of entries) {
      try { result.set(name,compile(fn)); }
      catch { result.set(name,null); }
    }
  }
  return result;
}

export function observe(fn,input) {
  try {
    const value=fn.run(input);
    if (value===null || typeof value==='string' || typeof value==='boolean' || Number.isFinite(value))
      return {value};
  } catch { /* Missing or unsupported behavior stays unknown. */ }
  return null;
}
