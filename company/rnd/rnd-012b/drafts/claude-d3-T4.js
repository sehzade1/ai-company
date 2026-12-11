'use strict';

class PatchError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PatchError';
  }
}

function splitLines(text) {
  if (text === '') return [];
  const parts = text.split('\n');
  const lines = [];
  if (text.endsWith('\n')) {
    parts.pop();
    for (const p of parts) lines.push({ t: p, nl: true });
  } else {
    for (let i = 0; i < parts.length; i++) lines.push({ t: parts[i], nl: i < parts.length - 1 });
  }
  return lines;
}

const keyOf = (l) => (l.nl ? l.t + '\n' : l.t + '\u0000');

function fmtRange(start, count) {
  return count === 1 ? String(start) : start + ',' + count;
}

function diff(a, b, opts) {
  if (typeof a !== 'string' || typeof b !== 'string') throw new TypeError('a and b must be strings');
  if (opts === undefined || opts === null) opts = {};
  let context = opts.context === undefined ? 3 : opts.context;
  const aName = opts.aName === undefined ? 'a' : opts.aName;
  const bName = opts.bName === undefined ? 'b' : opts.bName;
  if (typeof context !== 'number' || !Number.isInteger(context) || context < 0) {
    throw new RangeError('context must be a non-negative integer');
  }
  const A = splitLines(a);
  const B = splitLines(b);
  const n = A.length, m = B.length;
  const KA = A.map(keyOf), KB = B.map(keyOf);

  let same = n === m;
  if (same) for (let i = 0; i < n; i++) if (KA[i] !== KB[i]) { same = false; break; }
  if (same) return '';

  const W = m + 1;
  const L = new Uint32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (KA[i] === KB[j]) L[i * W + j] = L[(i + 1) * W + j + 1] + 1;
      else {
        const x = L[(i + 1) * W + j], y = L[i * W + j + 1];
        L[i * W + j] = x >= y ? x : y;
      }
    }
  }

  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (KA[i] === KB[j]) { ops.push({ c: ' ', l: A[i] }); i++; j++; }
    else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) { ops.push({ c: '-', l: A[i] }); i++; }
    else { ops.push({ c: '+', l: B[j] }); j++; }
  }
  while (i < n) { ops.push({ c: '-', l: A[i++] }); }
  while (j < m) { ops.push({ c: '+', l: B[j++] }); }

  const changes = [];
  for (let k = 0; k < ops.length; k++) if (ops[k].c !== ' ') changes.push(k);

  // group changes
  const groups = [];
  let gs = changes[0], ge = changes[0];
  for (let k = 1; k < changes.length; k++) {
    const gap = changes[k] - ge - 1;
    if (gap <= 2 * context) ge = changes[k];
    else { groups.push([gs, ge]); gs = changes[k]; ge = changes[k]; }
  }
  groups.push([gs, ge]);

  // prefix counts
  const oldBefore = new Array(ops.length + 1).fill(0);
  const newBefore = new Array(ops.length + 1).fill(0);
  for (let k = 0; k < ops.length; k++) {
    oldBefore[k + 1] = oldBefore[k] + (ops[k].c !== '+' ? 1 : 0);
    newBefore[k + 1] = newBefore[k] + (ops[k].c !== '-' ? 1 : 0);
  }

  let out = '--- ' + aName + '\n+++ ' + bName + '\n';
  for (const [first, last] of groups) {
    const s = Math.max(0, first - context);
    const e = Math.min(ops.length, last + 1 + context);
    const oldCount = oldBefore[e] - oldBefore[s];
    const newCount = newBefore[e] - newBefore[s];
    const oldStart = oldCount === 0 ? oldBefore[s] : oldBefore[s] + 1;
    const newStart = newCount === 0 ? newBefore[s] : newBefore[s] + 1;
    out += '@@ -' + fmtRange(oldStart, oldCount) + ' +' + fmtRange(newStart, newCount) + ' @@\n';
    for (let k = s; k < e; k++) {
      const o = ops[k];
      out += o.c + o.l.t + '\n';
      if (!o.l.nl) out += '\\ No newline at end of file\n';
    }
  }
  return out;
}

const HEADER_RE = /^@@ -([0-9]+)(?:,([0-9]+))? \+([0-9]+)(?:,([0-9]+))? @@/;

function applyPatch(text, patch) {
  if (typeof text !== 'string' || typeof patch !== 'string') {
    throw new TypeError('text and patch must be strings');
  }
  const pl = patch.split('\n');
  if (patch.endsWith('\n')) pl.pop();

  let idx = 0;
  while (idx < pl.length && !pl[idx].startsWith('@@')) idx++;

  const hunks = [];
  while (idx < pl.length) {
    const line = pl[idx];
    if (!line.startsWith('@@')) throw new PatchError('Expected hunk header');
    const hm = HEADER_RE.exec(line);
    if (!hm) throw new PatchError('Malformed hunk header: ' + line);
    const oldStart = Number(hm[1]);
    const oldCount = hm[2] === undefined ? 1 : Number(hm[2]);
    const newCount = hm[4] === undefined ? 1 : Number(hm[4]);
    idx++;
    const oldLines = [], newLines = [];
    let oldRead = 0, newRead = 0;
    const markerCheck = (entries) => {
      if (idx < pl.length && pl[idx].startsWith('\\')) {
        for (const e of entries) e.nl = false;
        idx++;
      }
    };
    while (oldRead < oldCount || newRead < newCount) {
      if (idx >= pl.length) throw new PatchError('Hunk body ends too early');
      const bl = pl[idx];
      const ch = bl[0];
      const t = bl.slice(1);
      idx++;
      if (ch === ' ') {
        if (oldRead >= oldCount || newRead >= newCount) throw new PatchError('Too many lines in hunk');
        const o = { t, nl: true }, nw = { t, nl: true };
        oldLines.push(o); newLines.push(nw);
        oldRead++; newRead++;
        markerCheck([o, nw]);
      } else if (ch === '-') {
        if (oldRead >= oldCount) throw new PatchError('Too many lines in hunk');
        const o = { t, nl: true };
        oldLines.push(o);
        oldRead++;
        markerCheck([o]);
      } else if (ch === '+') {
        if (newRead >= newCount) throw new PatchError('Too many lines in hunk');
        const nw = { t, nl: true };
        newLines.push(nw);
        newRead++;
        markerCheck([nw]);
      } else {
        throw new PatchError('Invalid hunk body line');
      }
    }
    if (idx < pl.length && !pl[idx].startsWith('@@')) {
      throw new PatchError('Unexpected line after hunk');
    }
    hunks.push({ oldStart, oldCount, oldLines, newLines });
  }

  if (hunks.length === 0) return text;

  const orig = splitLines(text);
  const result = [];
  let pos = 0;
  for (const h of hunks) {
    let s;
    if (h.oldCount > 0) {
      if (h.oldStart === 0) throw new PatchError('oldStart is 0 with non-empty old side');
      s = h.oldStart - 1;
    } else {
      s = h.oldStart;
    }
    if (s < pos) throw new PatchError('Hunks out of order or overlapping');
    if (s + h.oldCount > orig.length) throw new PatchError('Hunk runs past end of text');
    for (let k = 0; k < h.oldCount; k++) {
      const o = orig[s + k], e = h.oldLines[k];
      if (o.t !== e.t || o.nl !== e.nl) throw new PatchError('Hunk does not match at line ' + (s + k + 1));
    }
    for (let k = pos; k < s; k++) result.push(orig[k]);
    for (const nl of h.newLines) result.push(nl);
    pos = s + h.oldCount;
  }
  for (let k = pos; k < orig.length; k++) result.push(orig[k]);

  let outText = '';
  for (let k = 0; k < result.length; k++) {
    if (!result[k].nl && k !== result.length - 1) {
      throw new PatchError('Unterminated line in the middle of the result');
    }
    outText += result[k].t + (result[k].nl ? '\n' : '');
  }
  return outText;
}

module.exports = { diff, applyPatch, PatchError };
