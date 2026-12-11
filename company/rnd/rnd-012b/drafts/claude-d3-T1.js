'use strict';

const NUM = '(0|[1-9][0-9]*)';
const IDENT = '[0-9A-Za-z-]+';
const VERSION_RE = new RegExp(
  '^' + NUM + '\\.' + NUM + '\\.' + NUM +
  '(?:-(' + IDENT + '(?:\\.' + IDENT + ')*))?' +
  '(?:\\+(' + IDENT + '(?:\\.' + IDENT + ')*))?$'
);
const PARTIAL_RE = /^(0|[1-9][0-9]*|[xX*])(?:\.(0|[1-9][0-9]*|[xX*]))?(?:\.(0|[1-9][0-9]*|[xX*]))?$/;

function parseVersion(s) {
  if (typeof s !== 'string') return null;
  const m = VERSION_RE.exec(s);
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

function compareParsed(a, b) {
  let c = cmpBig(a.M, b.M);
  if (c) return c;
  c = cmpBig(a.m, b.m);
  if (c) return c;
  c = cmpBig(a.p, b.p);
  if (c) return c;
  if (!a.pre && !b.pre) return 0;
  if (!a.pre) return 1;
  if (!b.pre) return -1;
  const n = Math.min(a.pre.length, b.pre.length);
  for (let i = 0; i < n; i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === y) continue;
    const xn = /^[0-9]+$/.test(x), yn = /^[0-9]+$/.test(y);
    if (xn && yn) {
      c = cmpBig(BigInt(x), BigInt(y));
      if (c) return c;
    } else if (xn) return -1;
    else if (yn) return 1;
    else return x < y ? -1 : 1;
  }
  return a.pre.length === b.pre.length ? 0 : a.pre.length < b.pre.length ? -1 : 1;
}

function valid(v) {
  return typeof v === 'string' && parseVersion(v) !== null;
}

function compare(a, b) {
  const pa = parseVersion(a), pb = parseVersion(b);
  if (!pa || !pb) throw new TypeError('Invalid version');
  return compareParsed(pa, pb);
}

const mk = (M, m, p, pre) => ({ M, m, p, pre: pre || null });

function syntax(msg) { return new SyntaxError('Invalid range: ' + msg); }

// returns {op, kind: 'full'|'Mm'|'M'|'any', v, M, m}
function parsePartial(tok, allowOp) {
  let op = '';
  const mo = /^(>=|<=|>|<|=|\^|~)/.exec(tok);
  let s = tok;
  if (mo) {
    op = mo[1];
    s = tok.slice(op.length);
    if (!allowOp) throw syntax(tok);
  }
  const full = parseVersion(s);
  if (full) return { op, kind: 'full', v: full, M: full.M, m: full.m };
  const m = PARTIAL_RE.exec(s);
  if (!m) throw syntax(tok);
  const parts = [m[1], m[2], m[3]];
  const nums = [];
  let wild = false;
  for (const p of parts) {
    if (p === undefined) { wild = true; continue; }
    const isW = p === 'x' || p === 'X' || p === '*';
    if (isW) { wild = true; continue; }
    if (wild) throw syntax(tok);
    nums.push(BigInt(p));
  }
  if (nums.length === 3) throw syntax(tok); // cannot happen (handled by full)
  if (nums.length === 0) return { op, kind: 'any' };
  if (nums.length === 1) return { op, kind: 'M', M: nums[0] };
  return { op, kind: 'Mm', M: nums[0], m: nums[1] };
}

function expand(op, P) {
  const B = [];
  const ge = (M, m, p) => B.push({ op: '>=', v: mk(M, m, p) });
  const gt = (M, m, p) => B.push({ op: '>', v: mk(M, m, p) });
  const lt = (M, m, p) => B.push({ op: '<', v: mk(M, m, p) });
  const le = (M, m, p) => B.push({ op: '<=', v: mk(M, m, p) });
  const any = () => ge(0n, 0n, 0n);
  const none = () => B.push({ op: 'none' });
  const k = P.kind;
  const { M, m } = P;
  switch (op) {
    case '':
    case '=':
      if (k === 'full') B.push({ op: '=', v: P.v });
      else if (k === 'Mm') { ge(M, m, 0n); lt(M, m + 1n, 0n); }
      else if (k === 'M') { ge(M, 0n, 0n); lt(M + 1n, 0n, 0n); }
      else any();
      break;
    case '>':
      if (k === 'full') B.push({ op: '>', v: P.v });
      else if (k === 'Mm') ge(M, m + 1n, 0n);
      else if (k === 'M') ge(M + 1n, 0n, 0n);
      else none();
      break;
    case '>=':
      if (k === 'full') B.push({ op: '>=', v: P.v });
      else if (k === 'Mm') ge(M, m, 0n);
      else if (k === 'M') ge(M, 0n, 0n);
      else any();
      break;
    case '<':
      if (k === 'full') B.push({ op: '<', v: P.v });
      else if (k === 'Mm') lt(M, m, 0n);
      else if (k === 'M') lt(M, 0n, 0n);
      else none();
      break;
    case '<=':
      if (k === 'full') B.push({ op: '<=', v: P.v });
      else if (k === 'Mm') lt(M, m + 1n, 0n);
      else if (k === 'M') lt(M + 1n, 0n, 0n);
      else any();
      break;
    case '~':
      if (k === 'full') { B.push({ op: '>=', v: P.v }); lt(M, m + 1n, 0n); }
      else if (k === 'Mm') { ge(M, m, 0n); lt(M, m + 1n, 0n); }
      else if (k === 'M') { ge(M, 0n, 0n); lt(M + 1n, 0n, 0n); }
      else any();
      break;
    case '^':
      if (k === 'full') {
        B.push({ op: '>=', v: P.v });
        if (M > 0n) lt(M + 1n, 0n, 0n);
        else if (m > 0n) lt(0n, m + 1n, 0n);
        else lt(0n, 0n, P.v.p + 1n);
      } else if (k === 'Mm') {
        ge(M, m, 0n);
        if (M > 0n) lt(M + 1n, 0n, 0n);
        else lt(0n, m + 1n, 0n);
      } else if (k === 'M') { ge(M, 0n, 0n); lt(M + 1n, 0n, 0n); }
      else any();
      break;
    default:
      throw syntax(op);
  }
  void gt; void le;
  return B;
}

function hyphen(A, Bp) {
  const out = [];
  if (A.kind === 'full') out.push({ op: '>=', v: A.v });
  else if (A.kind === 'Mm') out.push({ op: '>=', v: mk(A.M, A.m, 0n) });
  else if (A.kind === 'M') out.push({ op: '>=', v: mk(A.M, 0n, 0n) });
  else out.push({ op: '>=', v: mk(0n, 0n, 0n) });
  if (Bp.kind === 'full') out.push({ op: '<=', v: Bp.v });
  else if (Bp.kind === 'Mm') out.push({ op: '<', v: mk(Bp.M, Bp.m + 1n, 0n) });
  else if (Bp.kind === 'M') out.push({ op: '<', v: mk(Bp.M + 1n, 0n, 0n) });
  return out;
}

function trimWs(s) { return s.replace(/^[ \t]+|[ \t]+$/g, ''); }

function parseRange(range) {
  const alts = [];
  for (const raw of range.split('||')) {
    const alt = trimWs(raw);
    if (alt === '') { alts.push(expand('', { kind: 'any' })); continue; }
    const toks = alt.split(/[ \t]+/);
    if (toks.includes('-')) {
      if (toks.length === 3 && toks[1] === '-') {
        alts.push(hyphen(parsePartial(toks[0], false), parsePartial(toks[2], false)));
        continue;
      }
      throw syntax(alt);
    }
    const bounds = [];
    for (const t of toks) {
      const P = parsePartial(t, true);
      for (const b of expand(P.op, P)) bounds.push(b);
    }
    alts.push(bounds);
  }
  return alts;
}

function boundOk(v, b) {
  if (b.op === 'none') return false;
  const c = compareParsed(v, b.v);
  switch (b.op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
  }
  return false;
}

function altOk(v, bounds) {
  for (const b of bounds) if (!boundOk(v, b)) return false;
  if (v.pre) {
    return bounds.some(b => b.v && b.v.pre && b.v.M === v.M && b.v.m === v.m && b.v.p === v.p);
  }
  return true;
}

function satisfies(version, range) {
  if (typeof version !== 'string' || typeof range !== 'string') {
    throw new TypeError('version and range must be strings');
  }
  const v = parseVersion(version);
  if (!v) return false;
  const alts = parseRange(range);
  return alts.some(a => altOk(v, a));
}

module.exports = { satisfies, compare, valid };
