'use strict';

class PatchError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PatchError';
  }
}

function splitLines(text) {
  if (text === '') {
    return [];
  }
  const terminatedAll = text.endsWith('\n');
  const raw = text.split('\n');
  if (terminatedAll) {
    raw.pop();
  }
  const lines = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    lines[i] = {
      text: raw[i],
      terminated: i < raw.length - 1 || terminatedAll,
    };
  }
  return lines;
}

function linesEqual(a, b) {
  return a.text === b.text && a.terminated === b.terminated;
}

function joinLines(lines) {
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    out += lines[i].text;
    if (lines[i].terminated) {
      out += '\n';
    }
  }
  return out;
}

function formatRange(start, count) {
  return count === 1 ? String(start) : `${start},${count}`;
}

function formatDiffLine(prefix, line) {
  let out = `${prefix}${line.text}\n`;
  if (!line.terminated) {
    out += '\\ No newline at end of file\n';
  }
  return out;
}

function diff(a, b, opts) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    throw new TypeError('a and b must be strings');
  }
  const { context = 3, aName = 'a', bName = 'b' } = opts == null ? {} : opts;
  if (!Number.isInteger(context) || context < 0) {
    throw new RangeError('context must be a non-negative integer');
  }

  const A = splitLines(a);
  const B = splitLines(b);
  const n = A.length;
  const m = B.length;

  const L = new Array(n + 1);
  for (let i = 0; i <= n; i++) {
    L[i] = new Int32Array(m + 1);
  }
  for (let i = n - 1; i >= 0; i--) {
    const row = L[i];
    const nextRow = L[i + 1];
    const lineA = A[i];
    for (let j = m - 1; j >= 0; j--) {
      if (linesEqual(lineA, B[j])) {
        row[j] = 1 + nextRow[j + 1];
      } else {
        row[j] = nextRow[j] >= row[j + 1] ? nextRow[j] : row[j + 1];
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (linesEqual(A[i], B[j])) {
      ops.push({ type: ' ', line: A[i], aIdx: i, bIdx: j });
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) {
      ops.push({ type: '-', line: A[i], aIdx: i, bIdx: j });
      i++;
    } else {
      ops.push({ type: '+', line: B[j], aIdx: i, bIdx: j });
      j++;
    }
  }
  while (i < n) {
    ops.push({ type: '-', line: A[i], aIdx: i, bIdx: j });
    i++;
  }
  while (j < m) {
    ops.push({ type: '+', line: B[j], aIdx: i, bIdx: j });
    j++;
  }

  const changeIndices = [];
  for (let k = 0; k < ops.length; k++) {
    if (ops[k].type !== ' ') {
      changeIndices.push(k);
    }
  }
  if (changeIndices.length === 0) {
    return '';
  }

  const hunks = [];
  let groupStart = changeIndices[0];
  let groupEnd = changeIndices[0];
  for (let c = 1; c < changeIndices.length; c++) {
    const idx = changeIndices[c];
    if (idx - groupEnd - 1 <= 2 * context) {
      groupEnd = idx;
    } else {
      hunks.push([
        Math.max(0, groupStart - context),
        Math.min(ops.length - 1, groupEnd + context),
      ]);
      groupStart = idx;
      groupEnd = idx;
    }
  }
  hunks.push([
    Math.max(0, groupStart - context),
    Math.min(ops.length - 1, groupEnd + context),
  ]);

  let out = `--- ${aName}\n+++ ${bName}\n`;
  for (let h = 0; h < hunks.length; h++) {
    const [hStart, hEnd] = hunks[h];
    let oldCount = 0;
    let newCount = 0;
    let body = '';
    for (let k = hStart; k <= hEnd; k++) {
      const op = ops[k];
      if (op.type === ' ') {
        oldCount++;
        newCount++;
      } else if (op.type === '-') {
        oldCount++;
      } else {
        newCount++;
      }
      body += formatDiffLine(op.type, op.line);
    }
    const oldStart = oldCount > 0 ? ops[hStart].aIdx + 1 : ops[hStart].aIdx;
    const newStart = newCount > 0 ? ops[hStart].bIdx + 1 : ops[hStart].bIdx;
    out += `@@ -${formatRange(oldStart, oldCount)} +${formatRange(newStart, newCount)} @@\n`;
    out += body;
  }
  return out;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function parsePatch(patch) {
  const patchLines = patch.split('\n');
  if (patch.endsWith('\n')) {
    patchLines.pop();
  }

  let p = 0;
  while (p < patchLines.length && !patchLines[p].startsWith('@@')) {
    p++;
  }
  if (p === patchLines.length) {
    return [];
  }

  const hunks = [];
  while (p < patchLines.length) {
    const headerLine = patchLines[p++];
    const match = HUNK_HEADER_RE.exec(headerLine);
    if (!match) {
      throw new PatchError(`Invalid hunk header: ${headerLine}`);
    }
    const oldStart = Number(match[1]);
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);

    let oldRead = 0;
    let newRead = 0;
    const entries = [];
    let lastEntry = null;

    while (oldRead < oldCount || newRead < newCount) {
      if (p >= patchLines.length) {
        throw new PatchError('Unexpected end of patch inside hunk');
      }
      const line = patchLines[p++];
      if (line.length === 0) {
        throw new PatchError('Unexpected empty line inside hunk');
      }
      const prefix = line[0];
      if (prefix === ' ') {
        oldRead++;
        newRead++;
        if (oldRead > oldCount || newRead > newCount) {
          throw new PatchError('Hunk body exceeds declared line count');
        }
        lastEntry = { op: ' ', line: { text: line.slice(1), terminated: true } };
        entries.push(lastEntry);
      } else if (prefix === '-') {
        oldRead++;
        if (oldRead > oldCount) {
          throw new PatchError('Hunk body exceeds declared old line count');
        }
        lastEntry = { op: '-', line: { text: line.slice(1), terminated: true } };
        entries.push(lastEntry);
      } else if (prefix === '+') {
        newRead++;
        if (newRead > newCount) {
          throw new PatchError('Hunk body exceeds declared new line count');
        }
        lastEntry = { op: '+', line: { text: line.slice(1), terminated: true } };
        entries.push(lastEntry);
      } else if (prefix === '\\') {
        if (lastEntry === null) {
          throw new PatchError('Unexpected "\\" marker in hunk');
        }
        lastEntry.line.terminated = false;
        lastEntry = null;
      } else {
        throw new PatchError(`Unexpected line in hunk: ${line}`);
      }
    }

    if (p < patchLines.length && patchLines[p].startsWith('\\')) {
      if (lastEntry === null) {
        throw new PatchError('Unexpected "\\" marker after hunk');
      }
      lastEntry.line.terminated = false;
      lastEntry = null;
      p++;
    }

    if (p < patchLines.length && !patchLines[p].startsWith('@@')) {
      throw new PatchError(`Unexpected trailing line after hunk: ${patchLines[p]}`);
    }

    hunks.push({ oldStart, oldCount, newCount, entries });
  }

  return hunks;
}

function applyPatch(text, patch) {
  if (typeof text !== 'string' || typeof patch !== 'string') {
    throw new TypeError('text and patch must be strings');
  }

  const hunks = parsePatch(patch);
  if (hunks.length === 0) {
    return text;
  }

  const origLines = splitLines(text);
  const result = [];
  let cursor = 0;

  for (let h = 0; h < hunks.length; h++) {
    const { oldStart, oldCount, entries } = hunks[h];
    if (oldCount > 0 && oldStart === 0) {
      throw new PatchError('Invalid hunk: oldStart is 0 with oldCount > 0');
    }

    const origIdx = oldCount === 0 ? oldStart : oldStart - 1;
    if (origIdx < cursor) {
      throw new PatchError('Hunks are out of order or overlapping');
    }
    if (origIdx + oldCount > origLines.length) {
      throw new PatchError('Hunk runs past end of text');
    }

    for (let k = cursor; k < origIdx; k++) {
      result.push(origLines[k]);
    }

    let checkIdx = origIdx;
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e];
      if (entry.op === ' ' || entry.op === '-') {
        if (!linesEqual(origLines[checkIdx], entry.line)) {
          throw new PatchError(`Hunk failed to match at line ${checkIdx + 1}`);
        }
        checkIdx++;
      }
      if (entry.op === ' ' || entry.op === '+') {
        result.push(entry.line);
      }
    }

    cursor = origIdx + oldCount;
  }

  for (let k = cursor; k < origLines.length; k++) {
    result.push(origLines[k]);
  }

  for (let i = 0; i < result.length - 1; i++) {
    if (!result[i].terminated) {
      throw new PatchError('Unterminated line is not the last line of the result');
    }
  }

  return joinLines(result);
}

module.exports = { diff, applyPatch, PatchError };
