'use strict';
const NUM = /^(0|[1-9]\d*)$/;
const ID = /^[0-9A-Za-z-]+$/;
function parsePre(s) {
  const ids = s.split('.');
  for (const i of ids) {
    if (!ID.test(i)) return null;
    if (/^\d+$/.test(i) && i.length > 1 && i[0] === '0') return null;
  }
  return ids;
}
function parseBuild(s) { return s.split('.').every(i => ID.test(i)); }
function parseVersion(s) {
  if (typeof s !== 'string') return null;
  let rest = s, build = null;
  const pi = rest.indexOf('+');
  if (pi >= 0) { build = rest.slice(pi + 1); rest = rest.slice(0, pi); if (!parseBuild(build)) return null; }
  let pre = [];
  const di = rest.indexOf('-');
  if (di >= 0) { const p = parsePre(rest.slice(di + 1)); if (!p) return null; pre = p; rest = rest.slice(0, di); }
  const parts = rest.split('.');
  if (parts.length !== 3 || !parts.every(p => NUM.test(p))) return null;
  return { M: +parts[0], m: +parts[1], p: +parts[2], pre };
}
function cmpNum(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
function cmpV(a, b) {
  for (const k of ['M', 'm', 'p']) { const c = cmpNum(a[k], b[k]); if (c) return c; }
  if (!a.pre.length && !b.pre.length) return 0;
  if (!a.pre.length) return 1;
  if (!b.pre.length) return -1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
    if (xn && yn) { const c = cmpNum(+x, +y); if (c) return c; }
    else if (xn) return -1;
    else if (yn) return 1;
    else if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
function compare(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) throw new TypeError('invalid version');
  return cmpV(x, y);
}
function valid(v) { return parseVersion(v) !== null; }
const bad = (m) => { throw new SyntaxError(m); };
function parsePartial(tok) {
  let rest = tok, pre = [];
  const pi = rest.indexOf('+');
  let hasBuild = false;
  if (pi >= 0) { if (!parseBuild(rest.slice(pi + 1))) bad('build'); hasBuild = true; rest = rest.slice(0, pi); }
  const di = rest.indexOf('-');
  let hasPre = false;
  if (di >= 0) { const p = parsePre(rest.slice(di + 1)); if (!p) bad('pre'); pre = p; hasPre = true; rest = rest.slice(0, di); }
  const parts = rest.split('.');
  if (parts.length > 3 || parts.length < 1) bad('parts');
  const vals = parts.map(p => {
    if (/^[xX*]$/.test(p)) return null;
    if (NUM.test(p)) return +p;
    return bad('part ' + p);
  });
  while (vals.length < 3) vals.push(null);
  for (let i = 1; i < 3; i++) if (vals[i - 1] === null && vals[i] !== null) bad('wildcard order');
  if ((hasPre || hasBuild) && vals.some(v => v === null)) bad('pre on partial');
  return { M: vals[0], m: vals[1], p: vals[2], pre };
}
const V = (M, m, p, pre) => ({ M, m, p, pre: pre || [] });
const C = (op, v) => ({ op, v });
const ANY = C('>=', V(0, 0, 0)), NONE = C('<', V(0, 0, 0));
function expand(op, P) {
  const { M, m, p, pre } = P;
  const full = p !== null;
  if (M === null) return [op === '>' || op === '<' ? NONE : ANY];
  if (op === '=') {
    if (full) return [C('=', V(M, m, p, pre))];
    if (m === null) return [C('>=', V(M, 0, 0)), C('<', V(M + 1, 0, 0))];
    return [C('>=', V(M, m, 0)), C('<', V(M, m + 1, 0))];
  }
  if (op === '>') {
    if (full) return [C('>', V(M, m, p, pre))];
    if (m === null) return [C('>=', V(M + 1, 0, 0))];
    return [C('>=', V(M, m + 1, 0))];
  }
  if (op === '>=') return [C('>=', V(M, m || 0, p || 0, pre))];
  if (op === '<') return [C('<', V(M, m || 0, p || 0, pre))];
  if (op === '<=') {
    if (full) return [C('<=', V(M, m, p, pre))];
    if (m === null) return [C('<', V(M + 1, 0, 0))];
    return [C('<', V(M, m + 1, 0))];
  }
  if (op === '~') {
    const lo = C('>=', V(M, m || 0, p || 0, pre));
    if (m === null) return [lo, C('<', V(M + 1, 0, 0))];
    return [lo, C('<', V(M, m + 1, 0))];
  }
  if (op === '^') {
    const lo = C('>=', V(M, m || 0, p || 0, pre));
    if (M > 0) return [lo, C('<', V(M + 1, 0, 0))];
    if (m === null) return [lo, C('<', V(1, 0, 0))];
    if (m > 0 || p === null) return [lo, C('<', V(0, m + 1, 0))];
    return [lo, C('<', V(0, 0, p + 1))];
  }
  throw new Error('op');
}
function parseGroup(s) {
  const t = s.trim();
  if (t === '') return [ANY];
  const toks = t.split(/[ \t]+/);
  if (toks.includes('-')) {
    if (toks.length !== 3 || toks[1] !== '-') bad('hyphen');
    const A = parsePartial(toks[0]), B = parsePartial(toks[2]);
    const out = [];
    out.push(A.M === null ? ANY : C('>=', V(A.M, A.m || 0, A.p || 0, A.pre)));
    if (B.M !== null) {
      if (B.p !== null) out.push(C('<=', V(B.M, B.m, B.p, B.pre)));
      else if (B.m === null) out.push(C('<', V(B.M + 1, 0, 0)));
      else out.push(C('<', V(B.M, B.m + 1, 0)));
    }
    return out;
  }
  const out = [];
  for (const tok of toks) {
    const m = /^(>=|<=|\^|~|>|<|=)?(.*)$/.exec(tok);
    out.push(...expand(m[1] || '=', parsePartial(m[2])));
  }
  return out;
}
function test(c, v) {
  const r = cmpV(v, c.v);
  switch (c.op) {
    case '=': return r === 0;
    case '>': return r > 0;
    case '>=': return r >= 0;
    case '<': return r < 0;
    case '<=': return r <= 0;
  }
}
function satisfies(version, range) {
  if (typeof version !== 'string' || typeof range !== 'string') throw new TypeError('strings required');
  const groups = range.split('||').map(parseGroup);
  const v = parseVersion(version);
  if (!v) return false;
  return groups.some(g => {
    if (!g.every(c => test(c, v))) return false;
    if (!v.pre.length) return true;
    return g.some(c => c.v.pre.length && c.v.M === v.M && c.v.m === v.m && c.v.p === v.p);
  });
}
module.exports = { satisfies, compare, valid };
