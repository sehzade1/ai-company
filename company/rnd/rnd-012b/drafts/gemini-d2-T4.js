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
  const endsWithNewline = text.endsWith('\n');
  if (endsWithNewline) {
    parts.pop();
  }
  const lines = new Array(parts.length);
  for (let i = 0; i < parts.length; i++) {
    lines[i] = {
      text: parts[i],
      terminated: endsWithNewline || i < parts.length - 1,
    };
  }
  return lines;
}

function lineEqual(a, b) {
  return a.terminated === b.terminated && a.text === b.text;
}

function formatRange(start, count) {
  return count === 1 ? `${start}` : `${start},${count}`;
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

  let prefix = 0;
  const minLen = Math.min(A.length, B.length);
  while (prefix < minLen && lineEqual(A[prefix], B[prefix])) {
    prefix++;
  }

  if (prefix === A.length && prefix === B.length) {
    return '';
  }

  const ops = [];
  for (let p = 0; p < prefix; p++) {
    ops.push({ type: ' ', line: A[p] });
  }

  const m = A.length - prefix;
  const n = B.length - prefix;

  if (m === 0) {
    for (let j = prefix; j < B.length; j++) {
      ops.push({ type: '+', line: B[j] });
    }
  } else if (n === 0) {
    for (let i = prefix; i < A.length; i++) {
      ops.push({ type: '-', line: A[i] });
    }
  } else {
    const idMap = new Map();
    let nextId = 0;
    const getId = (line) => {
      const key = (line.terminated ? '1:' : '0:') + line.text;
      let id = idMap.get(key);
      if (id === undefined) {
        id = nextId++;
        idMap.set(key, id);
      }
      return id;
    };

    const aIds = new Int32Array(m);
    for (let i = 0; i < m; i++) aIds[i] = getId(A[prefix + i]);
    const bIds = new Int32Array(n);
    for (let j = 0; j < n; j++) bIds[j] = getId(B[prefix + j]);

    const cols = n + 1;
    const L = new Int32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i--) {
      const aId = aIds[i];
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;
      for (let j = n - 1; j >= 0; j--) {
        if (aId === bIds[j]) {
          L[rowOffset + j] = 1 + L[nextRowOffset + j + 1];
        } else {
          const down = L[nextRowOffset + j];
          const right = L[rowOffset + j + 1];
          L[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aIds[i] === bIds[j]) {
        ops.push({ type: ' ', line: A[prefix + i] });
        i++;
        j++;
      } else if (L[(i + 1) * cols + j] >= L[i * cols + j + 1]) {
        ops.push({ type: '-', line: A[prefix + i] });
        i++;
      } else {
        ops.push({ type: '+', line: B[prefix + j] });
        j++;
      }
    }
    while (i < m) {
      ops.push({ type: '-', line: A[prefix + i] });
      i++;
    }
    while (j < n) {
      ops.push({ type: '+', line: B[prefix + j] });
      j++;
    }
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

  const groups = [];
  let gStart = changeIndices[0];
  let gEnd = changeIndices[0];
  for (let k = 1; k < changeIndices.length; k++) {
    const idx = changeIndices[k];
    if (idx - gEnd - 1 <= 2 * context) {
      gEnd = idx;
    } else {
      groups.push([gStart, gEnd]);
      gStart = idx;
      gEnd = idx;
    }
  }
  groups.push([gStart, gEnd]);

  const aBefore = new Int32Array(ops.length + 1);
  const bBefore = new Int32Array(ops.length + 1);
  for (let k = 0; k < ops.length; k++) {
    const t = ops[k].type;
    aBefore[k + 1] = aBefore[k] + (t === ' ' || t === '-' ? 1 : 0);
    bBefore[k + 1] = bBefore[k] + (t === ' ' || t === '+' ? 1 : 0);
  }

  let out = `--- ${aName}\n+++ ${bName}\n`;
  for (const [firstChange, lastChange] of groups) {
    const hunkStart = Math.max(0, firstChange - context);
    const hunkEnd = Math.min(ops.length - 1, lastChange + context);

    const aConsumed = aBefore[hunkStart];
    const bConsumed = bBefore[hunkStart];
    const oldCount = aBefore[hunkEnd + 1] - aConsumed;
    const newCount = bBefore[hunkEnd + 1] - bConsumed;

    const oldStart = oldCount === 0 ? aConsumed : aConsumed + 1;
    const newStart = newCount === 0 ? bConsumed : bConsumed + 1;

    out += `@@ -${formatRange(oldStart, oldCount)} +${formatRange(newStart, newCount)} @@\n`;
    for (let k = hunkStart; k <= hunkEnd; k++) {
      const op = ops[k];
      out += `${op.type}${op.line.text}\n`;
      if (!op.line.terminated) {
        out += '\\ No newline at end of file\n';
      }
    }
  }

  return out;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

function parsePatch(patch) {
  const patchLines = patch.split('\n');
  if (patch.endsWith('\n')) {
    patchLines.pop();
  }

  let i = 0;
  while (i < patchLines.length && !patchLines[i].startsWith('@@')) {
    i++;
  }

  if (i === patchLines.length) {
    return [];
  }

  const hunks = [];
  while (i < patchLines.length) {
    const headerLine = patchLines[i];
    if (!headerLine.startsWith('@@')) {
      throw new PatchError(`Expected hunk header, got: ${headerLine}`);
    }
    const match = HUNK_HEADER_RE.exec(headerLine);
    if (!match) {
      throw new PatchError(`Malformed hunk header: ${headerLine}`);
    }
    i++;

    const oldStart = Number(match[1]);
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);

    const oldLines = [];
    const newLines = [];
    let oldRead = 0;
    let newRead = 0;
    let lastBodyLine = null;

    while (oldRead < oldCount || newRead < newCount) {
      if (i >= patchLines.length) {
        throw new PatchError('Unexpected end of patch inside hunk');
      }
      const line = patchLines[i++];
      if (line.startsWith('\\')) {
        if (!lastBodyLine) {
          throw new PatchError('Unexpected "\\" marker line');
        }
        lastBodyLine.terminated = false;
        lastBodyLine = null;
      } else if (line.startsWith(' ')) {
        oldRead++;
        newRead++;
        if (oldRead > oldCount || newRead > newCount) {
          throw new PatchError('Hunk body exceeds declared counts');
        }
        const obj = { text: line.slice(1), terminated: true };
        oldLines.push(obj);
        newLines.push(obj);
        lastBodyLine = obj;
      } else if (line.startsWith('-')) {
        oldRead++;
        if (oldRead > oldCount) {
          throw new PatchError('Hunk body exceeds declared oldCount');
        }
        const obj = { text: line.slice(1), terminated: true };
        oldLines.push(obj);
        lastBodyLine = obj;
      } else if (line.startsWith('+')) {
        newRead++;
        if (newRead > newCount) {
          throw new PatchError('Hunk body exceeds declared newCount');
        }
        const obj = { text: line.slice(1), terminated: true };
        newLines.push(obj);
        lastBodyLine = obj;
      } else {
        throw new PatchError(`Invalid hunk body line: ${line}`);
      }
    }

    if (i < patchLines.length && patchLines[i].startsWith('\\')) {
      if (!lastBodyLine) {
        throw new PatchError('Unexpected "\\" marker line');
      }
      lastBodyLine.terminated = false;
      lastBodyLine = null;
      i++;
    }

    if (i < patchLines.length && !patchLines[i].startsWith('@@')) {
      throw new PatchError(`Unexpected line after hunk: ${patchLines[i]}`);
    }

    hunks.push({ oldStart, oldCount, oldLines, newLines });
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
  const resultLines = [];
  let cursor = 0;

  for (const hunk of hunks) {
    if (hunk.oldCount === 0) {
      const insertIdx = hunk.oldStart;
      if (insertIdx < cursor) {
        throw new PatchError('Hunk starts before the end of the previous hunk');
      }
      if (insertIdx > origLines.length) {
        throw new PatchError('Hunk position past end of text');
      }
      for (let p = cursor; p < insertIdx; p++) {
        resultLines.push(origLines[p]);
      }
      for (let k = 0; k < hunk.newLines.length; k++) {
        resultLines.push(hunk.newLines[k]);
      }
      cursor = insertIdx;
    } else {
      if (hunk.oldStart === 0) {
        throw new PatchError('oldStart cannot be 0 when oldCount > 0');
      }
      const startIdx = hunk.oldStart - 1;
      if (startIdx < cursor) {
        throw new PatchError('Hunk starts before the end of the previous hunk');
      }
      if (startIdx + hunk.oldCount > origLines.length) {
        throw new PatchError('Hunk runs past end of text');
      }
      for (let k = 0; k < hunk.oldCount; k++) {
        if (!lineEqual(origLines[startIdx + k], hunk.oldLines[k])) {
          throw new PatchError('Hunk context/deletion does not match text');
        }
      }
      for (let p = cursor; p < startIdx; p++) {
        resultLines.push(origLines[p]);
      }
      for (let k = 0; k < hunk.newLines.length; k++) {
        resultLines.push(hunk.newLines[k]);
      }
      cursor = startIdx + hunk.oldCount;
    }
  }

  for (let p = cursor; p < origLines.length; p++) {
    resultLines.push(origLines[p]);
  }

  for (let k = 0; k < resultLines.length - 1; k++) {
    if (!resultLines[k].terminated) {
      throw new PatchError('Unterminated line before end of result');
    }
  }

  let out = '';
  for (let k = 0; k < resultLines.length; k++) {
    out += resultLines[k].terminated ? resultLines[k].text + '\n' : resultLines[k].text;
  }
  return out;
}

module.exports = {
  diff,
  applyPatch,
  PatchError,
};
