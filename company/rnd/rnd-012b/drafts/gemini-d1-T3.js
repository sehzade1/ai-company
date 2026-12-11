'use strict';

const MONTH_NAMES = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

const DOW_NAMES = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
};

const FIELDS = [
  { name: 'minute', min: 0, max: 59, names: null },
  { name: 'hour', min: 0, max: 23, names: null },
  { name: 'day-of-month', min: 1, max: 31, names: null },
  { name: 'month', min: 1, max: 12, names: MONTH_NAMES },
  { name: 'day-of-week', min: 0, max: 7, names: DOW_NAMES, wrap7To0: true },
];

function parseStep(str) {
  if (!/^[0-9]+$/.test(str) || /^0+$/.test(str)) {
    throw new SyntaxError(`Invalid step: ${str}`);
  }
  const n = Number(str);
  return n > 60 ? 60 : n;
}

function parseValue(str, field) {
  if (/^[0-9]+$/.test(str)) {
    const val = Number(str);
    if (!Number.isSafeInteger(val) || val < field.min || val > field.max) {
      throw new SyntaxError(`Value out of range for ${field.name}: ${str}`);
    }
    return val;
  }
  if (field.names) {
    const upper = str.toUpperCase();
    if (Object.prototype.hasOwnProperty.call(field.names, upper)) {
      return field.names[upper];
    }
  }
  throw new SyntaxError(`Invalid value for ${field.name}: ${str}`);
}

function parseField(raw, field) {
  const items = raw.split(',');
  const set = new Uint8Array(field.max + 1);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.length === 0) {
      throw new SyntaxError(`Empty item in ${field.name} field`);
    }

    const slashIdx = item.indexOf('/');
    let base = item;
    let step = 1;

    if (slashIdx !== -1) {
      if (item.indexOf('/', slashIdx + 1) !== -1) {
        throw new SyntaxError(`Multiple slashes in ${field.name}: ${item}`);
      }
      base = item.slice(0, slashIdx);
      const stepStr = item.slice(slashIdx + 1);
      if (base.length === 0 || stepStr.length === 0) {
        throw new SyntaxError(`Invalid step syntax in ${field.name}: ${item}`);
      }
      step = parseStep(stepStr);
    }

    let start;
    let end;

    if (base === '*') {
      start = field.min;
      end = field.wrap7To0 ? 6 : field.max;
    } else {
      const dashIdx = base.indexOf('-');
      if (dashIdx !== -1) {
        if (base.indexOf('-', dashIdx + 1) !== -1) {
          throw new SyntaxError(`Invalid range in ${field.name}: ${item}`);
        }
        const startStr = base.slice(0, dashIdx);
        const endStr = base.slice(dashIdx + 1);
        if (startStr.length === 0 || endStr.length === 0) {
          throw new SyntaxError(`Invalid range in ${field.name}: ${item}`);
        }
        start = parseValue(startStr, field);
        end = parseValue(endStr, field);
        if (start > end) {
          throw new SyntaxError(`Range start > end in ${field.name}: ${item}`);
        }
      } else {
        start = parseValue(base, field);
        end = slashIdx !== -1 ? field.max : start;
      }
    }

    for (let v = start; v <= end; v += step) {
      set[v] = 1;
    }
  }

  if (field.wrap7To0 && set[7] === 1) {
    set[0] = 1;
    set[7] = 0;
  }

  const values = [];
  const limit = field.wrap7To0 ? 6 : field.max;
  for (let v = field.min; v <= limit; v++) {
    if (set[v] === 1) {
      values.push(v);
    }
  }

  return { set, values, unrestricted: raw === '*' };
}

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

function nextRun(expr, after) {
  if (typeof expr !== 'string') {
    throw new TypeError('expr must be a string');
  }
  if (!(after instanceof Date) || !Number.isFinite(after.getTime())) {
    throw new TypeError('after must be a valid Date');
  }

  const trimmed = expr.trim();
  if (trimmed.length === 0) {
    throw new SyntaxError('Cron expression must not be empty');
  }

  const parts = trimmed.split(/[ \t]+/);
  if (parts.length !== 5) {
    throw new SyntaxError(`Expected 5 cron fields, got ${parts.length}`);
  }

  const minField = parseField(parts[0], FIELDS[0]);
  const hourField = parseField(parts[1], FIELDS[1]);
  const domField = parseField(parts[2], FIELDS[2]);
  const monthField = parseField(parts[3], FIELDS[3]);
  const dowField = parseField(parts[4], FIELDS[4]);

  const minutes = minField.values;
  const hours = hourField.values;
  const months = monthField.values;
  const domSet = domField.set;
  const dowSet = dowField.set;
  const bothRestricted = !domField.unrestricted && !dowField.unrestricted;

  const startMs = Math.floor(after.getTime() / 60000) * 60000 + 60000;
  const MAX_TIME = 8640000000000000;
  if (startMs > MAX_TIME) {
    return null;
  }

  const limitDate = new Date(after.getTime());
  limitDate.setUTCFullYear(limitDate.getUTCFullYear() + 10);
  const rawLimitMs = limitDate.getTime();
  const limitMs = Number.isNaN(rawLimitMs) ? MAX_TIME : rawLimitMs;
  const maxYear = new Date(limitMs).getUTCFullYear();

  const startDate = new Date(startMs);
  const startYear = startDate.getUTCFullYear();
  const startMonth = startDate.getUTCMonth() + 1;
  const startDay = startDate.getUTCDate();
  const startHour = startDate.getUTCHours();
  const startMinute = startDate.getUTCMinutes();

  const tmp = new Date(0);

  for (let y = startYear; y <= maxYear; y++) {
    for (let mi = 0; mi < months.length; mi++) {
      const m = months[mi];
      if (y === startYear && m < startMonth) continue;

      const maxDay = daysInMonth(y, m);
      const firstDay = (y === startYear && m === startMonth) ? startDay : 1;
      if (firstDay > maxDay) continue;

      tmp.setUTCFullYear(y, m - 1, 1);
      tmp.setUTCHours(0, 0, 0, 0);
      const firstDow = tmp.getUTCDay();

      for (let d = firstDay; d <= maxDay; d++) {
        const dow = (firstDow + d - 1) % 7;
        const dayMatches = bothRestricted
          ? (domSet[d] === 1 || dowSet[dow] === 1)
          : (domSet[d] === 1 && dowSet[dow] === 1);
        if (!dayMatches) continue;

        const isStartDay = (y === startYear && m === startMonth && d === startDay);
        const minHour = isStartDay ? startHour : 0;

        for (let hi = 0; hi < hours.length; hi++) {
          const h = hours[hi];
          if (h < minHour) continue;

          const minMinute = (isStartDay && h === startHour) ? startMinute : 0;

          for (let mini = 0; mini < minutes.length; mini++) {
            const min = minutes[mini];
            if (min < minMinute) continue;

            tmp.setUTCFullYear(y, m - 1, d);
            tmp.setUTCHours(h, min, 0, 0);
            const ts = tmp.getTime();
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
