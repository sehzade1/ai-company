'use strict';

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const DAYS = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };

function parseField(text, min, max, names, isDow) {
  const set = new Set();
  const val = (tok) => {
    let v;
    if (/^[0-9]+$/.test(tok)) v = Number(tok);
    else if (names && Object.prototype.hasOwnProperty.call(names, tok.toUpperCase())) v = names[tok.toUpperCase()];
    else throw new SyntaxError('Invalid value: ' + tok);
    if (v < min || v > max) throw new SyntaxError('Value out of range: ' + tok);
    return v;
  };
  for (const item of text.split(',')) {
    if (item === '') throw new SyntaxError('Empty list item');
    const sp = item.split('/');
    if (sp.length > 2) throw new SyntaxError('Invalid step');
    let step = null;
    if (sp.length === 2) {
      if (!/^[0-9]+$/.test(sp[1])) throw new SyntaxError('Invalid step');
      step = Number(sp[1]);
      if (step < 1) throw new SyntaxError('Invalid step');
    }
    const base = sp[0];
    let lo, hi;
    if (base === '*') {
      lo = min;
      hi = isDow ? 6 : max;
    } else if (base.includes('-')) {
      const r = base.split('-');
      if (r.length !== 2) throw new SyntaxError('Invalid range');
      lo = val(r[0]);
      hi = val(r[1]);
      if (lo > hi) throw new SyntaxError('Invalid range');
    } else {
      lo = val(base);
      hi = step === null ? lo : max;
    }
    const st = step === null ? 1 : step;
    for (let v = lo; v <= hi; v += st) set.add(isDow && v === 7 ? 0 : v);
  }
  return set;
}

function parseExpr(expr) {
  const t = expr.replace(/^[ \t]+|[ \t]+$/g, '');
  const f = t.split(/[ \t]+/);
  if (f.length !== 5) throw new SyntaxError('Expected 5 fields');
  return {
    minutes: [...parseField(f[0], 0, 59, null, false)].sort((a, b) => a - b),
    hours: [...parseField(f[1], 0, 23, null, false)].sort((a, b) => a - b),
    dom: parseField(f[2], 1, 31, null, false),
    months: parseField(f[3], 1, 12, MONTHS, false),
    dow: parseField(f[4], 0, 7, DAYS, true),
    domStar: f[2] === '*',
    dowStar: f[4] === '*',
  };
}

function nextRun(expr, after) {
  if (typeof expr !== 'string') throw new TypeError('expr must be a string');
  if (!(after instanceof Date) || Number.isNaN(after.getTime())) throw new TypeError('after must be a valid Date');
  const c = parseExpr(expr);
  const DAY = 86400000;
  const start = Math.floor(after.getTime() / 60000) * 60000 + 60000;
  const limDate = new Date(after.getTime());
  limDate.setUTCFullYear(limDate.getUTCFullYear() + 10);
  const lim = limDate.getTime();
  const firstDay = Math.floor(start / DAY) * DAY;
  for (let d = firstDay; d <= lim; d += DAY) {
    const dt = new Date(d);
    if (!c.months.has(dt.getUTCMonth() + 1)) continue;
    const domOk = c.dom.has(dt.getUTCDate());
    const dowOk = c.dow.has(dt.getUTCDay());
    const dayOk = (!c.domStar && !c.dowStar) ? (domOk || dowOk) : (domOk && dowOk);
    if (!dayOk) continue;
    const minOfDay = d === firstDay ? (start - d) / 60000 : 0;
    for (const h of c.hours) {
      for (const mi of c.minutes) {
        const tm = h * 60 + mi;
        if (tm >= minOfDay) {
          const r = d + tm * 60000;
          return r <= lim ? new Date(r) : null;
        }
      }
    }
  }
  return null;
}

module.exports = { nextRun };
