'use strict';

function tokenize(expr) {
  const tokens = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i];

    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const start = i;
      if (ch === '.') {
        i++;
        if (i >= len || expr[i] < '0' || expr[i] > '9') {
          throw new SyntaxError(`Invalid number literal at position ${start}`);
        }
        while (i < len && expr[i] >= '0' && expr[i] <= '9') {
          i++;
        }
      } else {
        while (i < len && expr[i] >= '0' && expr[i] <= '9') {
          i++;
        }
        if (i < len && expr[i] === '.') {
          i++;
          if (i >= len || expr[i] < '0' || expr[i] > '9') {
            throw new SyntaxError(`Invalid number literal at position ${start}`);
          }
          while (i < len && expr[i] >= '0' && expr[i] <= '9') {
            i++;
          }
        }
      }
      tokens.push({ type: 'number', value: Number(expr.slice(start, i)) });
      continue;
    }

    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_') {
      const start = i;
      i++;
      while (
        i < len &&
        ((expr[i] >= 'A' && expr[i] <= 'Z') ||
          (expr[i] >= 'a' && expr[i] <= 'z') ||
          (expr[i] >= '0' && expr[i] <= '9') ||
          expr[i] === '_')
      ) {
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
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    throw new SyntaxError(`Unexpected character "${ch}" at position ${i}`);
  }

  return tokens;
}

function parse(tokens) {
  let pos = 0;

  function peek() {
    return pos < tokens.length ? tokens[pos] : null;
  }

  function consume() {
    return tokens[pos++];
  }

  function parseExpr() {
    return parseAdd();
  }

  function parseAdd() {
    let left = parseMul();
    while (true) {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const right = parseMul();
        left = { type: 'binary', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (true) {
      const tok = peek();
      if (
        tok &&
        tok.type === 'op' &&
        (tok.value === '*' || tok.value === '/' || tok.value === '//' || tok.value === '%')
      ) {
        consume();
        const right = parseUnary();
        left = { type: 'binary', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary() {
    const tok = peek();
    if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const arg = parseUnary();
      return { type: 'unary', op: tok.value, arg };
    }
    return parsePow();
  }

  function parsePow() {
    const left = parsePrimary();
    const tok = peek();
    if (tok && tok.type === 'op' && tok.value === '^') {
      consume();
      const right = parseUnary();
      return { type: 'binary', op: '^', left, right };
    }
    return left;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new SyntaxError('Unexpected end of expression');
    }

    if (tok.type === 'number') {
      consume();
      return { type: 'number', value: tok.value };
    }

    if (tok.type === 'ident') {
      consume();
      const next = peek();
      if (next && next.type === 'op' && next.value === '(') {
        consume();
        const args = [parseExpr()];
        while (true) {
          const sep = peek();
          if (sep && sep.type === 'op' && sep.value === ',') {
            consume();
            args.push(parseExpr());
          } else {
            break;
          }
        }
        const close = peek();
        if (!close || close.type !== 'op' || close.value !== ')') {
          throw new SyntaxError('Expected ")"');
        }
        consume();
        return { type: 'call', name: tok.value, args };
      }
      return { type: 'var', name: tok.value };
    }

    if (tok.type === 'op' && tok.value === '(') {
      consume();
      const inner = parseExpr();
      const close = peek();
      if (!close || close.type !== 'op' || close.value !== ')') {
        throw new SyntaxError('Expected ")"');
      }
      consume();
      return inner;
    }

    throw new SyntaxError(`Unexpected token "${tok.value}"`);
  }

  const ast = parseExpr();
  if (pos < tokens.length) {
    throw new SyntaxError(`Unexpected token "${tokens[pos].value}"`);
  }
  return ast;
}

function evalNode(node, vars) {
  switch (node.type) {
    case 'number': {
      if (!Number.isFinite(node.value)) {
        throw new RangeError('Numeric literal is not finite');
      }
      return node.value;
    }

    case 'var': {
      if (
        vars === null ||
        (typeof vars !== 'object' && typeof vars !== 'function') ||
        !Object.prototype.hasOwnProperty.call(vars, node.name)
      ) {
        throw new ReferenceError(`Unknown variable: ${node.name}`);
      }
      const val = vars[node.name];
      if (!Number.isFinite(val)) {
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
            throw new RangeError('Division by zero');
          }
          res = Math.floor(left / right);
          break;
        case '%':
          if (right === 0) {
            throw new RangeError('Remainder by zero');
          }
          res = left % right;
          break;
        case '^':
          res = Math.pow(left, right);
          break;
      }
      if (!Number.isFinite(res)) {
        throw new RangeError(`Result of "${node.op}" is not finite`);
      }
      return res;
    }

    case 'call': {
      const { name, args } = node;
      if (name !== 'abs' && name !== 'sqrt' && name !== 'min' && name !== 'max') {
        throw new ReferenceError(`Unknown function: ${name}`);
      }
      if ((name === 'abs' || name === 'sqrt') && args.length !== 1) {
        throw new TypeError(`Function "${name}" expects 1 argument, got ${args.length}`);
      }
      const vals = new Array(args.length);
      for (let i = 0; i < args.length; i++) {
        vals[i] = evalNode(args[i], vars);
      }
      let res;
      if (name === 'abs') {
        res = Math.abs(vals[0]);
      } else if (name === 'sqrt') {
        res = Math.sqrt(vals[0]);
      } else if (name === 'min') {
        res = vals[0];
        for (let i = 1; i < vals.length; i++) {
          if (vals[i] < res) {
            res = vals[i];
          }
        }
      } else {
        res = vals[0];
        for (let i = 1; i < vals.length; i++) {
          if (vals[i] > res) {
            res = vals[i];
          }
        }
      }
      if (!Number.isFinite(res)) {
        throw new RangeError(`Result of "${name}" is not finite`);
      }
      return res;
    }
  }
}

function evaluate(expr, vars = {}) {
  if (typeof expr !== 'string') {
    throw new TypeError('Expression must be a string');
  }
  const tokens = tokenize(expr);
  const ast = parse(tokens);
  const result = evalNode(ast, vars);
  return result === 0 ? 0 : result;
}

module.exports = { evaluate };
