'use strict';
function tokenize(s) {
  const toks = []; let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/[ \t\n\r]/.test(ch)) { i++; continue; }
    let m;
    if ((m = /^(\d+(\.\d+)?|\.\d+)/.exec(s.slice(i)))) {
      const next = s[i + m[0].length];
      if (next === '.') throw new SyntaxError('bad number');
      toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue;
    }
    if ((m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i)))) { toks.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    if (s.startsWith('//', i)) { toks.push({ t: 'op', v: '//' }); i += 2; continue; }
    if ('+-*/%^(),'.includes(ch)) { toks.push({ t: 'op', v: ch }); i++; continue; }
    throw new SyntaxError('bad char ' + ch);
  }
  return toks;
}
function parse(toks) {
  let p = 0;
  const peek = () => toks[p];
  const isOp = (v) => toks[p] && toks[p].t === 'op' && toks[p].v === v;
  function expr() {
    let l = term();
    while (isOp('+') || isOp('-')) { const op = toks[p++].v; l = { k: 'bin', op, l, r: term() }; }
    return l;
  }
  function term() {
    let l = unary();
    while (isOp('*') || isOp('/') || isOp('//') || isOp('%')) { const op = toks[p++].v; l = { k: 'bin', op, l, r: unary() }; }
    return l;
  }
  function unary() {
    if (isOp('-') || isOp('+')) { const op = toks[p++].v; return { k: 'un', op, a: unary() }; }
    return power();
  }
  function power() {
    const base = primary();
    if (isOp('^')) { p++; return { k: 'bin', op: '^', l: base, r: unary() }; }
    return base;
  }
  function primary() {
    const t = peek();
    if (!t) throw new SyntaxError('unexpected end');
    if (t.t === 'num') { p++; return { k: 'num', v: t.v }; }
    if (t.t === 'id') {
      p++;
      if (isOp('(')) {
        p++;
        const args = [];
        if (isOp(')')) throw new SyntaxError('empty args');
        for (;;) {
          args.push(expr());
          if (isOp(',')) { p++; continue; }
          break;
        }
        if (!isOp(')')) throw new SyntaxError('expected )');
        p++;
        return { k: 'call', name: t.v, args };
      }
      return { k: 'var', name: t.v };
    }
    if (isOp('(')) {
      p++;
      const e = expr();
      if (!isOp(')')) throw new SyntaxError('expected )');
      p++;
      return e;
    }
    throw new SyntaxError('unexpected ' + t.v);
  }
  const e = expr();
  if (p < toks.length) throw new SyntaxError('unexpected ' + toks[p].v);
  return e;
}
const chk = (x) => { if (!Number.isFinite(x)) throw new RangeError('not finite'); return x; };
function ev(n, vars) {
  switch (n.k) {
    case 'num': return n.v;
    case 'var':
      if (!Object.prototype.hasOwnProperty.call(vars, n.name)) throw new ReferenceError(n.name);
      if (typeof vars[n.name] !== 'number' || !Number.isFinite(vars[n.name])) throw new TypeError(n.name);
      return vars[n.name];
    case 'un': { const a = ev(n.a, vars); return n.op === '-' ? -a : a; }
    case 'call': {
      if (!['abs', 'sqrt', 'min', 'max'].includes(n.name)) throw new ReferenceError(n.name);
      if ((n.name === 'abs' || n.name === 'sqrt') && n.args.length !== 1) throw new TypeError('arity');
      const a = n.args.map(x => ev(x, vars));
      if (n.name === 'abs') return chk(Math.abs(a[0]));
      if (n.name === 'sqrt') return chk(Math.sqrt(a[0]));
      return chk(Math[n.name](...a));
    }
    case 'bin': {
      const a = ev(n.l, vars), b = ev(n.r, vars);
      switch (n.op) {
        case '+': return chk(a + b);
        case '-': return chk(a - b);
        case '*': return chk(a * b);
        case '/': if (b === 0) throw new RangeError('div0'); return chk(a / b);
        case '//': if (b === 0) throw new RangeError('div0'); return chk(Math.floor(a / b));
        case '%': if (b === 0) throw new RangeError('div0'); return chk(a % b);
        case '^': return chk(Math.pow(a, b));
      }
    }
  }
}
function evaluate(expr, vars = {}) {
  if (typeof expr !== 'string') throw new TypeError('expr must be a string');
  const ast = parse(tokenize(expr));
  const r = ev(ast, vars);
  return r === 0 ? 0 : r;
}
module.exports = { evaluate };
