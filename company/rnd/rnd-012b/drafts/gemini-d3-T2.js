'use strict';

const FUNCTIONS = {
  __proto__: null,
  abs(args) {
    if (args.length !== 1) {
      throw new TypeError(`abs() takes exactly 1 argument (${args.length} given)`);
    }
    return Math.abs(args[0]);
  },
  sqrt(args) {
    if (args.length !== 1) {
      throw new TypeError(`sqrt() takes exactly 1 argument (${args.length} given)`);
    }
    return Math.sqrt(args[0]);
  },
  min(args) {
    let m = args[0];
    for (let i = 1; i < args.length; i++) {
      if (args[i] < m) m = args[i];
    }
    return m;
  },
  max(args) {
    let m = args[0];
    for (let i = 1; i < args.length; i++) {
      if (args[i] > m) m = args[i];
    }
    return m;
  },
};

function tokenize(expr) {
  const tokens = [];
  let i = 0;
  const n = expr.length;

  while (i < n) {
    const ch = expr[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      const start = i;
      while (i < n && expr[i] >= '0' && expr[i] <= '9') {
        i++;
      }
      if (i < n && expr[i] === '.') {
        i++;
        if (i >= n || expr[i] < '0' || expr[i] > '9') {
          throw new SyntaxError(`Invalid number literal at position ${start}`);
        }
        while (i < n && expr[i] >= '0' && expr[i] <= '9') {
          i++;
        }
        if (i < n && expr[i] === '.') {
          throw new SyntaxError(`Invalid number literal at position ${start}`);
        }
      }
      tokens.push({ type: 'NUMBER', value: Number(expr.slice(start, i)), pos: start });
      continue;
    }

    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_') {
      const start = i;
      i++;
      while (i < n) {
        const c = expr[i];
        if (
          (c >= 'A' && c <= 'Z') ||
          (c >= 'a' && c <= 'z') ||
          (c >= '0' && c <= '9') ||
          c === '_'
        ) {
          i++;
        } else {
          break;
        }
      }
      tokens.push({ type: 'IDENT', value: expr.slice(start, i), pos: start });
      continue;
    }

    if (ch === '/') {
      if (i + 1 < n && expr[i + 1] === '/') {
        tokens.push({ type: 'OP', value: '//', pos: i });
        i += 2;
      } else {
        tokens.push({ type: 'OP', value: '/', pos: i });
        i += 1;
      }
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '%' || ch === '^') {
      tokens.push({ type: 'OP', value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === '(' || ch === ')' || ch === ',') {
      tokens.push({ type: ch, value: ch, pos: i });
      i++;
      continue;
    }

    throw new SyntaxError(`Unexpected character '${ch}' at position ${i}`);
  }

  return tokens;
}

function parse(tokens) {
  if (tokens.length === 0) {
    throw new SyntaxError('Empty expression');
  }

  let pos = 0;

  function parseAdd() {
    let left = parseMul();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
        pos++;
        const right = parseMul();
        left = { type: 'BINOP', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (
        tok.type === 'OP' &&
        (tok.value === '*' || tok.value === '/' || tok.value === '//' || tok.value === '%')
      ) {
        pos++;
        const right = parseUnary();
        left = { type: 'BINOP', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary() {
    if (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
        pos++;
        return { type: 'UNARY', op: tok.value, arg: parseUnary() };
      }
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok.type === 'OP' && tok.value === '^') {
        pos++;
        return { type: 'BINOP', op: '^', left: base, right: parseUnary() };
      }
    }
    return base;
  }

  function parsePrimary() {
    if (pos >= tokens.length) {
      throw new SyntaxError('Unexpected end of expression');
    }
    const tok = tokens[pos];

    if (tok.type === 'NUMBER') {
      pos++;
      return { type: 'NUMBER', value: tok.value };
    }

    if (tok.type === 'IDENT') {
      pos++;
      if (pos < tokens.length && tokens[pos].type === '(') {
        pos++;
        if (pos < tokens.length && tokens[pos].type === ')') {
          throw new SyntaxError(`Empty argument list in call to '${tok.value}' at position ${tokens[pos].pos}`);
        }
        const args = [];
        while (true) {
          args.push(parseAdd());
          if (pos >= tokens.length) {
            throw new SyntaxError(`Unclosed '(' in call to '${tok.value}'`);
          }
          const sep = tokens[pos];
          if (sep.type === ',') {
            pos++;
            continue;
          }
          if (sep.type === ')') {
            pos++;
            break;
          }
          throw new SyntaxError(`Expected ',' or ')' at position ${sep.pos}`);
        }
        return { type: 'CALL', name: tok.value, args };
      }
      return { type: 'VAR', name: tok.value };
    }

    if (tok.type === '(') {
      pos++;
      if (pos < tokens.length && tokens[pos].type === ')') {
        throw new SyntaxError(`Empty parentheses at position ${tok.pos}`);
      }
      const inner = parseAdd();
      if (pos >= tokens.length || tokens[pos].type !== ')') {
        throw new SyntaxError(`Unclosed '(' at position ${tok.pos}`);
      }
      pos++;
      return inner;
    }

    throw new SyntaxError(`Unexpected token '${tok.value}' at position ${tok.pos}`);
  }

  const ast = parseAdd();
  if (pos < tokens.length) {
    const tok = tokens[pos];
    throw new SyntaxError(`Unexpected token '${tok.value}' at position ${tok.pos}`);
  }
  return ast;
}

function checkFinite(val) {
  if (!Number.isFinite(val)) {
    throw new RangeError('Result is not a finite number');
  }
  return val;
}

function evalNode(node, vars) {
  switch (node.type) {
    case 'NUMBER':
      return checkFinite(node.value);
    case 'VAR': {
      if (!Object.prototype.hasOwnProperty.call(vars, node.name)) {
        throw new ReferenceError(`Unknown variable '${node.name}'`);
      }
      const val = vars[node.name];
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        throw new TypeError(`Variable '${node.name}' must be a finite number`);
      }
      return val;
    }
    case 'UNARY': {
      const val = evalNode(node.arg, vars);
      return node.op === '-' ? -val : val;
    }
    case 'BINOP': {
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
          if (right === 0) throw new RangeError('Division by zero');
          res = left / right;
          break;
        case '//':
          if (right === 0) throw new RangeError('Division by zero');
          res = Math.floor(left / right);
          break;
        case '%':
          if (right === 0) throw new RangeError('Remainder by zero');
          res = left % right;
          break;
        case '^':
          res = Math.pow(left, right);
          break;
      }
      return checkFinite(res);
    }
    case 'CALL': {
      if (!Object.prototype.hasOwnProperty.call(FUNCTIONS, node.name)) {
        throw new ReferenceError(`Unknown function '${node.name}'`);
      }
      const args = new Array(node.args.length);
      for (let i = 0; i < node.args.length; i++) {
        args[i] = evalNode(node.args[i], vars);
      }
      return checkFinite(FUNCTIONS[node.name](args));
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
