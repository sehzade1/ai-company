'use strict';
class PatchError extends Error { constructor(m) { super(m); this.name = 'PatchError'; } }
function toLines(text) {
  if (text === '') return [];
  const parts = text.split('\n');
  const lines = [];
  if (parts[parts.length - 1] === '') { parts.pop(); for (const p of parts) lines.push({ t: p, e: true }); }
  else { for (let i = 0; i < parts.length; i++) lines.push({ t: parts[i], e: i < parts.length - 1 }); }
  return lines;
}
const same = (x, y) => x.t === y.t && x.e === y.e;
function diff(a, b, opts) {
  if (typeof a !== 'string' || typeof b !== 'string') throw new TypeError('strings');
  const o = Object.assign({ context: 3, aName: 'a', bName: 'b' }, opts || {});
  if (!Number.isInteger(o.context) || o.context < 0) throw new RangeError('context');
  const A = toLines(a), B = toLines(b);
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = same(A[i], B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && same(A[i], B[j])) { ops.push([' ', A[i]]); i++; j++; }
    else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) { ops.push(['-', A[i]]); i++; }
    else { ops.push(['+', B[j]]); j++; }
  }
  const ch = [];
  ops.forEach((op, k) => { if (op[0] !== ' ') ch.push(k); });
  if (!ch.length) return '';
  const groups = [[ch[0], ch[0]]];
  for (let k = 1; k < ch.length; k++) {
    const g = groups[groups.length - 1];
    if (ch[k] - g[1] - 1 <= 2 * o.context) g[1] = ch[k]; else groups.push([ch[k], ch[k]]);
  }
  let out = `--- ${o.aName}\n+++ ${o.bName}\n`;
  for (const [f, l] of groups) {
    const s = Math.max(0, f - o.context), e = Math.min(ops.length - 1, l + o.context);
    let oc = 0, nc = 0, ob = 0, nb = 0;
    for (let k = 0; k < s; k++) { if (ops[k][0] !== '+') ob++; if (ops[k][0] !== '-') nb++; }
    let body = '';
    for (let k = s; k <= e; k++) {
      const [p, line] = ops[k];
      if (p !== '+') oc++;
      if (p !== '-') nc++;
      body += p + line.t + '\n' + (line.e ? '' : '\\ No newline at end of file\n');
    }
    const rng = (st, c) => (c === 0 ? `${st}${',0'}` : c === 1 ? `${st + 1}` : `${st + 1},${c}`);
    const r = (st, c) => (c === 0 ? `${st},0` : c === 1 ? `${st + 1}` : `${st + 1},${c}`);
    out += `@@ -${r(ob, oc)} +${r(nb, nc)} @@\n` + body;
  }
  return out;
}
function applyPatch(text, patch) {
  if (typeof text !== 'string' || typeof patch !== 'string') throw new TypeError('strings');
  const pl = patch.split('\n');
  if (pl[pl.length - 1] === '') pl.pop();
  const src = toLines(text);
  let i = 0;
  while (i < pl.length && !pl[i].startsWith('@@')) i++;
  const out = [];
  let pos = 0;
  while (i < pl.length) {
    const hm = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(pl[i]);
    if (!hm) throw new PatchError('bad header');
    const oldStart = +hm[1], oldCount = hm[2] === undefined ? 1 : +hm[2], newCount = hm[4] === undefined ? 1 : +hm[4];
    i++;
    let oL = oldCount, nL = newCount;
    const body = [];
    while (oL > 0 || nL > 0) {
      const line = pl[i];
      if (line === undefined) throw new PatchError('short hunk');
      const c = line[0];
      if (c === ' ') { oL--; nL--; } else if (c === '-') oL--; else if (c === '+') nL--; else throw new PatchError('bad line');
      if (oL < 0 || nL < 0) throw new PatchError('too many lines');
      body.push({ c, t: line.slice(1), e: true });
      i++;
      if (pl[i] !== undefined && pl[i][0] === '\\') { body[body.length - 1].e = false; i++; }
    }
    if (i < pl.length && !pl[i].startsWith('@@')) throw new PatchError('garbage');
    const idx = oldCount === 0 ? oldStart : oldStart - 1;
    if (idx < 0 || idx < pos || idx + oldCount > src.length) throw new PatchError('position');
    for (let k = pos; k < idx; k++) out.push(src[k]);
    let q = idx;
    for (const b of body) {
      if (b.c === ' ' || b.c === '-') { if (!same(src[q], b)) throw new PatchError('mismatch'); q++; }
      if (b.c === ' ' || b.c === '+') out.push({ t: b.t, e: b.e });
    }
    pos = q;
  }
  for (let k = pos; k < src.length; k++) out.push(src[k]);
  for (let k = 0; k < out.length - 1; k++) if (!out[k].e) throw new PatchError('unterminated in middle');
  return out.map(l => l.t + (l.e ? '\n' : '')).join('');
}
module.exports = { diff, applyPatch, PatchError };
