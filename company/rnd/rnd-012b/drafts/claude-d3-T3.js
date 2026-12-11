'use strict';

const MONTHS = new Map([
  ['JAN', 1], ['FEB', 2], ['MAR', 3], ['APR', 4], ['MAY', 5], ['JUN', 6],
  ['JUL', 7], ['AUG', 8], ['SEP', 9], ['OCT', 10], ['NOV', 11], ['DEC', 12],
]);
const DOWS = new Map([
  ['SUN', 0], ['MON', 1], ['TUE', 2], ['WED', 3], ['THU', 4], ['FRI', 5], ['SAT', 6],
]);

function bad(msg) { return new SyntaxError('Invalid cron expression: ' + msg); }

function parseField(text, min, max, names, isDow) {
  const set = new Array(max + 1).fill(false);
  const pv = (s) => {
    if (/^[0-9]+$/.test(s)) return Number(s);
    if (names && /^[A-Za-z]+$/.test(s)) {
      const v = names.get(s.toUpperCase());
      if (v !== undefined) return v;
    }
    throw bad('bad value "' + s + '"');
  };
  for (const item of text.split(',')) {
    if (item === '') throw bad('empty item');
    const parts = item.split('/');
    if (parts.length > 2) throw bad(item);
    const base = parts[0];
    let step = 1;
    const hasStep = parts.length === 2;
    if (hasStep) {
      if (!/^[0-9]+$/.test(parts[1])) throw bad('bad step');
      step = Number(parts[1]);
      if (step < 1) throw bad('step must be >= 1');
    }
    if (base === '') throw bad(item);
    let lo, hi;
    if (base === '*') {
      lo = min;
      hi = isDow ? 6 : max;
    } else if (base.includes('-')) {
      const r = base.split('-');
      if (r.length !== 2) throw bad(item);
      lo = pv(r[0]);
      hi = pv(r[1]);
      if (lo > hi) throw bad('range start > end');
    } else {
      lo = pv(base);
      hi = hasStep ? max : lo;
    }
    if (lo < min || lo > max || hi < min || hi > max) throw bad('value out of range');
    for (let v = lo; v <= hi; v += step) set[v] = true;
  }
  if (isDow && set[7]) { set[0] = true; set[7] = false; }
  return set;
}

function parseExpr(expr) {
  const trimmed = expr.replace(/^[ \t]+|[ \t]+$/g, '');
  const f = trimmed === '' ? [] : trimmed.split(/[ \t]+/);
  if (f.length !== 5) throw bad('expected 5 fields');
  return {
    minutes: parseField(f[0], 0, 59, null, false),
    hours: parseField(f[1], 0, 23, null, false),
    dom: parseField(f[2], 1, 31, null, false),
    months: parseField(f[3], 1, 12, MONTHS, false),
    dow: parseField(f[4], 0, 7, DOWS, true),
    domStar: f[2] === '*',
    dowStar: f[4] === '*',
  };
}

function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
function daysIn(y, mo) { // mo 0-based
  if (mo === 1) return isLeap(y) ? 29 : 28;
  return (mo === 3 || mo === 5 || mo === 8 || mo === 10) ? 30 : 31;
}

function nextRun(expr, after) {
  if (typeof expr !== 'string') throw new TypeError('expr must be a string');
  if (!(after instanceof Date) || Number.isNaN(after.getTime())) {
    throw new TypeError('after must be a valid Date');
  }
  const c = parseExpr(expr);
  const afterMs = after.getTime();
  const startMs = Math.floor(afterMs / 60000) * 60000 + 60000;
  const lim = new Date(afterMs);
  lim.setUTCFullYear(lim.getUTCFullYear() + 10);
  const endMs = lim.getTime();
  if (Number.isNaN(endMs) || Number.isNaN(new Date(startMs).getTime())) return null;

  const start = new Date(startMs);
  const sh = start.getUTCHours();
  const sm = start.getUTCMinutes();
  const startDayMs = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  let dayMs = startDayMs;

  while (dayMs <= endMs) {
    const dt = new Date(dayMs);
    const Y = dt.getUTCFullYear();
    const Mo = dt.getUTCMonth();
    const D = dt.getUTCDate();
    if (!c.months[Mo + 1]) {
      dayMs = Date.UTC(Y, Mo + 1, 1);
      continue;
    }
    if (D <= daysIn(Y, Mo)) {
      const domOk = c.dom[D];
      const dowOk = c.dow[dt.getUTCDay()];
      const dayOk = (!c.domStar && !c.dowStar) ? (domOk || dowOk) : (domOk && dowOk);
      if (dayOk) {
        const h0 = dayMs === startDayMs ? sh : 0;
        const m0 = dayMs === startDayMs ? sm : 0;
        for (let h = h0; h < 24; h++) {
          if (!c.hours[h]) continue;
          for (let m = (h === h0 ? m0 : 0); m < 60; m++) {
            if (!c.minutes[m]) continue;
            const res = dayMs + h * 3600000 + m * 60000;
            return res <= endMs ? new Date(res) : null;
          }
        }
      }
    }
    dayMs += 86400000;
  }
  return null;
}

module.exports = { nextRun };
