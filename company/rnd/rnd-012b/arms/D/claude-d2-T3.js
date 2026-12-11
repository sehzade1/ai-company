'use strict';

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const DAYS = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };

function parseField(text, min, max, names, isDow) {
  const set = new Set();
  const val = (tok) => {
    let v;
    if (/^[0-9]+$/.test(tok)) v = parseInt(tok, 10);
    else if (names && Object.prototype.hasOwnProperty.call(names, tok.toUpperCase())) v = names[tok.toUpperCase()];
    else throw new SyntaxError('Invalid value ' + tok);
    if (v < min || v > max) throw new SyntaxError('Value out of range: ' + tok);
    return v;
  };
  for (const item of text.split(',')) {
    if (item === '') throw new SyntaxError('Empty list item');
    const sl = item.split('/');
    if (sl.length > 2) throw new SyntaxError('Invalid item ' + item);
    let step = null;
    if (sl.length === 2) {
      if (!/^[0-9]+$/.test(sl[1])) throw new SyntaxError('Invalid step');
      step = parseInt(sl[1], 10);
      if (step < 1) throw new SyntaxError('Invalid step');
    }
    const base = sl[0];
    let lo, hi;
    if (base === '*') {
      lo = min;
      hi = isDow ? 6 : max;
    } else {
      const r = base.split('-');
      if (r.length === 1) {
        lo = val(r[0]);
        hi = step === null ? lo : max;
      } else if (r.length === 2) {
        lo = val(r[0]);
        hi = val(r[1]);
        if (lo > hi) throw new SyntaxError('Range start greater than end');
      } else throw new SyntaxError('Invalid item ' + item);
    }
    const s = step === null ? 1 : step;
    for (let v = lo; v <= hi; v += s) set.add(v);
  }
  if (isDow && set.has(7)) { set.delete(7); set.add(0); }
  return set;
}

function parseExpr(expr) {
  const t = expr.replace(/^[ \t]+|[ \t]+$/g, '');
  const f = t === '' ? [] : t.split(/[ \t]+/);
  if (f.length !== 5) throw new SyntaxError('Cron expression must have 5 fields');
  return {
    minutes: parseField(f[0], 0, 59, null, false),
    hours: parseField(f[1], 0, 23, null, false),
    dom: parseField(f[2], 1, 31, null, false),
    months: parseField(f[3], 1, 12, MONTHS, false),
    dow: parseField(f[4], 0, 7, DAYS, true),
    domStar: f[2] === '*',
    dowStar: f[4] === '*',
  };
}

function utcDay(y, m, d) {
  const dt = new Date(0);
  dt.setUTCFullYear(y, m, d);
  return dt.getTime();
}

function nextRun(expr, after) {
  if (typeof expr !== 'string') throw new TypeError('expr must be a string');
  if (!(after instanceof Date) || isNaN(after.getTime())) throw new TypeError('after must be a valid Date');
  const c = parseExpr(expr);

  const startMs = Math.floor(after.getTime() / 60000) * 60000 + 60000;
  const lim = new Date(after.getTime());
  lim.setUTCFullYear(lim.getUTCFullYear() + 10);
  let limitMs = lim.getTime();
  if (isNaN(limitMs)) limitMs = 8640000000000000;
  if (startMs > 8640000000000000) return null;

  const hours = Array.from(c.hours).sort((a, b) => a - b);
  const minutes = Array.from(c.minutes).sort((a, b) => a - b);
  const DAY = 86400000;
  const s = new Date(startMs);
  const startMin = s.getUTCHours() * 60 + s.getUTCMinutes();
  let dayMs = utcDay(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
  let first = true;

  while (dayMs <= limitMs) {
    const d = new Date(dayMs);
    if (isNaN(d.getTime())) return null;
    const month = d.getUTCMonth() + 1;
    if (!c.months.has(month)) {
      dayMs = utcDay(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
      first = false;
      continue;
    }
    const domOk = c.dom.has(d.getUTCDate());
    const dowOk = c.dow.has(d.getUTCDay());
    const dayOk = (!c.domStar && !c.dowStar) ? (domOk || dowOk) : (domOk && dowOk);
    if (dayOk) {
      const from = first ? startMin : 0;
      for (const h of hours) {
        if (h * 60 + 59 < from) continue;
        for (const m of minutes) {
          if (h * 60 + m < from) continue;
          const res = dayMs + (h * 60 + m) * 60000;
          if (res > limitMs) return null;
          return new Date(res);
        }
      }
    }
    first = false;
    dayMs += DAY;
  }
  return null;
}

module.exports = { nextRun };
