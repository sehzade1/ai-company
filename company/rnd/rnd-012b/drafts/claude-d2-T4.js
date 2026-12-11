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

const key = (l) => (l.nl ? l.t + '\n' : l.t);

function diff(a, b, opts) {
  if (typeof a !== 'string' || typeof b !== 'string') throw new TypeError('a and b must be strings');
  const o = opts == null ? {} : opts;
  const context = o.context === undefined ? 3 : o.context;
  const aName = o.aName === undefined ? 'a' : o.aName;
  const bName = o.bName === undefined ? 'b' : o.bName;
  if (typeof context !== 'number' || !Number.isInteger(context) || context < 0) {
    throw new RangeError('context must be a non-negative integer');
  }
  const A = splitLines(a), B = splitLines(b);
  const ka = A.map(key), kb = B.map(key);
  const n = ka.length, m = kb.length;
  const W = m + 1;
  const L = new Int32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i * W + j] = ka[i] === kb[j]
        ? L[(i + 1) * W + j + 1] + 1
        : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    }
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (ka[i] === kb[j]) { ops.push({ p: ' ', l: A[i] }); i++; j++; }
    else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) { ops.push({ p: '-', l: A[i] }); i++; }
    else { ops.push({ p: '+', l: B[j] }); j++; }
  }
  while (i < n) ops.push({ p: '-', l: A[i++] });
  while (j < m) ops.push({ p: '+', l: B[j++] });

  const changes = [];
  for (let k = 0; k < ops.length; k++) if (ops[k].p !== ' ') changes.push(k);
  if (changes.length === 0) return '';

  // group changes into hunks
  const groups = [];
  let cur = [changes[0], changes[0]];
  for (let k = 1; k < changes.length; k++) {
    if (changes[k] - changes[k - 1] - 1 <= 2 * context) cur[1] = changes[k];
    else { groups.push(cur); cur = [changes[k], changes[k]]; }
  }
  groups.push(cur);

  // prefix counts of old/new lines before each op index
  const oldBefore = new Array(ops.length + 1).fill(0);
  const newBefore = new Array(ops.length + 1).fill(0);
  for (let k = 0; k < ops.length; k++) {
    oldBefore[k + 1] = oldBefore[k] + (ops[k].p !== '+' ? 1 : 0);
    newBefore[k + 1] = newBefore[k] + (ops[k].p !== '-' ? 1 : 0);
  }

  let out = '--- ' + aName + '\n+++ ' + bName + '\n';
  for (const [f, l] of groups) {
    const s = Math.max(0, f - context);
    const e = Math.min(ops.length - 1, l + context);
    const oc = oldBefore[e + 1] - oldBefore[s];
    const nc = newBefore[e + 1] - newBefore[s];
    const os = oc === 0 ? oldBefore[s] : oldBefore[s] + 1;
    const ns = nc === 0 ? newBefore[s] : newBefore[s] + 1;
    const fmt = (st, c) => st + (c === 1 ? '' : ',' + c);
    out += '@@ -' + fmt(os, oc) + ' +' + fmt(ns, nc) + ' @@\n';
    for (let k = s; k <= e; k++) {
      out += ops[k].p + ops[k].l.t + '\n';
      if (!ops[k].l.nl) out += '\\ No newline at end of file\n';
    }
  }
  return out;
}

function applyPatch(text, patch) {
  if (typeof text !== 'string' || typeof patch !== 'string') throw new TypeError('text and patch must be strings');
  const pl = patch.split('\n');
  if (patch.endsWith('\n')) pl.pop();

  let idx = 0;
  while (idx < pl.length && !pl[idx].startsWith('@@')) idx++;

  const hunks = [];
  const HDR = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
  while (idx < pl.length) {
    const line = pl[idx];
    if (!line.startsWith('@@')) throw new PatchError('Unexpected line in patch: ' + line);
    const mm = HDR.exec(line);
    if (!mm) throw new PatchError('Malformed hunk header: ' + line);
    const oldStart = parseInt(mm[1], 10);
    const oldCount = mm[2] === undefined ? 1 : parseInt(mm[2], 10);
    const newCount = mm[4] === undefined ? 1 : parseInt(mm[4], 10);
    idx++;
    const oldLines = [], newLines = [];
    let oldRead = 0, newRead = 0;
    while (oldRead < oldCount || newRead < newCount) {
      if (idx >= pl.length) throw new PatchError('Hunk body ends too early');
      const bl = pl[idx];
      const c = bl.charAt(0);
      const entry = { t: bl.slice(1), nl: true };
      if (c === ' ') {
        if (oldRead >= oldCount || newRead >= newCount) throw new PatchError('Hunk has too many lines');
        oldRead++; newRead++;
      } else if (c === '-') {
        if (oldRead >= oldCount) throw new PatchError('Hunk has too many lines');
        oldRead++;
      } else if (c === '+') {
        if (newRead >= newCount) throw new PatchError('Hunk has too many lines');
        newRead++;
      } else {
        throw new PatchError('Invalid hunk line: ' + bl);
      }
      idx++;
      if (idx < pl.length && pl[idx].startsWith('\\')) {
        entry.nl = false;
        idx++;
      }
      if (c === ' ') { oldLines.push(entry); newLines.push({ t: entry.t, nl: entry.nl }); }
      else if (c === '-') oldLines.push(entry);
      else newLines.push(entry);
    }
    if (idx < pl.length && !pl[idx].startsWith('@@')) {
      throw new PatchError('Unexpected line after hunk: ' + pl[idx]);
    }
    hunks.push({ oldStart, oldCount, oldLines, newLines });
  }

  const orig = splitLines(text);
  const res = [];
  let pos = 0;
  for (const h of hunks) {
    let start;
    if (h.oldCount > 0) {
      if (h.oldStart === 0) throw new PatchError('Invalid hunk start 0');
      start = h.oldStart - 1;
    } else {
      start = h.oldStart;
    }
    if (start < pos) throw new PatchError('Hunks out of order or overlapping');
    if (start + h.oldCount > orig.length) throw new PatchError('Hunk runs past end of text');
    for (let k = 0; k < h.oldCount; k++) {
      const o = orig[start + k], e = h.oldLines[k];
      if (o.t !== e.t || o.nl !== e.nl) throw new PatchError('Hunk does not apply at line ' + (start + k + 1));
    }
    for (let k = pos; k < start; k++) res.push(orig[k]);
    for (const nl of h.newLines) res.push(nl);
    pos = start + h.oldCount;
  }
  for (let k = pos; k < orig.length; k++) res.push(orig[k]);

  let outText = '';
  for (let k = 0; k < res.length; k++) {
    if (!res[k].nl && k !== res.length - 1) throw new PatchError('Unterminated line in the middle of the result');
    outText += res[k].t + (res[k].nl ? '\n' : '');
  }
  return outText;
}

module.exports = { diff, applyPatch, PatchError };
