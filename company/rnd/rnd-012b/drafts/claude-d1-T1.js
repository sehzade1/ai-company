'use strict';

const NUM = '(0|[1-9][0-9]*)';
const VER_RE = new RegExp('^' + NUM + '\\.' + NUM + '\\.' + NUM + '(?:-([0-9A-Za-z.-]+))?(?:\\+([0-9A-Za-z.-]+))?$');
const PRE_ID_RE = /^(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)$/;
const BUILD_ID_RE = /^[0-9A-Za-z-]+$/;
const PARTIAL_RE = /^(0|[1-9][0-9]*|[xX*])(?:\.(0|[1-9][0-9]*|[xX*]))?(?:\.(0|[1-9][0-9]*|[xX*]))?$/;

function parseVersion(s) {
  if (typeof s !== 'string') return null;
  const m = VER_RE.exec(s);
  if (!m) return null;
  let pre = [];
  if (m[4] !== undefined) {
    pre = m[4].split('.');
    if (!pre.every((x) => PRE_ID_RE.test(x))) return null;
  }
  if (m[5] !== undefined) {
    if (!m[5].split('.').every((x) => BUILD_ID_RE.test(x))) return null;
  }
  return { M: BigInt(m[1]), m: BigInt(m[2]), p: BigInt(m[3]), pre };
}

function cmpBig(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

function compareV(x, y) {
  let c = cmpBig(x.M, y.M);
  if (c) return c;
  c = cmpBig(x.m, y.m);
  if (c) return c;
  c = cmpBig(x.p, y.p);
  if (c) return c;
  const a = x.pre, b = y.pre;
  if (!a.length && !b.length) return 0;
  if (!a.length) return 1;
  if (!b.length) return -1;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const an = /^[0-9]+$/.test(a[i]), bn = /^[0-9]+$/.test(b[i]);
    if (an && bn) {
      c = cmpBig(BigInt(a[i]), BigInt(b[i]));
      if (c) return c;
    } else if (an) return -1;
    else if (bn) return 1;
    else if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

function compare(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) throw new TypeError('Invalid version');
  return compareV(x, y);
}

function valid(v) { return parseVersion(v) !== null; }

function parsePartial(s) {
  if (typeof s !== 'string' || s === '') return null;
  const full = parseVersion(s);
  if (full) return { M: full.M, m: full.m, p: full.p, pre: full.pre };
  const m = PARTIAL_RE.exec(s);
  if (!m) return null;
  const parts = [m[1], m[2], m[3]].map((x) => (x === undefined || /^[xX*]$/.test(x)) ? null : BigInt(x));
  // wildcard may only be followed by wildcards or nothing
  for (let i = 0; i < 2; i++) {
    if (parts[i] === null && parts[i + 1] !== null) return null;
  }
  return { M: parts[0], m: parts[1], p: parts[2], pre: [] };
}

const V = (M, m, p, pre) => ({ M, m, p, pre: pre || [] });
const B = (op, v) => ({ op, v });
const ANY = () => [B('>=', V(0n, 0n, 0n))];
const NONE = () => [{ op: 'none' }];

function expand(op, P) {
  const { M, m, p } = P;
  if (op === '') op = '=';
  const full = p !== null;
  if (M === null) {
    if (op === '>' || op === '<') return NONE();
    return ANY();
  }
  switch (op) {
    case '=':
      if (m === null) return [B('>=', V(M, 0n, 0n)), B('<', V(M + 1n, 0n, 0n))];
      if (!full) return [B('>=', V(M, m, 0n)), B('<', V(M, m + 1n, 0n))];
      return [B('=', V(M, m, p, P.pre))];
    case '>':
      if (m === null) return [B('>=', V(M + 1n, 0n, 0n))];
      if (!full) return [B('>=', V(M, m + 1n, 0n))];
      return [B('>', V(M, m, p, P.pre))];
    case '>=':
      if (m === null) return [B('>=', V(M, 0n, 0n))];
      if (!full) return [B('>=', V(M, m, 0n))];
      return [B('>=', V(M, m, p, P.pre))];
    case '<':
      if (m === null) return [B('<', V(M, 0n, 0n))];
      if (!full) return [B('<', V(M, m, 0n))];
      return [B('<', V(M, m, p, P.pre))];
    case '<=':
      if (m === null) return [B('<', V(M + 1n, 0n, 0n))];
      if (!full) return [B('<', V(M, m + 1n, 0n))];
      return [B('<=', V(M, m, p, P.pre))];
    case '~':
      if (m === null) return [B('>=', V(M, 0n, 0n)), B('<', V(M + 1n, 0n, 0n))];
      if (!full) return [B('>=', V(M, m, 0n)), B('<', V(M, m + 1n, 0n))];
      return [B('>=', V(M, m, p, P.pre)), B('<', V(M, m + 1n, 0n))];
    case '^':
      if (m === null) return [B('>=', V(M, 0n, 0n)), B('<', V(M + 1n, 0n, 0n))];
      if (!full) {
        if (M > 0n) return [B('>=', V(M, m, 0n)), B('<', V(M + 1n, 0n, 0n))];
        return [B('>=', V(0n, m, 0n)), B('<', V(0n, m + 1n, 0n))];
      }
      if (M > 0n) return [B('>=', V(M, m, p, P.pre)), B('<', V(M + 1n, 0n, 0n))];
      if (m > 0n) return [B('>=', V(0n, m, p, P.pre)), B('<', V(0n, m + 1n, 0n))];
      return [B('>=', V(0n, 0n, p, P.pre)), B('<', V(0n, 0n, p + 1n))];
  }
  throw new SyntaxError('Invalid operator');
}

function parseComparator(tok) {
  const m = /^(>=|<=|>|<|=|\^|~)?([\s\S]*)$/.exec(tok);
  const op = m[1] || '';
  const P = parsePartial(m[2]);
  if (!P) throw new SyntaxError('Invalid comparator: ' + tok);
  return expand(op, P);
}

function parseHyphen(a, b) {
  const A = parsePartial(a), Bp = parsePartial(b);
  if (!A || !Bp) throw new SyntaxError('Invalid hyphen range');
  const out = [];
  if (A.M === null) out.push(B('>=', V(0n, 0n, 0n)));
  else out.push(B('>=', V(A.M, A.m === null ? 0n : A.m, A.p === null ? 0n : A.p, A.p === null ? [] : A.pre)));
  if (Bp.M === null) { /* no upper bound */ }
  else if (Bp.m === null) out.push(B('<', V(Bp.M + 1n, 0n, 0n)));
  else if (Bp.p === null) out.push(B('<', V(Bp.M, Bp.m + 1n, 0n)));
  else out.push(B('<=', V(Bp.M, Bp.m, Bp.p, Bp.pre)));
  return out;
}

function parseRange(range) {
  const alts = range.split('||');
  return alts.map((alt) => {
    const t = alt.replace(/^[ \t]+|[ \t]+$/g, '');
    if (t === '') return ANY();
    const toks = t.split(/[ \t]+/);
    if (toks.length === 3 && toks[1] === '-') return parseHyphen(toks[0], toks[2]);
    let out = [];
    for (const tok of toks) {
      if (tok === '-') throw new SyntaxError('Invalid hyphen range');
      out = out.concat(parseComparator(tok));
    }
    return out;
  });
}

function boundOk(b, v) {
  if (b.op === 'none') return false;
  const c = compareV(v, b.v);
  switch (b.op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
  }
  return false;
}

function satisfies(version, range) {
  if (typeof version !== 'string' || typeof range !== 'string') throw new TypeError('Arguments must be strings');
  const alts = parseRange(range);
  const v = parseVersion(version);
  if (!v) return false;
  for (const alt of alts) {
    if (!alt.every((b) => boundOk(b, v))) continue;
    if (v.pre.length) {
      const ok = alt.some((b) => b.op !== 'none' && b.v.pre.length > 0 && b.v.M === v.M && b.v.m === v.m && b.v.p === v.p);
      if (!ok) continue;
    }
    return true;
  }
  return false;
}

module.exports = { satisfies, compare, valid };
