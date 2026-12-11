'use strict';

class PatchError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PatchError';
  }
}

// A line is represented by its key: text + '\n' if terminated, text alone if unterminated.
function splitLines(text) {
  if (text === '') return [];
  const parts = text.split('\n');
  const out = [];
  for (let i = 0; i < parts.length - 1; i++) out.push(parts[i] + '\n');
  const last = parts[parts.length - 1];
  if (last !== '') out.push(last);
  return out;
}

function fmtLine(prefix, key) {
  if (key.endsWith('\n')) return prefix + key;
  return prefix + key + '\n\\ No newline at end of file\n';
}

function diff(a, b, opts) {
  if (typeof a !== 'string' || typeof b !== 'string') throw new TypeError('a and b must be strings');
  const o = opts == null ? {} : opts;
  const context = o.context === undefined ? 3 : o.context;
  if (typeof context !== 'number' || !Number.isInteger(context) || context < 0) throw new RangeError('context must be a non-negative integer');
  const aName = o.aName === undefined ? 'a' : o.aName;
  const bName = o.bName === undefined ? 'b' : o.bName;

  const A = splitLines(a), Bl = splitLines(b);
  const n = A.length, m = Bl.length;
  const W = m + 1;
  const L = new Uint32Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i * W + j] = A[i] === Bl[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    }
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === Bl[j]) { ops.push([' ', A[i]]); i++; j++; }
    else if (L[(i + 1) * W + j] >= L[i * W + j + 1]) { ops.push(['-', A[i]]); i++; }
    else { ops.push(['+', Bl[j]]); j++; }
  }
  while (i < n) ops.push(['-', A[i++]]);
  while (j < m) ops.push(['+', Bl[j++]]);

  const changes = [];
  for (let k = 0; k < ops.length; k++) if (ops[k][0] !== ' ') changes.push(k);
  if (changes.length === 0) return '';

  // group changes
  const groups = [];
  let gs = changes[0], ge = changes[0];
  for (let k = 1; k < changes.length; k++) {
    const gap = changes[k] - ge - 1;
    if (gap <= 2 * context) ge = changes[k];
    else { groups.push([gs, ge]); gs = ge = changes[k]; }
  }
  groups.push([gs, ge]);

  // prefix counts of old/new lines
  const oldBefore = new Array(ops.length + 1), newBefore = new Array(ops.length + 1);
  oldBefore[0] = 0; newBefore[0] = 0;
  for (let k = 0; k < ops.length; k++) {
    oldBefore[k + 1] = oldBefore[k] + (ops[k][0] !== '+' ? 1 : 0);
    newBefore[k + 1] = newBefore[k] + (ops[k][0] !== '-' ? 1 : 0);
  }

  const fmtRange = (start, count) => (count === 1 ? String(start) : start + ',' + count);
  let out = '--- ' + aName + '\n+++ ' + bName + '\n';
  for (const [s, e] of groups) {
    const hs = Math.max(0, s - context);
    const he = Math.min(ops.length - 1, e + context);
    const oldCount = oldBefore[he + 1] - oldBefore[hs];
    const newCount = newBefore[he + 1] - newBefore[hs];
    const oldStart = oldCount > 0 ? oldBefore[hs] + 1 : oldBefore[hs];
    const newStart = newCount > 0 ? newBefore[hs] + 1 : newBefore[hs];
    out += '@@ -' + fmtRange(oldStart, oldCount) + ' +' + fmtRange(newStart, newCount) + ' @@\n';
    for (let k = hs; k <= he; k++) out += fmtLine(ops[k][0], ops[k][1]);
  }
  return out;
}

const HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function applyPatch(text, patch) {
  if (typeof text !== 'string' || typeof patch !== 'string') throw new TypeError('text and patch must be strings');
  const lines = patch.split('\n');
  if (patch.endsWith('\n')) lines.pop();
  let idx = 0;
  while (idx < lines.length && !lines[idx].startsWith('@@')) idx++;
  if (idx >= lines.length) return text;

  const hunks = [];
  while (idx < lines.length) {
    const hl = lines[idx];
    if (!hl.startsWith('@@')) throw new PatchError('Unexpected line in patch');
    const mm = HEADER_RE.exec(hl);
    if (!mm) throw new PatchError('Malformed hunk header');
    const oldStart = Number(mm[1]);
    const oldCount = mm[2] === undefined ? 1 : Number(mm[2]);
    const newCount = mm[4] === undefined ? 1 : Number(mm[4]);
    idx++;
    const oldLines = [], newLines = [];
    let oldRead = 0, newRead = 0;
    while (oldRead < oldCount || newRead < newCount) {
      if (idx >= lines.length) throw new PatchError('Hunk body ended too early');
      const line = lines[idx];
      const c = line.charAt(0);
      let isOld = false, isNew = false;
      if (c === ' ') { isOld = true; isNew = true; }
      else if (c === '-') isOld = true;
      else if (c === '+') isNew = true;
      else throw new PatchError('Invalid hunk line');
      if ((isOld && oldRead >= oldCount) || (isNew && newRead >= newCount)) throw new PatchError('Too many hunk lines');
      idx++;
      let term = true;
      if (idx < lines.length && lines[idx].charAt(0) === '\\') { term = false; idx++; }
      const key = line.slice(1) + (term ? '\n' : '');
      if (isOld) { oldLines.push(key); oldRead++; }
      if (isNew) { newLines.push(key); newRead++; }
    }
    if (idx < lines.length && !lines[idx].startsWith('@@')) throw new PatchError('Unexpected line after hunk');
    hunks.push({ oldStart, oldCount, oldLines, newLines });
  }

  const orig = splitLines(text);
  const result = [];
  let cursor = 0;
  for (const h of hunks) {
    let pos;
    if (h.oldCount > 0) {
      if (h.oldStart === 0) throw new PatchError('Invalid oldStart');
      pos = h.oldStart - 1;
    } else {
      pos = h.oldStart;
    }
    if (pos < cursor) throw new PatchError('Hunks out of order or overlapping');
    if (pos + h.oldCount > orig.length) throw new PatchError('Hunk runs past end of text');
    for (let k = 0; k < h.oldCount; k++) {
      if (orig[pos + k] !== h.oldLines[k]) throw new PatchError('Hunk does not match');
    }
    for (let k = cursor; k < pos; k++) result.push(orig[k]);
    for (const l of h.newLines) result.push(l);
    cursor = pos + h.oldCount;
  }
  for (let k = cursor; k < orig.length; k++) result.push(orig[k]);
  for (let k = 0; k < result.length - 1; k++) {
    if (!result[k].endsWith('\n')) throw new PatchError('Unterminated line not at end');
  }
  return result.join('');
}

module.exports = { diff, applyPatch, PatchError };
