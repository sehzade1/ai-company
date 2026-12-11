'use strict';

function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  const isDigit = (c) => c >= '0' && c <= '9';
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (isDigit(c) || c === '.') {
      let j = i;
      while (j < n && isDigit(src[j])) j++;
      if (j < n && src[j] === '.') {
        j++;
        const k = j;
        while (j < n && isDigit(src[j])) j++;
        if (j === k) throw new SyntaxError('Invalid number literal');
        if (j < n && src[j] === '.') throw new SyntaxError('Invalid number literal');
      }
      toks.push({ t: 'num', v: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { toks.push({ t: '//' }); i += 2; continue; }
    if ('+-*/%^(),'.includes(c)) { toks.push({ t: c }); i++; continue; }
    throw new SyntaxError('Unexpected character: ' + c);
  }
  toks.push({ t: 'eof' });
  return toks;
}

function parse(toks) {
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];

  function expr() {
    let left = mul();
    while (peek().t === '+' || peek().t === '-') {
      const op = next().t;
      left = { k: 'bin', op, l: left, r: mul() };
    }
    return left;
  }
  function mul() {
    let left = unary();
    for (;;) {
      const t = peek().t;
      if (t === '*' || t === '/' || t === '//' || t === '%') {
        next();
        left = { k: 'bin', op: t, l: left, r: unary() };
      } else break;
    }
    return left;
  }
  function unary() {
    const t = peek().t;
    if (t === '-' || t === '+') {
      next();
      return { k: 'un', op: t, e: unary() };
    }
    return power();
  }
  function power() {
    const base = primary();
    if (peek().t === '^') {
      next();
      return { k: 'bin', op: '^', l: base, r: unary() };
    }
    return base;
  }
  function primary() {
    const tok = next();
    if (tok.t === 'num') return { k: 'num', v: tok.v };
    if (tok.t === 'id') {
      if (peek().t === '(') {
        next();
        const args = [];
        for (;;) {
          args.push(expr());
          const s = next();
          if (s.t === ',') continue;
          if (s.t === ')') break;
          throw new SyntaxError('Expected , or )');
        }
        return { k: 'call', name: tok.v, args };
      }
      return { k: 'var', name: tok.v };
    }
    if (tok.t === '(') {
      const e = expr();
      if (next().t !== ')') throw new SyntaxError('Expected )');
      return e;
    }
    throw new SyntaxError('Unexpected token ' + tok.t);
  }

  const ast = expr();
  if (peek().t !== 'eof') throw new SyntaxError('Unexpected token ' + peek().t);
  return ast;
}

function fin(r) {
  if (!Number.isFinite(r)) throw new RangeError('Result is not a finite number');
  return r;
}

function evalNode(node, vars) {
  switch (node.k) {
    case 'num': return fin(node.v);
    case 'var': {
      if (!Object.prototype.hasOwnProperty.call(vars, node.name)) throw new ReferenceError('Unknown variable: ' + node.name);
      const val = vars[node.name];
      if (typeof val !== 'number' || !Number.isFinite(val)) throw new TypeError('Variable is not a finite number: ' + node.name);
      return val;
    }
    case 'un': {
      const v = evalNode(node.e, vars);
      return node.op === '-' ? -v : v;
    }
    case 'bin': {
      const a = evalNode(node.l, vars);
      const b = evalNode(node.r, vars);
      switch (node.op) {
        case '+': return fin(a + b);
        case '-': return fin(a - b);
        case '*': return fin(a * b);
        case '/':
          if (b === 0) throw new RangeError('Division by zero');
          return fin(a / b);
        case '//':
          if (b === 0) throw new RangeError('Division by zero');
          return fin(Math.floor(a / b));
        case '%':
          if (b === 0) throw new RangeError('Division by zero');
          return fin(a % b);
        case '^': return fin(Math.pow(a, b));
      }
      throw new SyntaxError('bad op');
    }
    case 'call': {
      const name = node.name;
      if (name !== 'abs' && name !== 'sqrt' && name !== 'min' && name !== 'max') {
        throw new ReferenceError('Unknown function: ' + name);
      }
      if ((name === 'abs' || name === 'sqrt') && node.args.length !== 1) {
        throw new TypeError(name + ' takes exactly one argument');
      }
      const args = node.args.map((a) => evalNode(a, vars));
      switch (name) {
        case 'abs': return fin(Math.abs(args[0]));
        case 'sqrt': return fin(Math.sqrt(args[0]));
        case 'min': return fin(Math.min(...args));
        case 'max': return fin(Math.max(...args));
      }
    }
  }
  throw new SyntaxError('bad node');
}

function evaluate(expr, vars = {}) {
  if (typeof expr !== 'string') throw new TypeError('expr must be a string');
  const ast = parse(tokenize(expr));
  const r = evalNode(ast, vars == null ? {} : vars);
  return r === 0 ? 0 : r;
}

module.exports = { evaluate };
