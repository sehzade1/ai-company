'use strict';

const MONTH_NAMES = Object.freeze({
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
});

const DOW_NAMES = Object.freeze({
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
});

const FIELD_SPECS = [
  { name: 'minute', min: 0, max: 59, starMax: 59, names: null, mapSevenToZero: false },
  { name: 'hour', min: 0, max: 23, starMax: 23, names: null, mapSevenToZero: false },
  { name: 'day-of-month', min: 1, max: 31, starMax: 31, names: null, mapSevenToZero: false },
  { name: 'month', min: 1, max: 12, starMax: 12, names: MONTH_NAMES, mapSevenToZero: false },
  { name: 'day-of-week', min: 0, max: 7, starMax: 6, names: DOW_NAMES, mapSevenToZero: true },
];

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MAX_DATE_MS = 8640000000000000;

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function getDaysInMonth(year, month) {
  if (month === 2 && isLeapYear(year)) {
    return 29;
  }
  return DAYS_IN_MONTH[month];
}

function utcTimestamp(year, monthIndex, day, hour, minute, second, ms) {
  const d = new Date(0);
  d.setUTCFullYear(year, monthIndex, day);
  d.setUTCHours(hour, minute, second, ms);
  return d.getTime();
}

function parseStep(str) {
  if (!/^[0-9]+$/.test(str)) {
    throw new SyntaxError(`Invalid cron step: "${str}"`);
  }
  const step = Number(str);
  if (step < 1) {
    throw new SyntaxError(`Cron step must be >= 1, got "${str}"`);
  }
  return step;
}

function parseValue(str, spec) {
  if (/^[0-9]+$/.test(str)) {
    const val = Number(str);
    if (val < spec.min || val > spec.max) {
      throw new SyntaxError(`Value ${val} out of range [${spec.min}, ${spec.max}] for ${spec.name}`);
    }
    return val;
  }
  if (spec.names) {
    const upper = str.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(spec.names, upper)) {
      return spec.names[upper];
    }
  }
  throw new SyntaxError(`Invalid value "${str}" for ${spec.name}`);
}

function parseField(fieldStr, spec) {
  const isWildcard = fieldStr === '*';
  const items = fieldStr.split(',');
  const size = spec.mapSevenToZero ? 7 : spec.max + 1;
  const flags = new Uint8Array(size);

  for (const item of items) {
    if (item === '') {
      throw new SyntaxError(`Empty item in ${spec.name} field: "${fieldStr}"`);
    }

    const slashParts = item.split('/');
    if (slashParts.length > 2) {
      throw new SyntaxError(`Invalid step syntax "${item}" in ${spec.name}`);
    }

    const base = slashParts[0];
    if (base === '') {
      throw new SyntaxError(`Missing base in "${item}" for ${spec.name}`);
    }

    const step = slashParts.length === 2 ? parseStep(slashParts[1]) : 1;

    let start;
    let end;

    if (base === '*') {
      start = spec.min;
      end = spec.starMax;
    } else {
      const dashParts = base.split('-');
      if (dashParts.length > 2) {
        throw new SyntaxError(`Invalid range syntax "${item}" in ${spec.name}`);
      }
      if (dashParts.length === 1) {
        start = parseValue(dashParts[0], spec);
        end = slashParts.length === 2 ? spec.max : start;
      } else {
        if (dashParts[0] === '' || dashParts[1] === '') {
          throw new SyntaxError(`Invalid range syntax "${item}" in ${spec.name}`);
        }
        start = parseValue(dashParts[0], spec);
        end = parseValue(dashParts[1], spec);
        if (start > end) {
          throw new SyntaxError(`Range start ${start} > end ${end} in "${item}" for ${spec.name}`);
        }
      }
    }

    for (let v = start; v <= end; v += step) {
      const mapped = spec.mapSevenToZero && v === 7 ? 0 : v;
      flags[mapped] = 1;
    }
  }

  const values = [];
  for (let v = spec.min; v < flags.length; v++) {
    if (flags[v]) {
      values.push(v);
    }
  }

  return { isWildcard, flags, values };
}

function nextRun(expr, after) {
  if (typeof expr !== 'string') {
    throw new TypeError('expr must be a string');
  }
  if (!(after instanceof Date) || Number.isNaN(after.getTime())) {
    throw new TypeError('after must be a valid Date');
  }

  const trimmed = expr.trim();
  if (trimmed === '') {
    throw new SyntaxError('Cron expression must not be empty');
  }

  const rawFields = trimmed.split(/[ \t]+/);
  if (rawFields.length !== 5) {
    throw new SyntaxError(`Expected 5 cron fields, got ${rawFields.length}`);
  }

  const minuteField = parseField(rawFields[0], FIELD_SPECS[0]);
  const hourField = parseField(rawFields[1], FIELD_SPECS[1]);
  const domField = parseField(rawFields[2], FIELD_SPECS[2]);
  const monthField = parseField(rawFields[3], FIELD_SPECS[3]);
  const dowField = parseField(rawFields[4], FIELD_SPECS[4]);

  const useOr = !domField.isWildcard && !dowField.isWildcard;
  const domFlags = domField.flags;
  const dowFlags = dowField.flags;
  const minutes = minuteField.values;
  const hours = hourField.values;
  const months = monthField.values;

  const afterMs = after.getTime();
  const startMs = Math.floor(afterMs / 60000) * 60000 + 60000;
  if (startMs > MAX_DATE_MS) {
    return null;
  }

  let limitMs = utcTimestamp(
    after.getUTCFullYear() + 10,
    after.getUTCMonth(),
    after.getUTCDate(),
    after.getUTCHours(),
    after.getUTCMinutes(),
    after.getUTCSeconds(),
    after.getUTCMilliseconds()
  );
  if (Number.isNaN(limitMs)) {
    limitMs = MAX_DATE_MS;
  }

  const startDate = new Date(startMs);
  const startYear = startDate.getUTCFullYear();
  const startMonth = startDate.getUTCMonth() + 1;
  const startDay = startDate.getUTCDate();
  const startHour = startDate.getUTCHours();
  const startMinute = startDate.getUTCMinutes();

  const maxYear = new Date(limitMs).getUTCFullYear();

  for (let y = startYear; y <= maxYear; y++) {
    for (let mi = 0; mi < months.length; mi++) {
      const m = months[mi];
      if (y === startYear && m < startMonth) {
        continue;
      }

      const dim = getDaysInMonth(y, m);
      const firstDay = y === startYear && m === startMonth ? startDay : 1;
      const firstTs = utcTimestamp(y, m - 1, firstDay, 0, 0, 0, 0);
      if (Number.isNaN(firstTs)) {
        return null;
      }
      let dow = new Date(firstTs).getUTCDay();

      for (let d = firstDay; d <= dim; d++, dow = (dow + 1) % 7) {
        const dayMatch = useOr ? (domFlags[d] || dowFlags[dow]) : (domFlags[d] && dowFlags[dow]);
        if (!dayMatch) {
          continue;
        }

        const isStartDay = y === startYear && m === startMonth && d === startDay;
        const minHour = isStartDay ? startHour : 0;

        for (let hi = 0; hi < hours.length; hi++) {
          const h = hours[hi];
          if (h < minHour) {
            continue;
          }

          const minMinute = isStartDay && h === startHour ? startMinute : 0;
          for (let mni = 0; mni < minutes.length; mni++) {
            const min = minutes[mni];
            if (min < minMinute) {
              continue;
            }

            const ts = utcTimestamp(y, m - 1, d, h, min, 0, 0);
            if (Number.isNaN(ts) || ts > limitMs) {
              return null;
            }
            return new Date(ts);
          }
        }
      }
    }
  }

  return null;
}

module.exports = { nextRun };
