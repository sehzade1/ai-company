'use strict';

function isPlainObject(o) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return false;
  const p = Object.getPrototypeOf(o);
  return p === Object.prototype || p === null;
}

function mergeRanges(ranges, opts) {
  let endInclusive = true;
  let mergeAdjacent = false;
  if (opts !== undefined) {
    if (!isPlainObject(opts)) throw new TypeError('opts must be a plain object');
    if (opts.endInclusive !== undefined) {
      if (typeof opts.endInclusive !== 'boolean') throw new TypeError('endInclusive must be boolean');
      endInclusive = opts.endInclusive;
    }
    if (opts.mergeAdjacent !== undefined) {
      if (typeof opts.mergeAdjacent !== 'boolean') throw new TypeError('mergeAdjacent must be boolean');
      mergeAdjacent = opts.mergeAdjacent;
    }
  }
  if (!Array.isArray(ranges)) throw new TypeError('ranges must be an array');
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (!Array.isArray(r) || r.length !== 2 ||
        typeof r[0] !== 'number' || typeof r[1] !== 'number' ||
        !Number.isFinite(r[0]) || !Number.isFinite(r[1])) {
      throw new TypeError('invalid range at index ' + i);
    }
  }
  for (let i = 0; i < ranges.length; i++) {
    if (ranges[i][0] > ranges[i][1]) throw new RangeError('start > end at index ' + i);
  }
  if (endInclusive && mergeAdjacent) {
    for (let i = 0; i < ranges.length; i++) {
      if (!Number.isInteger(ranges[i][0]) || !Number.isInteger(ranges[i][1])) {
        throw new RangeError('mergeAdjacent requires integers');
      }
    }
  }
  let list = ranges.map(r => [r[0], r[1]]);
  if (!endInclusive) list = list.filter(r => r[0] !== r[1]);
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const gap = endInclusive && mergeAdjacent ? 1 : 0;
  const out = [];
  for (const r of list) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1] + gap) {
      if (r[1] > last[1]) last[1] = r[1];
    } else {
      out.push([r[0], r[1]]);
    }
  }
  return out;
}

module.exports = { mergeRanges };
