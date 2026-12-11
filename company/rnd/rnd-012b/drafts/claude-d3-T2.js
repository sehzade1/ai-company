'use strict';

function isDigit(c) { return c !== undefined && c >= '0' && c <= '9'; }

function tokenize(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (isDigit(c) || (c === '.' && isDigit(src[i + 1]))) {
      let j = i;
      while (isDigit(src[j])) j++;
      if (src[j] === '.') {
        j++;
        if (!isDigit(src[j])) throw new SyntaxError('Invalid number literal');
        while (isDigit(src[j])) j++;
      }
      if (src[j] === '.') throw new SyntaxError('Invalid number literal');
      toks.push({ t: 'num', v: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c === '_') {
      let j = i + 1;
      while (j < src.length) {
        const d = src[j];
        if ((d >= 'A' && d <= 'Z') || (d >= 'a' && d <= 'z') || d === '_' || isDigit(d)) j++;
        else break;
      }
      toks.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { toks.push({ t: 'op', v: '//' }); i += 2; continue; }
    if ('+-*/%^(),'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new SyntaxError('Unexpected character ' + JSON.stringify(c));
  }
  return toks;
}

function parse(toks) {
  let pos = 0;
  const peekOp = (v) => pos < toks.length && toks[pos].t === 'op' && toks[pos].v === v;

  function parseExpr() {
    let l = parseTerm();
    while (peekOp('+') || peekOp('-')) {
      const op = toks[pos++].v;
      const r = parseTerm();
      l = { t: 'bin', op, l, r };
    }
    return l;
  }
  function parseTerm() {
    let l = parseUnary();
    while (peekOp('*') || peekOp('/') || peekOp('//') || peekOp('%')) {
      const op = toks[pos++].v;
      const r = parseUnary();
      l = { t: 'bin', op, l, r };
    }
    return l;
  }
  function parseUnary() {
    if (peekOp('-') || peekOp('+')) {
      const op = toks[pos++].v;
      return { t: 'un', op, e: parseUnary() };
    }
    return parsePower();
  }
  function parsePower() {
    const base = parsePrimary();
    if (peekOp('^')) {
      pos++;
      const exp = parseUnary();
      return { t: 'bin', op: '^', l: base, r: exp };
    }
    return base;
  }
  function parsePrimary() {
    if (pos >= toks.length) throw new SyntaxError('Unexpected end of input');
    const tk = toks[pos];
    if (tk.t === 'num') { pos++; return { t: 'num', v: tk.v }; }
    if (tk.t === 'id') {
      pos++;
      if (peekOp('(')) {
        pos++;
        if (peekOp(')')) throw new SyntaxError('Empty argument list');
        const args = [];
        for (;;) {
          args.push(parseExpr());
          if (peekOp(',')) { pos++; continue; }
          if (peekOp(')')) { pos++; break; }
          throw new SyntaxError('Expected , or )');
        }
        return { t: 'call', name: tk.v, args };
      }
      return { t: 'var', name: tk.v };
    }
    if (tk.v === '(') {
      pos++;
      const e = parseExpr();
      if (!peekOp(')')) throw new SyntaxError('Expected )');
      pos++;
      return e;
    }
    throw new SyntaxError('Unexpected token ' + tk.v);
  }

  const ast = parseExpr();
  if (pos < toks.length) throw new SyntaxError('Unexpected token ' + toks[pos].v);
  return ast;
}

function checkFinite(r) {
  if (!Number.isFinite(r)) throw new RangeError('Result is not a finite number');
  return r;
}

function evalNode(n, vars) {
  switch (n.t) {
    case 'num':
      return checkFinite(n.v);
    case 'var': {
      if (!Object.prototype.hasOwnProperty.call(vars, n.name)) {
        throw new ReferenceError('Unknown variable ' + n.name);
      }
      const v = vars[n.name];
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        throw new TypeError('Variable ' + n.name + ' is not a finite number');
      }
      return v;
    }
    case 'un': {
      const v = evalNode(n.e, vars);
      return n.op === '-' ? -v : v;
    }
    case 'bin': {
      const a = evalNode(n.l, vars);
      const b = evalNode(n.r, vars);
      let r;
      switch (n.op) {
        case '+': r = a + b; break;
        case '-': r = a - b; break;
        case '*': r = a * b; break;
        case '/':
          if (b === 0) throw new RangeError('Division by zero');
          r = a / b; break;
        case '//':
          if (b === 0) throw new RangeError('Division by zero');
          r = Math.floor(a / b); break;
        case '%':
          if (b === 0) throw new RangeError('Division by zero');
          r = a % b; break;
        case '^': r = Math.pow(a, b); break;
      }
      return checkFinite(r);
    }
    case 'call': {
      const name = n.name;
      if (name !== 'abs' && name !== 'sqrt' && name !== 'min' && name !== 'max') {
        throw new ReferenceError('Unknown function ' + name);
      }
      const args = n.args.map(a => evalNode(a, vars));
      let r;
      if (name === 'abs' || name === 'sqrt') {
        if (args.length !== 1) throw new TypeError(name + ' takes exactly one argument');
        r = name === 'abs' ? Math.abs(args[0]) : Math.sqrt(args[0]);
      } else {
        r = name === 'min' ? Math.min(...args) : Math.max(...args);
      }
      return checkFinite(r);
    }
  }
  throw new Error('bad node');
}

function evaluate(expr, vars = {}) {
  if (typeof expr !== 'string') throw new TypeError('expr must be a string');
  if (vars === null || vars === undefined) vars = {};
  const toks = tokenize(expr);
  if (toks.length === 0) throw new SyntaxError('Empty expression');
  const ast = parse(toks);
  const r = evalNode(ast, vars);
  return r === 0 ? 0 : r;
}

module.exports = { evaluate };
