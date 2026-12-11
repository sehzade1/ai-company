'use strict';

function mergeRanges(ranges, opts) {
  if (!Array.isArray(ranges)) {
    throw new TypeError('ranges must be an array');
  }

  if (opts !== undefined) {
    if (
      opts === null ||
      typeof opts !== 'object' ||
      Array.isArray(opts) ||
      (Object.getPrototypeOf(opts) !== Object.prototype &&
        Object.getPrototypeOf(opts) !== null)
    ) {
      throw new TypeError('opts must be a plain object');
    }
  }

  const { endInclusive = true, mergeAdjacent = false } = opts ?? {};

  if (typeof endInclusive !== 'boolean') {
    throw new TypeError('opts.endInclusive must be a boolean');
  }
  if (typeof mergeAdjacent !== 'boolean') {
    throw new TypeError('opts.mergeAdjacent must be a boolean');
  }

  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (
      !Array.isArray(r) ||
      r.length !== 2 ||
      typeof r[0] !== 'number' ||
      typeof r[1] !== 'number' ||
      !Number.isFinite(r[0]) ||
      !Number.isFinite(r[1])
    ) {
      throw new TypeError(
        'Each range must be an array of exactly two finite numbers'
      );
    }
  }

  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (r[0] > r[1]) {
      throw new RangeError('Range start must be less than or equal to end');
    }
  }

  if (endInclusive && mergeAdjacent) {
    for (let i = 0; i < ranges.length; i++) {
      const r = ranges[i];
      if (!Number.isInteger(r[0]) || !Number.isInteger(r[1])) {
        throw new RangeError(
          'All range bounds must be integers when mergeAdjacent is true'
        );
      }
    }
  }

  const normalized = [];
  for (let i = 0; i < ranges.length; i++) {
    const start = ranges[i][0];
    const end = ranges[i][1];
    if (!endInclusive && start === end) {
      continue;
    }
    normalized.push([start, end]);
  }

  if (normalized.length === 0) {
    return [];
  }

  normalized.sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0
  );

  const gap = endInclusive && mergeAdjacent ? 1 : 0;
  const result = [normalized[0]];

  for (let i = 1; i < normalized.length; i++) {
    const current = result[result.length - 1];
    const next = normalized[i];
    if (next[0] <= current[1] + gap) {
      if (next[1] > current[1]) {
        current[1] = next[1];
      }
    } else {
      result.push(next);
    }
  }

  return result;
}

module.exports = { mergeRanges };
