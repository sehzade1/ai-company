'use strict';

const BUILTINS = Object.assign(Object.create(null), {
  abs(args) {
    if (args.length !== 1) {
      throw new TypeError(`abs() takes 1 argument, got ${args.length}`);
    }
    return Math.abs(args[0]);
  },
  sqrt(args) {
    if (args.length !== 1) {
      throw new TypeError(`sqrt() takes 1 argument, got ${args.length}`);
    }
    const res = Math.sqrt(args[0]);
    if (!Number.isFinite(res)) {
      throw new RangeError('sqrt() result is not finite');
    }
    return res;
  },
  min(args) {
    let res = args[0];
    for (let i = 1; i < args.length; i++) {
      if (args[i] < res) {
        res = args[i];
      }
    }
    return res;
  },
  max(args) {
    let res = args[0];
    for (let i = 1; i < args.length; i++) {
      if (args[i] > res) {
        res = args[i];
      }
    }
    return res;
  },
});

function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

function isIdentStart(ch) {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_';
}

function isIdentPart(ch) {
  return isIdentStart(ch) || isDigit(ch);
}

function tokenize(expr) {
  const tokens = [];
  const len = expr.length;
  let i = 0;

  while (i < len) {
    const ch = expr[i];

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }

    if (isDigit(ch) || ch === '.') {
      const start = i;
      if (ch === '.') {
        i++;
        if (i >= len || !isDigit(expr[i])) {
          throw new SyntaxError(`Invalid number literal at position ${start}`);
        }
        while (i < len && isDigit(expr[i])) {
          i++;
        }
        if (i < len && expr[i] === '.') {
          throw new SyntaxError(`Invalid number literal at position ${start}`);
        }
      } else {
        while (i < len && isDigit(expr[i])) {
          i++;
        }
        if (i < len && expr[i] === '.') {
          i++;
          if (i >= len || !isDigit(expr[i])) {
            throw new SyntaxError(`Invalid number literal at position ${start}`);
          }
          while (i < len && isDigit(expr[i])) {
            i++;
          }
          if (i < len && expr[i] === '.') {
            throw new SyntaxError(`Invalid number literal at position ${start}`);
          }
        }
      }
      tokens.push({ type: 'number', value: Number(expr.slice(start, i)) });
      continue;
    }

    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < len && isIdentPart(expr[i])) {
        i++;
      }
      tokens.push({ type: 'ident', value: expr.slice(start, i) });
      continue;
    }

    if (ch === '/' && i + 1 < len && expr[i + 1] === '/') {
      tokens.push({ type: 'op', value: '//' });
      i += 2;
      continue;
    }

    if (
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '%' ||
      ch === '^' ||
      ch === '(' ||
      ch === ')' ||
      ch === ','
    ) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', value: ch });
      i++;
      continue;
    }

    throw new SyntaxError(`Unexpected character '${ch}' at position ${i}`);
  }

  tokens.push({ type: 'eof', value: '' });
  return tokens;
}

function parse(expr) {
  const tokens = tokenize(expr);
  let pos = 0;

  function peek() {
    return tokens[pos];
  }

  function consume() {
    return tokens[pos++];
  }

  function parseExpr() {
    return parseAddSub();
  }

  function parseAddSub() {
    let left = parseMulDivMod();
    while (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMulDivMod();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  function parseMulDivMod() {
    let left = parseUnary();
    while (
      peek().type === 'op' &&
      (peek().value === '*' || peek().value === '/' || peek().value === '//' || peek().value === '%')
    ) {
      const op = consume().value;
      const right = parseUnary();
      left = { type: 'binary', op, left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const arg = parseUnary();
      return { type: 'unary', op, arg };
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (peek().type === 'op' && peek().value === '^') {
      consume();
      const exponent = parseUnary();
      return { type: 'binary', op: '^', left: base, right: exponent };
    }
    return base;
  }

  function parsePrimary() {
    const tok = peek();

    if (tok.type === 'number') {
      consume();
      return { type: 'number', value: tok.value };
    }

    if (tok.type === 'ident') {
      consume();
      if (peek().type === '(') {
        consume();
        const args = [];
        args.push(parseExpr());
        while (peek().type === ',') {
          consume();
          args.push(parseExpr());
        }
        if (peek().type !== ')') {
          throw new SyntaxError('Expected ")" after function arguments');
        }
        consume();
        return { type: 'call', name: tok.value, args };
      }
      return { type: 'var', name: tok.value };
    }

    if (tok.type === '(') {
      consume();
      if (peek().type === ')') {
        throw new SyntaxError('Empty parentheses "()"');
      }
      const inner = parseExpr();
      if (peek().type !== ')') {
        throw new SyntaxError('Expected ")"');
      }
      consume();
      return inner;
    }

    throw new SyntaxError(`Unexpected token "${tok.value || tok.type}"`);
  }

  const ast = parseExpr();
  if (peek().type !== 'eof') {
    throw new SyntaxError(`Unexpected token "${peek().value}"`);
  }
  return ast;
}

function evalNode(node, vars) {
  switch (node.type) {
    case 'number': {
      if (!Number.isFinite(node.value)) {
        throw new RangeError('Numeric literal out of finite range');
      }
      return node.value;
    }

    case 'var': {
      if (!Object.prototype.hasOwnProperty.call(vars, node.name)) {
        throw new ReferenceError(`Undefined variable: ${node.name}`);
      }
      const val = vars[node.name];
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        throw new TypeError(`Variable "${node.name}" must be a finite number`);
      }
      return val;
    }

    case 'unary': {
      const val = evalNode(node.arg, vars);
      return node.op === '-' ? -val : val;
    }

    case 'binary': {
      const left = evalNode(node.left, vars);
      const right = evalNode(node.right, vars);
      let res;
      switch (node.op) {
        case '+':
          res = left + right;
          break;
        case '-':
          res = left - right;
          break;
        case '*':
          res = left * right;
          break;
        case '/':
          if (right === 0) {
            throw new RangeError('Division by zero');
          }
          res = left / right;
          break;
        case '//':
          if (right === 0) {
            throw new RangeError('Floor division by zero');
          }
          res = Math.floor(left / right);
          break;
        case '%':
          if (right === 0) {
            throw new RangeError('Modulo by zero');
          }
          res = left % right;
          break;
        case '^':
          res = Math.pow(left, right);
          break;
      }
      if (!Number.isFinite(res)) {
        throw new RangeError(`Operation "${node.op}" produced a non-finite result`);
      }
      return res;
    }

    case 'call': {
      const fn = BUILTINS[node.name];
      if (!fn) {
        throw new ReferenceError(`Unknown function: ${node.name}`);
      }
      const args = [];
      for (let i = 0; i < node.args.length; i++) {
        args.push(evalNode(node.args[i], vars));
      }
      return fn(args);
    }
  }
}

function evaluate(expr, vars = {}) {
  if (typeof expr !== 'string') {
    throw new TypeError('Expression must be a string');
  }
  const ast = parse(expr);
  const result = evalNode(ast, vars);
  return result === 0 ? 0 : result;
}

module.exports = { evaluate };
