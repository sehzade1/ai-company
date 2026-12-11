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
  const parts = text.split('\n');
  const endsWithNewline = text.endsWith('\n');
  const count = endsWithNewline ? parts.length - 1 : parts.length;
  const lines = new Array(count);
  for (let i = 0; i < count; i++) {
    lines[i] = {
      text: parts[i],
      terminated: i < count - 1 || endsWithNewline,
    };
  }
  return lines;
}

function joinLines(lines) {
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    out += lines[i].terminated ? lines[i].text + '\n' : lines[i].text;
  }
  return out;
}

function linesEqual(a, b) {
  return a.text === b.text && a.terminated === b.terminated;
}

function formatRange(start, count) {
  return count === 1 ? `${start}` : `${start},${count}`;
}

function emitDiffLine(prefix, line) {
  let out = `${prefix}${line.text}\n`;
  if (!line.terminated) {
    out += '\\ No newline at end of file\n';
  }
  return out;
}

function diff(a, b, opts) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    throw new TypeError('diff inputs must be strings');
  }
  const { context = 3, aName = 'a', bName = 'b' } = opts == null ? {} : opts;
  if (!Number.isInteger(context) || context < 0) {
    throw new RangeError('context must be a non-negative integer');
  }

  const A = splitLines(a);
  const B = splitLines(b);
  const n = A.length;
  const m = B.length;

  let prefix = 0;
  while (prefix < n && prefix < m && linesEqual(A[prefix], B[prefix])) {
    prefix++;
  }
  if (prefix === n && prefix === m) {
    return '';
  }

  const ops = [];
  for (let i = 0; i < prefix; i++) {
    ops.push({ type: ' ', line: A[i], aBefore: i, bBefore: i });
  }

  const remN = n - prefix;
  const remM = m - prefix;

  if (remN > 0 && remM > 0) {
    const stride = remM + 1;
    const L = new Int32Array((remN + 1) * stride);
    for (let i = remN - 1; i >= 0; i--) {
      const row = i * stride;
      const nextRow = (i + 1) * stride;
      const lineA = A[prefix + i];
      for (let j = remM - 1; j >= 0; j--) {
        if (linesEqual(lineA, B[prefix + j])) {
          L[row + j] = 1 + L[nextRow + j + 1];
        } else {
          const down = L[nextRow + j];
          const right = L[row + j + 1];
          L[row + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < remN && j < remM) {
      const aIdx = prefix + i;
      const bIdx = prefix + j;
      if (linesEqual(A[aIdx], B[bIdx])) {
        ops.push({ type: ' ', line: A[aIdx], aBefore: aIdx, bBefore: bIdx });
        i++;
        j++;
      } else if (L[(i + 1) * stride + j] >= L[i * stride + j + 1]) {
        ops.push({ type: '-', line: A[aIdx], aBefore: aIdx, bBefore: bIdx });
        i++;
      } else {
        ops.push({ type: '+', line: B[bIdx], aBefore: aIdx, bBefore: bIdx });
        j++;
      }
    }
    while (i < remN) {
      const aIdx = prefix + i;
      ops.push({ type: '-', line: A[aIdx], aBefore: aIdx, bBefore: m });
      i++;
    }
    while (j < remM) {
      const bIdx = prefix + j;
      ops.push({ type: '+', line: B[bIdx], aBefore: n, bBefore: bIdx });
      j++;
    }
  } else {
    for (let i = prefix; i < n; i++) {
      ops.push({ type: '-', line: A[i], aBefore: i, bBefore: prefix });
    }
    for (let j = prefix; j < m; j++) {
      ops.push({ type: '+', line: B[j], aBefore: prefix, bBefore: j });
    }
  }

  const hunks = [];
  let hunkStart = -1;
  let lastChange = -1;

  for (let k = 0; k < ops.length; k++) {
    if (ops[k].type !== ' ') {
      if (hunkStart === -1) {
        hunkStart = Math.max(0, k - context);
      } else if (k - lastChange - 1 > 2 * context) {
        hunks.push([hunkStart, Math.min(ops.length - 1, lastChange + context)]);
        hunkStart = Math.max(0, k - context);
      }
      lastChange = k;
    }
  }
  if (hunkStart !== -1) {
    hunks.push([hunkStart, Math.min(ops.length - 1, lastChange + context)]);
  }

  let out = `--- ${aName}\n+++ ${bName}\n`;
  for (let h = 0; h < hunks.length; h++) {
    const [startOp, endOp] = hunks[h];
    const aBefore = ops[startOp].aBefore;
    const bBefore = ops[startOp].bBefore;
    let oldCount = 0;
    let newCount = 0;
    let body = '';

    for (let k = startOp; k <= endOp; k++) {
      const op = ops[k];
      if (op.type === ' ') {
        oldCount++;
        newCount++;
      } else if (op.type === '-') {
        oldCount++;
      } else {
        newCount++;
      }
      body += emitDiffLine(op.type, op.line);
    }

    const oldStart = oldCount === 0 ? aBefore : aBefore + 1;
    const newStart = newCount === 0 ? bBefore : bBefore + 1;
    out += `@@ -${formatRange(oldStart, oldCount)} +${formatRange(newStart, newCount)} @@\n`;
    out += body;
  }

  return out;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function parsePatch(patch) {
  const lines = patch.split('\n');
  if (patch.endsWith('\n')) {
    lines.pop();
  }

  let idx = 0;
  while (idx < lines.length && !lines[idx].startsWith('@@')) {
    idx++;
  }

  const hunks = [];
  while (idx < lines.length) {
    const headerLine = lines[idx++];
    const match = HUNK_HEADER_RE.exec(headerLine);
    if (!match) {
      throw new PatchError(`Invalid hunk header: ${headerLine}`);
    }

    const oldStart = Number(match[1]);
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newStart = Number(match[3]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);

    const oldLines = [];
    const newLines = [];
    let oldSeen = 0;
    let newSeen = 0;
    let lastOld = null;
    let lastNew = null;
    let canHaveNoNewline = false;

    while (oldSeen < oldCount || newSeen < newCount) {
      if (idx >= lines.length) {
        throw new PatchError('Unexpected end of patch inside hunk');
      }
      const line = lines[idx++];
      if (line.startsWith('\\')) {
        if (!canHaveNoNewline) {
          throw new PatchError('Unexpected "\\" line in hunk');
        }
        if (lastOld) lastOld.terminated = false;
        if (lastNew) lastNew.terminated = false;
        canHaveNoNewline = false;
        continue;
      }

      if (line.length === 0) {
        throw new PatchError('Unexpected empty line in hunk');
      }

      const prefix = line[0];
      const content = line.slice(1);
      if (prefix === ' ') {
        oldSeen++;
        newSeen++;
        if (oldSeen > oldCount || newSeen > newCount) {
          throw new PatchError('Hunk has more lines than declared in header');
        }
        lastOld = { text: content, terminated: true };
        lastNew = { text: content, terminated: true };
        oldLines.push(lastOld);
        newLines.push(lastNew);
      } else if (prefix === '-') {
        oldSeen++;
        if (oldSeen > oldCount) {
          throw new PatchError('Hunk has more old lines than declared in header');
        }
        lastOld = { text: content, terminated: true };
        lastNew = null;
        oldLines.push(lastOld);
      } else if (prefix === '+') {
        newSeen++;
        if (newSeen > newCount) {
          throw new PatchError('Hunk has more new lines than declared in header');
        }
        lastOld = null;
        lastNew = { text: content, terminated: true };
        newLines.push(lastNew);
      } else {
        throw new PatchError(`Invalid hunk line prefix: ${prefix}`);
      }
      canHaveNoNewline = true;
    }

    if (idx < lines.length && lines[idx].startsWith('\\')) {
      if (!canHaveNoNewline) {
        throw new PatchError('Unexpected "\\" line in hunk');
      }
      if (lastOld) lastOld.terminated = false;
      if (lastNew) lastNew.terminated = false;
      idx++;
    }

    if (idx < lines.length && !lines[idx].startsWith('@@')) {
      throw new PatchError(`Unexpected line after hunk: ${lines[idx]}`);
    }

    hunks.push({ oldStart, oldCount, newStart, newCount, oldLines, newLines });
  }

  return hunks;
}

function applyPatch(text, patch) {
  if (typeof text !== 'string' || typeof patch !== 'string') {
    throw new TypeError('applyPatch inputs must be strings');
  }

  const hunks = parsePatch(patch);
  if (hunks.length === 0) {
    return text;
  }

  const origLines = splitLines(text);
  const result = [];
  let cursor = 0;

  for (let h = 0; h < hunks.length; h++) {
    const hunk = hunks[h];
    if (hunk.oldCount > 0 && hunk.oldStart === 0) {
      throw new PatchError('Hunk oldStart cannot be 0 when oldCount > 0');
    }

    const startIdx = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart - 1;
    if (startIdx < cursor) {
      throw new PatchError('Hunk is out of order or overlaps previous hunk');
    }
    if (startIdx + hunk.oldCount > origLines.length) {
      throw new PatchError('Hunk runs past end of text');
    }

    for (let i = 0; i < hunk.oldCount; i++) {
      if (!linesEqual(origLines[startIdx + i], hunk.oldLines[i])) {
        throw new PatchError('Hunk context/deletion does not match target text');
      }
    }

    for (let i = cursor; i < startIdx; i++) {
      result.push(origLines[i]);
    }
    for (let i = 0; i < hunk.newLines.length; i++) {
      result.push(hunk.newLines[i]);
    }
    cursor = startIdx + hunk.oldCount;
  }

  for (let i = cursor; i < origLines.length; i++) {
    result.push(origLines[i]);
  }

  for (let i = 0; i < result.length - 1; i++) {
    if (!result[i].terminated) {
      throw new PatchError('Result contains an unterminated line before end of text');
    }
  }

  return joinLines(result);
}

module.exports = { diff, applyPatch, PatchError };
