'use strict';

const MONTH_NAMES = {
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
};

const DOW_NAMES = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MAX_DATE_MS = 8640000000000000;

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year, month1) {
  if (month1 === 2 && isLeapYear(year)) {
    return 29;
  }
  return DAYS_IN_MONTH[month1];
}

function makeUTC(year, month0, day, hour, minute, second, ms) {
  const d = new Date(0);
  d.setUTCFullYear(year, month0, day);
  d.setUTCHours(hour, minute, second, ms);
  return d;
}

function parseValue(token, min, max, names) {
  if (token === '') {
    throw new SyntaxError('Empty cron field value');
  }
  if (/^\d+$/.test(token)) {
    const val = Number(token);
    if (val < min || val > max) {
      throw new SyntaxError(`Value ${token} out of range [${min}, ${max}]`);
    }
    return val;
  }
  if (names !== null && /^[a-zA-Z]+$/.test(token)) {
    const upper = token.toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(names, upper)) {
      throw new SyntaxError(`Unknown name: ${token}`);
    }
    return names[upper];
  }
  throw new SyntaxError(`Invalid cron token: ${token}`);
}

function parseField(fieldStr, min, max, starMax, names, mapSevenToZero) {
  const items = fieldStr.split(',');
  const set = new Array(max + 1).fill(false);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item === '') {
      throw new SyntaxError('Empty item in cron field');
    }

    const slashParts = item.split('/');
    if (slashParts.length > 2) {
      throw new SyntaxError(`Invalid step syntax: ${item}`);
    }

    const base = slashParts[0];
    let step = 1;
    if (slashParts.length === 2) {
      const stepStr = slashParts[1];
      if (!/^\d+$/.test(stepStr)) {
        throw new SyntaxError(`Invalid step value: ${stepStr}`);
      }
      step = Number(stepStr);
      if (step < 1) {
        throw new SyntaxError(`Step must be >= 1: ${stepStr}`);
      }
    }

    let start;
    let end;
    if (base === '*') {
      start = min;
      end = starMax;
    } else if (base.includes('-')) {
      const rangeParts = base.split('-');
      if (rangeParts.length !== 2) {
        throw new SyntaxError(`Invalid range syntax: ${base}`);
      }
      start = parseValue(rangeParts[0], min, max, names);
      end = parseValue(rangeParts[1], min, max, names);
      if (start > end) {
        throw new SyntaxError(`Range start > end: ${base}`);
      }
    } else {
      start = parseValue(base, min, max, names);
      end = slashParts.length === 2 ? max : start;
    }

    for (let v = start; v <= end; v += step) {
      set[v] = true;
    }
  }

  if (mapSevenToZero && set[7]) {
    set[0] = true;
    set[7] = false;
  }

  const values = [];
  const limit = mapSevenToZero ? 6 : max;
  for (let v = min; v <= limit; v++) {
    if (set[v]) {
      values.push(v);
    }
  }

  return { set, values, unrestricted: fieldStr === '*' };
}

function parseCron(expr) {
  const trimmed = expr.trim();
  if (trimmed === '') {
    throw new SyntaxError('Empty cron expression');
  }
  const fields = trimmed.split(/[ \t]+/);
  if (fields.length !== 5) {
    throw new SyntaxError(`Expected 5 fields, got ${fields.length}`);
  }

  const minute = parseField(fields[0], 0, 59, 59, null, false);
  const hour = parseField(fields[1], 0, 23, 23, null, false);
  const dom = parseField(fields[2], 1, 31, 31, null, false);
  const month = parseField(fields[3], 1, 12, 12, MONTH_NAMES, false);
  const dow = parseField(fields[4], 0, 7, 6, DOW_NAMES, true);

  return { minute, hour, dom, month, dow };
}

function nextRun(expr, after) {
  if (typeof expr !== 'string') {
    throw new TypeError('expr must be a string');
  }
  let afterTime;
  try {
    afterTime = Date.prototype.getTime.call(after);
  } catch {
    throw new TypeError('after must be a Date');
  }
  if (Number.isNaN(afterTime)) {
    throw new TypeError('after must be a valid Date');
  }

  const cron = parseCron(expr);

  const startMs = Math.floor(afterTime / 60000) * 60000 + 60000;
  if (startMs > MAX_DATE_MS) {
    return null;
  }
  const startDate = new Date(startMs);

  const afterYear = after.getUTCFullYear();
  const limitDate = new Date(afterTime);
  limitDate.setUTCFullYear(afterYear + 10);
  const limitTime = limitDate.getTime();
  const limitMs = Number.isNaN(limitTime) ? MAX_DATE_MS : limitTime;

  const startYear = startDate.getUTCFullYear();
  const startMonth1 = startDate.getUTCMonth() + 1;
  const startDay = startDate.getUTCDate();
  const startHour = startDate.getUTCHours();
  const startMinute = startDate.getUTCMinutes();
  const maxYear = Math.min(275760, afterYear + 10);

  const months = cron.month.values;
  const hours = cron.hour.values;
  const minutes = cron.minute.values;
  const domSet = cron.dom.set;
  const dowSet = cron.dow.set;
  const dowWild = cron.dow.unrestricted;
  const useOr = !cron.dom.unrestricted && !dowWild;

  for (let y = startYear; y <= maxYear; y++) {
    const mStart = y === startYear ? startMonth1 : 1;
    for (let mi = 0; mi < months.length; mi++) {
      const m = months[mi];
      if (m < mStart) continue;

      const dim = daysInMonth(y, m);
      const dStart = y === startYear && m === startMonth1 ? startDay : 1;
      if (dStart > dim) continue;

      const dow1 = dowWild ? 0 : makeUTC(y, m - 1, 1, 0, 0, 0, 0).getUTCDay();
      if (Number.isNaN(dow1)) {
        return null;
      }

      for (let d = dStart; d <= dim; d++) {
        const domMatch = domSet[d];
        const dowMatch = dowWild ? true : dowSet[(dow1 + d - 1) % 7];
        const dayOk = useOr ? domMatch || dowMatch : domMatch && dowMatch;
        if (!dayOk) continue;

        const hStart =
          y === startYear && m === startMonth1 && d === startDay ? startHour : 0;
        for (let hi = 0; hi < hours.length; hi++) {
          const h = hours[hi];
          if (h < hStart) continue;

          const minStart =
            y === startYear && m === startMonth1 && d === startDay && h === startHour
              ? startMinute
              : 0;
          for (let ni = 0; ni < minutes.length; ni++) {
            const min = minutes[ni];
            if (min < minStart) continue;

            const candidate = makeUTC(y, m - 1, d, h, min, 0, 0);
            const time = candidate.getTime();
            if (Number.isNaN(time) || time > limitMs) {
              return null;
            }
            return candidate;
          }
        }
      }
    }
  }

  return null;
}

module.exports = { nextRun };
