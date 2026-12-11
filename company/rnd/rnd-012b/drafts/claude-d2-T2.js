'use strict';

function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  const isDigit = (c) => c >= '0' && c <= '9';
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if (isDigit(c) || (c === '.' && i + 1 < n && isDigit(src[i + 1]))) {
      let j = i;
      while (j < n && isDigit(src[j])) j++;
      if (j < n && src[j] === '.') {
        if (j + 1 < n && isDigit(src[j + 1])) {
          j++;
          while (j < n && isDigit(src[j])) j++;
        } else {
          throw new SyntaxError('Invalid number literal');
        }
      }
      toks.push({ t: 'num', v: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (c === '.') throw new SyntaxError('Invalid number literal');
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') { toks.push({ t: 'op', v: '//' }); i += 2; continue; }
    if ('+-*/%^(),'.indexOf(c) >= 0) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new SyntaxError('Unexpected character ' + JSON.stringify(c));
  }
  return toks;
}

function parse(toks) {
  let pos = 0;
  const peek = () => toks[pos];
  const isOp = (v) => pos < toks.length && toks[pos].t === 'op' && toks[pos].v === v;

  function parseAdd() {
    let left = parseMul();
    while (isOp('+') || isOp('-')) {
      const op = toks[pos++].v;
      const right = parseMul();
      left = { k: 'bin', op, l: left, r: right };
    }
    return left;
  }
  function parseMul() {
    let left = parseUnary();
    while (isOp('*') || isOp('/') || isOp('//') || isOp('%')) {
      const op = toks[pos++].v;
      const right = parseUnary();
      left = { k: 'bin', op, l: left, r: right };
    }
    return left;
  }
  function parseUnary() {
    if (isOp('-') || isOp('+')) {
      const op = toks[pos++].v;
      const x = parseUnary();
      return { k: 'un', op, x };
    }
    return parsePow();
  }
  function parsePow() {
    const base = parsePrimary();
    if (isOp('^')) {
      pos++;
      const exp = parseUnary();
      return { k: 'bin', op: '^', l: base, r: exp };
    }
    return base;
  }
  function parsePrimary() {
    const t = peek();
    if (!t) throw new SyntaxError('Unexpected end of input');
    if (t.t === 'num') { pos++; return { k: 'num', v: t.v }; }
    if (t.t === 'id') {
      pos++;
      if (isOp('(')) {
        pos++;
        const args = [];
        if (isOp(')')) throw new SyntaxError('Empty argument list');
        args.push(parseAdd());
        while (isOp(',')) {
          pos++;
          args.push(parseAdd());
        }
        if (!isOp(')')) throw new SyntaxError('Expected )');
        pos++;
        return { k: 'call', name: t.v, args };
      }
      return { k: 'var', name: t.v };
    }
    if (t.t === 'op' && t.v === '(') {
      pos++;
      const e = parseAdd();
      if (!isOp(')')) throw new SyntaxError('Expected )');
      pos++;
      return e;
    }
    throw new SyntaxError('Unexpected token ' + t.v);
  }

  const ast = parseAdd();
  if (pos < toks.length) throw new SyntaxError('Unexpected token ' + toks[pos].v);
  return ast;
}

function chk(x) {
  if (!Number.isFinite(x)) throw new RangeError('Result is not a finite number');
  return x;
}

function evalNode(node, vars) {
  switch (node.k) {
    case 'num': return chk(node.v);
    case 'var': {
      if (!Object.prototype.hasOwnProperty.call(vars, node.name)) {
        throw new ReferenceError('Unknown variable ' + node.name);
      }
      const v = vars[node.name];
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        throw new TypeError('Variable ' + node.name + ' is not a finite number');
      }
      return v;
    }
    case 'un': {
      const x = evalNode(node.x, vars);
      return node.op === '-' ? -x : x;
    }
    case 'bin': {
      const l = evalNode(node.l, vars);
      const r = evalNode(node.r, vars);
      switch (node.op) {
        case '+': return chk(l + r);
        case '-': return chk(l - r);
        case '*': return chk(l * r);
        case '/':
          if (r === 0) throw new RangeError('Division by zero');
          return chk(l / r);
        case '//':
          if (r === 0) throw new RangeError('Division by zero');
          return chk(Math.floor(l / r));
        case '%':
          if (r === 0) throw new RangeError('Division by zero');
          return chk(l % r);
        case '^': return chk(Math.pow(l, r));
      }
      throw new SyntaxError('bad operator');
    }
    case 'call': {
      const name = node.name;
      if (name !== 'abs' && name !== 'sqrt' && name !== 'min' && name !== 'max') {
        throw new ReferenceError('Unknown function ' + name);
      }
      const args = [];
      for (const a of node.args) args.push(evalNode(a, vars));
      if (name === 'abs' || name === 'sqrt') {
        if (args.length !== 1) throw new TypeError(name + ' takes exactly one argument');
        return chk(name === 'abs' ? Math.abs(args[0]) : Math.sqrt(args[0]));
      }
      return chk(name === 'min' ? Math.min(...args) : Math.max(...args));
    }
  }
  throw new SyntaxError('bad node');
}

function evaluate(expr, vars = {}) {
  if (typeof expr !== 'string') throw new TypeError('expr must be a string');
  if (vars === null || typeof vars !== 'object') vars = {};
  const toks = tokenize(expr);
  if (toks.length === 0) throw new SyntaxError('Empty expression');
  const ast = parse(toks);
  const r = evalNode(ast, vars);
  return r === 0 ? 0 : r;
}

module.exports = { evaluate };
