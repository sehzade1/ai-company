'use strict';

const NUM_RE = /^(?:0|[1-9][0-9]*)$/;
const PRE_ID_RE = /^(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)$/;
const BUILD_ID_RE = /^[0-9A-Za-z-]+$/;
const PART_RE = /^(?:0|[1-9][0-9]*|[xX*])$/;
const WILDCARD_RE = /^[xX*]$/;
const COMP_RE = /^(>=|<=|>|<|=|\^|~)?([\s\S]*)$/;

function parseVersion(str) {
  if (typeof str !== 'string') return null;

  const plusIdx = str.indexOf('+');
  let coreAndPre;
  if (plusIdx !== -1) {
    const buildStr = str.slice(plusIdx + 1);
    if (buildStr.length === 0) return null;
    const buildParts = buildStr.split('.');
    for (let i = 0; i < buildParts.length; i++) {
      if (!BUILD_ID_RE.test(buildParts[i])) return null;
    }
    coreAndPre = str.slice(0, plusIdx);
  } else {
    coreAndPre = str;
  }

  const dashIdx = coreAndPre.indexOf('-');
  let core;
  let pre = null;
  if (dashIdx !== -1) {
    const preStr = coreAndPre.slice(dashIdx + 1);
    if (preStr.length === 0) return null;
    const preParts = preStr.split('.');
    pre = new Array(preParts.length);
    for (let i = 0; i < preParts.length; i++) {
      const id = preParts[i];
      if (!PRE_ID_RE.test(id)) return null;
      pre[i] = NUM_RE.test(id) ? { num: BigInt(id), str: id } : { num: null, str: id };
    }
    core = coreAndPre.slice(0, dashIdx);
  } else {
    core = coreAndPre;
  }

  const coreParts = core.split('.');
  if (coreParts.length !== 3) return null;
  if (!NUM_RE.test(coreParts[0]) || !NUM_RE.test(coreParts[1]) || !NUM_RE.test(coreParts[2])) {
    return null;
  }

  return {
    major: BigInt(coreParts[0]),
    minor: BigInt(coreParts[1]),
    patch: BigInt(coreParts[2]),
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

  const len = a.pre.length < b.pre.length ? a.pre.length : b.pre.length;
  for (let i = 0; i < len; i++) {
    const pa = a.pre[i];
    const pb = b.pre[i];
    if (pa.num !== null && pb.num !== null) {
      if (pa.num !== pb.num) return pa.num < pb.num ? -1 : 1;
    } else if (pa.num !== null) {
      return -1;
    } else if (pb.num !== null) {
      return 1;
    } else if (pa.str !== pb.str) {
      return pa.str < pb.str ? -1 : 1;
    }
  }

  if (a.pre.length === b.pre.length) return 0;
  return a.pre.length < b.pre.length ? -1 : 1;
}

function valid(version) {
  return parseVersion(version) !== null;
}

function compare(a, b) {
  const pa = parseVersion(a);
  if (pa === null) {
    throw new TypeError(`Invalid version: ${String(a)}`);
  }
  const pb = parseVersion(b);
  if (pb === null) {
    throw new TypeError(`Invalid version: ${String(b)}`);
  }
  return compareParsed(pa, pb);
}

function parsePartial(str) {
  if (str.indexOf('-') !== -1 || str.indexOf('+') !== -1) {
    const v = parseVersion(str);
    if (v === null) {
      throw new SyntaxError(`Invalid partial version: ${str}`);
    }
    return {
      kind: 'full',
      major: v.major,
      minor: v.minor,
      patch: v.patch,
      pre: v.pre,
    };
  }

  const parts = str.split('.');
  if (parts.length < 1 || parts.length > 3) {
    throw new SyntaxError(`Invalid partial version: ${str}`);
  }

  let seenWildcard = false;
  let numCount = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!PART_RE.test(part)) {
      throw new SyntaxError(`Invalid partial version: ${str}`);
    }
    if (WILDCARD_RE.test(part)) {
      seenWildcard = true;
    } else {
      if (seenWildcard) {
        throw new SyntaxError(`Invalid wildcard position in partial version: ${str}`);
      }
      numCount++;
    }
  }

  if (numCount === 0) return { kind: 'any' };
  if (numCount === 1) return { kind: 'major', major: BigInt(parts[0]) };
  if (numCount === 2) return { kind: 'minor', major: BigInt(parts[0]), minor: BigInt(parts[1]) };
  return {
    kind: 'full',
    major: BigInt(parts[0]),
    minor: BigInt(parts[1]),
    patch: BigInt(parts[2]),
    pre: null,
  };
}

function makeVer(major, minor = 0n, patch = 0n, pre = null) {
  return { major, minor, patch, pre };
}

function expandComparator(op, p) {
  switch (op) {
    case '=':
      if (p.kind === 'full') return [{ op: '=', ver: makeVer(p.major, p.minor, p.patch, p.pre) }];
      if (p.kind === 'minor') {
        return [
          { op: '>=', ver: makeVer(p.major, p.minor, 0n) },
          { op: '<', ver: makeVer(p.major, p.minor + 1n, 0n) },
        ];
      }
      if (p.kind === 'major') {
        return [
          { op: '>=', ver: makeVer(p.major, 0n, 0n) },
          { op: '<', ver: makeVer(p.major + 1n, 0n, 0n) },
        ];
      }
      return [{ op: '>=', ver: makeVer(0n, 0n, 0n) }];

    case '>':
      if (p.kind === 'full') return [{ op: '>', ver: makeVer(p.major, p.minor, p.patch, p.pre) }];
      if (p.kind === 'minor') return [{ op: '>=', ver: makeVer(p.major, p.minor + 1n, 0n) }];
      if (p.kind === 'major') return [{ op: '>=', ver: makeVer(p.major + 1n, 0n, 0n) }];
      return [{ op: 'none' }];

    case '>=':
      if (p.kind === 'full') return [{ op: '>=', ver: makeVer(p.major, p.minor, p.patch, p.pre) }];
      if (p.kind === 'minor') return [{ op: '>=', ver: makeVer(p.major, p.minor, 0n) }];
      if (p.kind === 'major') return [{ op: '>=', ver: makeVer(p.major, 0n, 0n) }];
      return [{ op: '>=', ver: makeVer(0n, 0n, 0n) }];

    case '<':
      if (p.kind === 'full') return [{ op: '<', ver: makeVer(p.major, p.minor, p.patch, p.pre) }];
      if (p.kind === 'minor') return [{ op: '<', ver: makeVer(p.major, p.minor, 0n) }];
      if (p.kind === 'major') return [{ op: '<', ver: makeVer(p.major, 0n, 0n) }];
      return [{ op: 'none' }];

    case '<=':
      if (p.kind === 'full') return [{ op: '<=', ver: makeVer(p.major, p.minor, p.patch, p.pre) }];
      if (p.kind === 'minor') return [{ op: '<', ver: makeVer(p.major, p.minor + 1n, 0n) }];
      if (p.kind === 'major') return [{ op: '<', ver: makeVer(p.major + 1n, 0n, 0n) }];
      return [{ op: '>=', ver: makeVer(0n, 0n, 0n) }];

    case '~':
      if (p.kind === 'full') {
        return [
          { op: '>=', ver: makeVer(p.major, p.minor, p.patch, p.pre) },
          { op: '<', ver: makeVer(p.major, p.minor + 1n, 0n) },
        ];
      }
      if (p.kind === 'minor') {
        return [
          { op: '>=', ver: makeVer(p.major, p.minor, 0n) },
          { op: '<', ver: makeVer(p.major, p.minor + 1n, 0n) },
        ];
      }
      if (p.kind === 'major') {
        return [
          { op: '>=', ver: makeVer(p.major, 0n, 0n) },
          { op: '<', ver: makeVer(p.major + 1n, 0n, 0n) },
        ];
      }
      return [{ op: '>=', ver: makeVer(0n, 0n, 0n) }];

    case '^':
      if (p.kind === 'full') {
        let upper;
        if (p.major > 0n) upper = makeVer(p.major + 1n, 0n, 0n);
        else if (p.minor > 0n) upper = makeVer(0n, p.minor + 1n, 0n);
        else upper = makeVer(0n, 0n, p.patch + 1n);
        return [
          { op: '>=', ver: makeVer(p.major, p.minor, p.patch, p.pre) },
          { op: '<', ver: upper },
        ];
      }
      if (p.kind === 'minor') {
        const upper = p.major > 0n ? makeVer(p.major + 1n, 0n, 0n) : makeVer(0n, p.minor + 1n, 0n);
        return [
          { op: '>=', ver: makeVer(p.major, p.minor, 0n) },
          { op: '<', ver: upper },
        ];
      }
      if (p.kind === 'major') {
        return [
          { op: '>=', ver: makeVer(p.major, 0n, 0n) },
          { op: '<', ver: makeVer(p.major + 1n, 0n, 0n) },
        ];
      }
      return [{ op: '>=', ver: makeVer(0n, 0n, 0n) }];

    default:
      throw new SyntaxError(`Unsupported operator: ${op}`);
  }
}

function parseRange(range) {
  const alts = range.split('||');
  const parsedAlts = new Array(alts.length);

  for (let i = 0; i < alts.length; i++) {
    const trimmed = alts[i].replace(/^[ \t]+|[ \t]+$/g, '');
    if (trimmed === '') {
      parsedAlts[i] = [{ op: '>=', ver: makeVer(0n, 0n, 0n) }];
      continue;
    }

    const tokens = trimmed.split(/[ \t]+/);
    if (tokens.length === 3 && tokens[1] === '-') {
      const lower = parsePartial(tokens[0]);
      const upper = parsePartial(tokens[2]);
      const bounds = expandComparator('>=', lower);
      if (upper.kind !== 'any') {
        bounds.push(...expandComparator('<=', upper));
      }
      parsedAlts[i] = bounds;
      continue;
    }

    const bounds = [];
    for (let j = 0; j < tokens.length; j++) {
      const tok = tokens[j];
      if (tok === '-') {
        throw new SyntaxError(`Invalid hyphen range in: ${trimmed}`);
      }
      const match = COMP_RE.exec(tok);
      const op = match[1] || '=';
      const verStr = match[2];
      if (verStr === '') {
        throw new SyntaxError(`Missing version after operator in: ${tok}`);
      }
      const partial = parsePartial(verStr);
      bounds.push(...expandComparator(op, partial));
    }
    parsedAlts[i] = bounds;
  }

  return parsedAlts;
}

function matchesAlternative(v, bounds) {
  for (let i = 0; i < bounds.length; i++) {
    const b = bounds[i];
    if (b.op === 'none') return false;
    const cmp = compareParsed(v, b.ver);
    if (b.op === '=' && cmp !== 0) return false;
    if (b.op === '<' && cmp >= 0) return false;
    if (b.op === '<=' && cmp > 0) return false;
    if (b.op === '>' && cmp <= 0) return false;
    if (b.op === '>=' && cmp < 0) return false;
  }

  if (v.pre !== null) {
    let hasMatchingPre = false;
    for (let i = 0; i < bounds.length; i++) {
      const b = bounds[i];
      if (
        b.op !== 'none' &&
        b.ver.pre !== null &&
        b.ver.major === v.major &&
        b.ver.minor === v.minor &&
        b.ver.patch === v.patch
      ) {
        hasMatchingPre = true;
        break;
      }
    }
    if (!hasMatchingPre) return false;
  }

  return true;
}

function satisfies(version, range) {
  if (typeof version !== 'string' || typeof range !== 'string') {
    throw new TypeError('version and range must be strings');
  }
  const parsedRange = parseRange(range);
  const parsedVersion = parseVersion(version);
  if (parsedVersion === null) return false;

  for (let i = 0; i < parsedRange.length; i++) {
    if (matchesAlternative(parsedVersion, parsedRange[i])) return true;
  }
  return false;
}

module.exports = { satisfies, compare, valid };
