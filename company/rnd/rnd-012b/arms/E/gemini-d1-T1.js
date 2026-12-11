'use strict';

const PARTIAL_RE = /^([^+-]+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const UINT_RE = /^(0|[1-9]\d*)$/;
const DIGITS_RE = /^\d+$/;
const OPS = ['>=', '<=', '^', '~', '>', '<', '='];

function parsePre(preStr) {
  const parts = preStr.split('.');
  const out = new Array(parts.length);
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    if (DIGITS_RE.test(raw)) {
      if (raw.length > 1 && raw[0] === '0') return null;
      out[i] = { num: BigInt(raw), raw };
    } else {
      out[i] = { num: null, raw };
    }
  }
  return out;
}

function parsePartialVersion(str) {
  if (typeof str !== 'string' || str.length === 0) return null;
  const m = PARTIAL_RE.exec(str);
  if (!m) return null;

  const core = m[1];
  const preStr = m[2];
  const buildStr = m[3];

  const segs = core.split('.');
  if (segs.length > 3) return null;

  const nums = [];
  let seenWildcard = false;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg === 'x' || seg === 'X' || seg === '*') {
      seenWildcard = true;
    } else if (!seenWildcard && UINT_RE.test(seg)) {
      nums.push(BigInt(seg));
    } else {
      return null;
    }
  }

  let pre = null;
  if (preStr !== undefined || buildStr !== undefined) {
    if (nums.length !== 3) return null;
    if (preStr !== undefined) {
      pre = parsePre(preStr);
      if (!pre) return null;
    }
  }

  if (nums.length === 0) return { kind: 'any' };
  if (nums.length === 1) return { kind: 'major', major: nums[0] };
  if (nums.length === 2) return { kind: 'minor', major: nums[0], minor: nums[1] };
  return { kind: 'full', major: nums[0], minor: nums[1], patch: nums[2], pre };
}

function parseVersion(v) {
  if (typeof v !== 'string') return null;
  const parsed = parsePartialVersion(v);
  if (!parsed || parsed.kind !== 'full') return null;
  return parsed;
}

function valid(version) {
  return parseVersion(version) !== null;
}

function compareParsed(a, b) {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;

  if (a.pre === null && b.pre === null) return 0;
  if (a.pre !== null && b.pre === null) return -1;
  if (a.pre === null && b.pre !== null) return 1;

  const len = Math.min(a.pre.length, b.pre.length);
  for (let i = 0; i < len; i++) {
    const ai = a.pre[i];
    const bi = b.pre[i];
    if (ai.num !== null && bi.num !== null) {
      if (ai.num !== bi.num) return ai.num < bi.num ? -1 : 1;
    } else if (ai.num !== null) {
      return -1;
    } else if (bi.num !== null) {
      return 1;
    } else {
      if (ai.raw !== bi.raw) return ai.raw < bi.raw ? -1 : 1;
    }
  }
  if (a.pre.length !== b.pre.length) {
    return a.pre.length < b.pre.length ? -1 : 1;
  }
  return 0;
}

function compare(a, b) {
  const pa = parseVersion(a);
  if (!pa) throw new TypeError('Invalid version');
  const pb = parseVersion(b);
  if (!pb) throw new TypeError('Invalid version');
  return compareParsed(pa, pb);
}

function bound(op, major, minor, patch, pre = null) {
  return { op, major, minor, patch, pre };
}

const ANY_BOUND = bound('>=', 0n, 0n, 0n, null);
const NONE_BOUND = bound('none', 0n, 0n, 0n, null);

function expandComparator(op, p) {
  if (p.kind === 'any') {
    return (op === '>' || op === '<') ? [NONE_BOUND] : [ANY_BOUND];
  }

  switch (op) {
    case '=':
      if (p.kind === 'full') return [bound('=', p.major, p.minor, p.patch, p.pre)];
      if (p.kind === 'minor') return [bound('>=', p.major, p.minor, 0n), bound('<', p.major, p.minor + 1n, 0n)];
      return [bound('>=', p.major, 0n, 0n), bound('<', p.major + 1n, 0n, 0n)];

    case '>':
      if (p.kind === 'full') return [bound('>', p.major, p.minor, p.patch, p.pre)];
      if (p.kind === 'minor') return [bound('>=', p.major, p.minor + 1n, 0n)];
      return [bound('>=', p.major + 1n, 0n, 0n)];

    case '>=':
      if (p.kind === 'full') return [bound('>=', p.major, p.minor, p.patch, p.pre)];
      if (p.kind === 'minor') return [bound('>=', p.major, p.minor, 0n)];
      return [bound('>=', p.major, 0n, 0n)];

    case '<':
      if (p.kind === 'full') return [bound('<', p.major, p.minor, p.patch, p.pre)];
      if (p.kind === 'minor') return [bound('<', p.major, p.minor, 0n)];
      return [bound('<', p.major, 0n, 0n)];

    case '<=':
      if (p.kind === 'full') return [bound('<=', p.major, p.minor, p.patch, p.pre)];
      if (p.kind === 'minor') return [bound('<', p.major, p.minor + 1n, 0n)];
      return [bound('<', p.major + 1n, 0n, 0n)];

    case '~':
      if (p.kind === 'full') return [bound('>=', p.major, p.minor, p.patch, p.pre), bound('<', p.major, p.minor + 1n, 0n)];
      if (p.kind === 'minor') return [bound('>=', p.major, p.minor, 0n), bound('<', p.major, p.minor + 1n, 0n)];
      return [bound('>=', p.major, 0n, 0n), bound('<', p.major + 1n, 0n, 0n)];

    case '^':
      if (p.kind === 'full') {
        const lower = bound('>=', p.major, p.minor, p.patch, p.pre);
        if (p.major > 0n) return [lower, bound('<', p.major + 1n, 0n, 0n)];
        if (p.minor > 0n) return [lower, bound('<', 0n, p.minor + 1n, 0n)];
        return [lower, bound('<', 0n, 0n, p.patch + 1n)];
      }
      if (p.kind === 'minor') {
        if (p.major > 0n) return [bound('>=', p.major, p.minor, 0n), bound('<', p.major + 1n, 0n, 0n)];
        return [bound('>=', 0n, p.minor, 0n), bound('<', 0n, p.minor + 1n, 0n)];
      }
      return [bound('>=', p.major, 0n, 0n), bound('<', p.major + 1n, 0n, 0n)];
  }
}

function expandHyphen(a, b) {
  const bounds = [];
  if (a.kind === 'any') {
    bounds.push(ANY_BOUND);
  } else if (a.kind === 'major') {
    bounds.push(bound('>=', a.major, 0n, 0n));
  } else if (a.kind === 'minor') {
    bounds.push(bound('>=', a.major, a.minor, 0n));
  } else {
    bounds.push(bound('>=', a.major, a.minor, a.patch, a.pre));
  }

  if (b.kind === 'full') {
    bounds.push(bound('<=', b.major, b.minor, b.patch, b.pre));
  } else if (b.kind === 'minor') {
    bounds.push(bound('<', b.major, b.minor + 1n, 0n));
  } else if (b.kind === 'major') {
    bounds.push(bound('<', b.major + 1n, 0n, 0n));
  }
  return bounds;
}

function parseComparator(token) {
  let op = '=';
  let rest = token;
  for (let i = 0; i < OPS.length; i++) {
    const candidate = OPS[i];
    if (token.startsWith(candidate)) {
      op = candidate;
      rest = token.slice(candidate.length);
      break;
    }
  }
  const partial = parsePartialVersion(rest);
  if (!partial) return null;
  return expandComparator(op, partial);
}

function parseRange(range) {
  const rawAlts = range.split('||');
  const alts = new Array(rawAlts.length);

  for (let i = 0; i < rawAlts.length; i++) {
    const trimmed = rawAlts[i].replace(/^[ \t]+|[ \t]+$/g, '');
    if (trimmed === '') {
      alts[i] = [ANY_BOUND];
      continue;
    }

    const tokens = trimmed.split(/[ \t]+/);
    if (tokens.length === 3 && tokens[1] === '-') {
      const a = parsePartialVersion(tokens[0]);
      const b = parsePartialVersion(tokens[2]);
      if (!a || !b) {
        throw new SyntaxError('Invalid hyphen range: ' + trimmed);
      }
      alts[i] = expandHyphen(a, b);
      continue;
    }

    const bounds = [];
    for (let j = 0; j < tokens.length; j++) {
      const tok = tokens[j];
      if (tok === '-') {
        throw new SyntaxError('Invalid hyphen in range: ' + trimmed);
      }
      const expanded = parseComparator(tok);
      if (!expanded) {
        throw new SyntaxError('Invalid comparator: ' + tok);
      }
      for (let k = 0; k < expanded.length; k++) {
        bounds.push(expanded[k]);
      }
    }
    alts[i] = bounds;
  }

  return alts;
}

function matchBound(v, b) {
  if (b.op === 'none') return false;
  const c = compareParsed(v, b);
  switch (b.op) {
    case 'none': return false;
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
  }
}

function matchAlternative(v, bounds) {
  for (let i = 0; i < bounds.length; i++) {
    if (!matchBound(v, bounds[i])) return false;
  }
  if (v.pre === null) return true;

  for (let i = 0; i < bounds.length; i++) {
    const b = bounds[i];
    if (b.pre !== null && b.major === v.major && b.minor === v.minor && b.patch === v.patch) {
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
    if (matchAlternative(v, alts[i])) return true;
  }
  return false;
}

module.exports = { satisfies, compare, valid };
