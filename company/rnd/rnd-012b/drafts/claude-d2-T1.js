'use strict';

const ID = '[0-9A-Za-z-]+';
const VER_RE = new RegExp(
  '^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)' +
  '(?:-(' + ID + '(?:\\.' + ID + ')*))?' +
  '(?:\\+(' + ID + '(?:\\.' + ID + ')*))?$'
);

function parseVersion(s) {
  if (typeof s !== 'string') return null;
  const m = VER_RE.exec(s);
  if (!m) return null;
  let pre = null;
  if (m[4] !== undefined) {
    pre = m[4].split('.');
    for (const id of pre) {
      if (/^[0-9]+$/.test(id) && id.length > 1 && id[0] === '0') return null;
    }
  }
  return { M: BigInt(m[1]), m: BigInt(m[2]), p: BigInt(m[3]), pre };
}

function cmpBig(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

function cmpPre(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i], y = b[i];
    if (x === y) continue;
    const xn = /^[0-9]+$/.test(x), yn = /^[0-9]+$/.test(y);
    if (xn && yn) {
      const c = cmpBig(BigInt(x), BigInt(y));
      if (c !== 0) return c;
    } else if (xn) return -1;
    else if (yn) return 1;
    else return x < y ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

function cmpVer(a, b) {
  let c = cmpBig(a.M, b.M);
  if (c) return c;
  c = cmpBig(a.m, b.m);
  if (c) return c;
  c = cmpBig(a.p, b.p);
  if (c) return c;
  if (!a.pre && !b.pre) return 0;
  if (!a.pre) return 1;
  if (!b.pre) return -1;
  return cmpPre(a.pre, b.pre);
}

function valid(v) {
  return parseVersion(v) !== null;
}

function compare(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) throw new TypeError('Invalid version');
  return cmpVer(x, y);
}

// ---- ranges ----
const NUM_RE = /^(0|[1-9][0-9]*)$/;

function syntax(msg) { return new SyntaxError('Invalid range: ' + msg); }

function parsePartial(s) {
  const full = parseVersion(s);
  if (full) return { parts: [full.M, full.m, full.p], n: 3, pre: full.pre };
  const segs = s.split('.');
  if (segs.length > 3) throw syntax(s);
  const parts = [];
  let wild = false;
  for (const seg of segs) {
    if (seg === 'x' || seg === 'X' || seg === '*') {
      wild = true;
      parts.push(null);
    } else if (NUM_RE.test(seg)) {
      if (wild) throw syntax(s);
      parts.push(BigInt(seg));
    } else throw syntax(s);
  }
  let n = 0;
  for (const p of parts) if (p !== null) n++;
  while (parts.length < 3) parts.push(null);
  return { parts, n, pre: null };
}

function mk(M, m, p, pre) { return { M, m, p, pre: pre || null }; }
function ge(v) { return { op: '>=', v }; }
function lt(v) { return { op: '<', v }; }
const ANY = () => [ge(mk(0n, 0n, 0n))];
const NONE = () => [{ op: 'none' }];

function expand(op, pp) {
  const n = pp.n;
  const [M, m, p] = pp.parts;
  const full = n === 3 ? mk(M, m, p, pp.pre) : null;
  switch (op) {
    case '':
    case '=':
      if (n === 3) return [{ op: '=', v: full }];
      return tildeLike(pp);
    case '>':
      if (n === 3) return [{ op: '>', v: full }];
      if (n === 2) return [ge(mk(M, m + 1n, 0n))];
      if (n === 1) return [ge(mk(M + 1n, 0n, 0n))];
      return NONE();
    case '>=':
      if (n === 3) return [ge(full)];
      if (n === 2) return [ge(mk(M, m, 0n))];
      if (n === 1) return [ge(mk(M, 0n, 0n))];
      return ANY();
    case '<':
      if (n === 3) return [lt(full)];
      if (n === 2) return [lt(mk(M, m, 0n))];
      if (n === 1) return [lt(mk(M, 0n, 0n))];
      return NONE();
    case '<=':
      if (n === 3) return [{ op: '<=', v: full }];
      if (n === 2) return [lt(mk(M, m + 1n, 0n))];
      if (n === 1) return [lt(mk(M + 1n, 0n, 0n))];
      return ANY();
    case '~':
      return tildeLike(pp);
    case '^':
      if (n === 0) return ANY();
      if (n === 1) return [ge(mk(M, 0n, 0n)), lt(mk(M + 1n, 0n, 0n))];
      if (n === 2) {
        if (M > 0n) return [ge(mk(M, m, 0n)), lt(mk(M + 1n, 0n, 0n))];
        return [ge(mk(0n, m, 0n)), lt(mk(0n, m + 1n, 0n))];
      }
      if (M > 0n) return [ge(full), lt(mk(M + 1n, 0n, 0n))];
      if (m > 0n) return [ge(full), lt(mk(0n, m + 1n, 0n))];
      return [ge(full), lt(mk(0n, 0n, p + 1n))];
  }
  throw syntax(op);
}

function tildeLike(pp) {
  const n = pp.n;
  const [M, m, p] = pp.parts;
  if (n === 3) return [ge(mk(M, m, p, pp.pre)), lt(mk(M, m + 1n, 0n))];
  if (n === 2) return [ge(mk(M, m, 0n)), lt(mk(M, m + 1n, 0n))];
  if (n === 1) return [ge(mk(M, 0n, 0n)), lt(mk(M + 1n, 0n, 0n))];
  return ANY();
}

function parseComparator(tok) {
  const m = /^(>=|<=|>|<|=|\^|~)?(.*)$/.exec(tok);
  const op = m[1] || '';
  const rest = m[2];
  if (rest === '') throw syntax(tok);
  return expand(op, parsePartial(rest));
}

function parseHyphen(a, b) {
  const A = parsePartial(a), B = parsePartial(b);
  const bounds = [];
  if (A.n === 0) bounds.push(ge(mk(0n, 0n, 0n)));
  else {
    bounds.push(ge(mk(A.parts[0], A.parts[1] === null ? 0n : A.parts[1],
      A.parts[2] === null ? 0n : A.parts[2], A.n === 3 ? A.pre : null)));
  }
  const [M, m, p] = B.parts;
  if (B.n === 3) bounds.push({ op: '<=', v: mk(M, m, p, B.pre) });
  else if (B.n === 2) bounds.push(lt(mk(M, m + 1n, 0n)));
  else if (B.n === 1) bounds.push(lt(mk(M + 1n, 0n, 0n)));
  return bounds;
}

function trimWs(s) { return s.replace(/^[ \t]+|[ \t]+$/g, ''); }

function parseAlt(text) {
  const t = trimWs(text);
  if (t === '') return ANY();
  const toks = t.split(/[ \t]+/);
  if (toks.includes('-')) {
    if (toks.length === 3 && toks[1] === '-') return parseHyphen(toks[0], toks[2]);
    throw syntax(t);
  }
  let bounds = [];
  for (const tok of toks) bounds = bounds.concat(parseComparator(tok));
  return bounds;
}

function parseRange(range) {
  return range.split('||').map(parseAlt);
}

function boundOk(ver, b) {
  if (b.op === 'none') return false;
  const c = cmpVer(ver, b.v);
  switch (b.op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
  }
  return false;
}

function altMatches(ver, bounds) {
  for (const b of bounds) if (!boundOk(ver, b)) return false;
  if (ver.pre) {
    let ok = false;
    for (const b of bounds) {
      if (b.v && b.v.pre && b.v.M === ver.M && b.v.m === ver.m && b.v.p === ver.p) { ok = true; break; }
    }
    if (!ok) return false;
  }
  return true;
}

function satisfies(version, range) {
  if (typeof version !== 'string' || typeof range !== 'string') {
    throw new TypeError('version and range must be strings');
  }
  const alts = parseRange(range);
  const ver = parseVersion(version);
  if (!ver) return false;
  for (const a of alts) if (altMatches(ver, a)) return true;
  return false;
}

module.exports = { satisfies, compare, valid };
