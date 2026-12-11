'use strict';

const UINT_RE = /^(?:0|[1-9][0-9]*)$/;
const PRE_ID_RE = /^(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)$/;
const BUILD_ID_RE = /^[0-9A-Za-z-]+$/;
const WILDCARD_SET = new Set(['x', 'X', '*']);

function parsePrerelease(str) {
  if (str.length === 0) return null;
  const parts = str.split('.');
  const ids = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!PRE_ID_RE.test(p)) return null;
    if (/^[0-9]+$/.test(p)) {
      ids.push({ numeric: true, value: BigInt(p) });
    } else {
      ids.push({ numeric: false, value: p });
    }
  }
  return ids;
}

function parseBuild(str) {
  if (str.length === 0) return false;
  const parts = str.split('.');
  for (let i = 0; i < parts.length; i++) {
    if (!BUILD_ID_RE.test(parts[i])) return false;
  }
  return true;
}

function parseVersion(str) {
  if (typeof str !== 'string' || str.length === 0) return null;
  let s = str;
  const plusIdx = s.indexOf('+');
  if (plusIdx !== -1) {
    if (!parseBuild(s.slice(plusIdx + 1))) return null;
    s = s.slice(0, plusIdx);
  }
  let pre = null;
  const dashIdx = s.indexOf('-');
  if (dashIdx !== -1) {
    pre = parsePrerelease(s.slice(dashIdx + 1));
    if (!pre) return null;
    s = s.slice(0, dashIdx);
  }
  const core = s.split('.');
  if (core.length !== 3) return null;
  for (let i = 0; i < 3; i++) {
    if (!UINT_RE.test(core[i])) return null;
  }
  return {
    major: BigInt(core[0]),
    minor: BigInt(core[1]),
    patch: BigInt(core[2]),
    pre,
  };
}

function compareParsed(a, b) {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  if (a.pre === null && b.pre === null) return 0;
  if (a.pre === null) return 1;
  if (b.pre === null) return -1;
  const len = Math.min(a.pre.length, b.pre.length);
  for (let i = 0; i < len; i++) {
    const ia = a.pre[i];
    const ib = b.pre[i];
    if (ia.numeric && ib.numeric) {
      if (ia.value !== ib.value) return ia.value < ib.value ? -1 : 1;
    } else if (ia.numeric !== ib.numeric) {
      return ia.numeric ? -1 : 1;
    } else {
      if (ia.value !== ib.value) return ia.value < ib.value ? -1 : 1;
    }
  }
  if (a.pre.length !== b.pre.length) {
    return a.pre.length < b.pre.length ? -1 : 1;
  }
  return 0;
}

function valid(version) {
  return parseVersion(version) !== null;
}

function compare(a, b) {
  const pa = parseVersion(a);
  if (!pa) throw new TypeError('Invalid version: ' + String(a));
  const pb = parseVersion(b);
  if (!pb) throw new TypeError('Invalid version: ' + String(b));
  return compareParsed(pa, pb);
}

function parsePartial(str) {
  if (str.length === 0) throw new SyntaxError('Empty version');
  let s = str;
  let hasExtra = false;
  const plusIdx = s.indexOf('+');
  if (plusIdx !== -1) {
    if (!parseBuild(s.slice(plusIdx + 1))) {
      throw new SyntaxError('Invalid build metadata: ' + str);
    }
    hasExtra = true;
    s = s.slice(0, plusIdx);
  }
  let pre = null;
  const dashIdx = s.indexOf('-');
  if (dashIdx !== -1) {
    pre = parsePrerelease(s.slice(dashIdx + 1));
    if (!pre) throw new SyntaxError('Invalid prerelease: ' + str);
    hasExtra = true;
    s = s.slice(0, dashIdx);
  }
  const parts = s.split('.');
  if (parts.length < 1 || parts.length > 3) {
    throw new SyntaxError('Invalid version: ' + str);
  }
  const nums = [];
  let seenWildcard = false;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (WILDCARD_SET.has(part)) {
      seenWildcard = true;
    } else if (!seenWildcard && UINT_RE.test(part)) {
      nums.push(BigInt(part));
    } else {
      throw new SyntaxError('Invalid version part: ' + str);
    }
  }
  if (hasExtra && nums.length !== 3) {
    throw new SyntaxError('Prerelease or build on partial/wildcard version: ' + str);
  }
  return { nums, pre };
}

function cmp(op, major, minor, patch, pre = null) {
  return { op, major, minor, patch, pre };
}

const ANY_CMP = cmp('>=', 0n, 0n, 0n, null);
const NONE_CMP = { op: 'none' };

function expandComparator(op, p) {
  const n = p.nums;
  if (n.length === 0) {
    if (op === '>' || op === '<') return [NONE_CMP];
    return [ANY_CMP];
  }
  if (n.length === 1) {
    const M = n[0];
    if (op === '=' || op === '~' || op === '^') {
      return [cmp('>=', M, 0n, 0n), cmp('<', M + 1n, 0n, 0n)];
    }
    if (op === '>') return [cmp('>=', M + 1n, 0n, 0n)];
    if (op === '>=') return [cmp('>=', M, 0n, 0n)];
    if (op === '<') return [cmp('<', M, 0n, 0n)];
    if (op === '<=') return [cmp('<', M + 1n, 0n, 0n)];
  }
  if (n.length === 2) {
    const M = n[0];
    const m = n[1];
    if (op === '=' || op === '~') {
      return [cmp('>=', M, m, 0n), cmp('<', M, m + 1n, 0n)];
    }
    if (op === '>') return [cmp('>=', M, m + 1n, 0n)];
    if (op === '>=') return [cmp('>=', M, m, 0n)];
    if (op === '<') return [cmp('<', M, m, 0n)];
    if (op === '<=') return [cmp('<', M, m + 1n, 0n)];
    if (op === '^') {
      if (M > 0n) {
        return [cmp('>=', M, m, 0n), cmp('<', M + 1n, 0n, 0n)];
      }
      return [cmp('>=', 0n, m, 0n), cmp('<', 0n, m + 1n, 0n)];
    }
  }
  const M = n[0];
  const m = n[1];
  const patch = n[2];
  if (op === '~') {
    return [cmp('>=', M, m, patch, p.pre), cmp('<', M, m + 1n, 0n)];
  }
  if (op === '^') {
    if (M > 0n) {
      return [cmp('>=', M, m, patch, p.pre), cmp('<', M + 1n, 0n, 0n)];
    }
    if (m > 0n) {
      return [cmp('>=', 0n, m, patch, p.pre), cmp('<', 0n, m + 1n, 0n)];
    }
    return [cmp('>=', 0n, 0n, patch, p.pre), cmp('<', 0n, 0n, patch + 1n)];
  }
  return [cmp(op, M, m, patch, p.pre)];
}

function expandHyphen(aStr, bStr) {
  const a = parsePartial(aStr);
  const b = parsePartial(bStr);
  let lower;
  if (a.nums.length === 0) {
    lower = ANY_CMP;
  } else if (a.nums.length === 1) {
    lower = cmp('>=', a.nums[0], 0n, 0n);
  } else if (a.nums.length === 2) {
    lower = cmp('>=', a.nums[0], a.nums[1], 0n);
  } else {
    lower = cmp('>=', a.nums[0], a.nums[1], a.nums[2], a.pre);
  }
  if (b.nums.length === 0) {
    return [lower];
  }
  let upper;
  if (b.nums.length === 1) {
    upper = cmp('<', b.nums[0] + 1n, 0n, 0n);
  } else if (b.nums.length === 2) {
    upper = cmp('<', b.nums[0], b.nums[1] + 1n, 0n);
  } else {
    upper = cmp('<=', b.nums[0], b.nums[1], b.nums[2], b.pre);
  }
  return [lower, upper];
}

function parseAlternative(altRaw) {
  const trimmed = altRaw.replace(/^[ \t]+|[ \t]+$/g, '');
  if (trimmed.length === 0) return [ANY_CMP];
  const tokens = trimmed.split(/[ \t]+/);
  if (tokens.length === 3 && tokens[1] === '-') {
    return expandHyphen(tokens[0], tokens[2]);
  }
  const comparators = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === '-') {
      throw new SyntaxError('Unexpected hyphen in range');
    }
    let op;
    let rest;
    if (tok.startsWith('>=') || tok.startsWith('<=')) {
      op = tok.slice(0, 2);
      rest = tok.slice(2);
    } else if (
      tok[0] === '>' ||
      tok[0] === '<' ||
      tok[0] === '=' ||
      tok[0] === '^' ||
      tok[0] === '~'
    ) {
      op = tok[0];
      rest = tok.slice(1);
    } else {
      op = '=';
      rest = tok;
    }
    const partial = parsePartial(rest);
    const expanded = expandComparator(op, partial);
    for (let j = 0; j < expanded.length; j++) {
      comparators.push(expanded[j]);
    }
  }
  return comparators;
}

function parseRange(range) {
  const rawAlts = range.split('||');
  const alts = [];
  for (let i = 0; i < rawAlts.length; i++) {
    alts.push(parseAlternative(rawAlts[i]));
  }
  return alts;
}

function matchesAlternative(v, comparators) {
  for (let i = 0; i < comparators.length; i++) {
    const c = comparators[i];
    if (c.op === 'none') return false;
    const d = compareParsed(v, c);
    if (c.op === '=' && d !== 0) return false;
    if (c.op === '>' && d <= 0) return false;
    if (c.op === '>=' && d < 0) return false;
    if (c.op === '<' && d >= 0) return false;
    if (c.op === '<=' && d > 0) return false;
  }
  if (v.pre === null) return true;
  for (let i = 0; i < comparators.length; i++) {
    const c = comparators[i];
    if (
      c.pre !== null &&
      c.major === v.major &&
      c.minor === v.minor &&
      c.patch === v.patch
    ) {
      return true;
    }
  }
  return false;
}

function satisfies(version, range) {
  if (typeof version !== 'string' || typeof range !== 'string') {
    throw new TypeError('Version and range must be strings');
  }
  const v = parseVersion(version);
  if (!v) return false;
  const alts = parseRange(range);
  for (let i = 0; i < alts.length; i++) {
    if (matchesAlternative(v, alts[i])) return true;
  }
  return false;
}

module.exports = { satisfies, compare, valid };
