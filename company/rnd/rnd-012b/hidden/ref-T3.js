'use strict';
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const DOW = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
const bad = (m) => { throw new SyntaxError(m); };
function parseField(text, min, max, names, isDow) {
  const out = new Set();
  const val = (s) => {
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    if (names && Object.prototype.hasOwnProperty.call(names, s.toUpperCase())) return names[s.toUpperCase()];
    return bad('value ' + s);
  };
  for (const item of text.split(',')) {
    if (item === '') bad('empty item');
    const [base, step, extra] = item.split('/');
    if (extra !== undefined) bad('two slashes');
    let n = 1;
    if (step !== undefined) { if (!/^\d+$/.test(step)) bad('step'); n = parseInt(step, 10); if (n < 1) bad('step 0'); }
    let a, b;
    if (base === '*') { a = min; b = isDow ? 6 : max; }
    else if (base.includes('-')) {
      const parts = base.split('-');
      if (parts.length !== 2) bad('range');
      a = val(parts[0]); b = val(parts[1]);
      if (a > b) bad('a>b');
    } else {
      a = val(base);
      b = step !== undefined ? max : a;
    }
    const hi = isDow ? 7 : max;
    if (a < min || b > hi || a > hi || b < min) bad('range ' + item);
    if (step === undefined && base !== '*' && !base.includes('-')) b = a;
    for (let v = a; v <= b; v += n) out.add(isDow && v === 7 ? 0 : v);
  }
  return out;
}
function parse(expr) {
  const f = expr.trim().split(/[ \t]+/);
  if (f.length !== 5 || f[0] === '') bad('fields');
  return {
    min: parseField(f[0], 0, 59), hour: parseField(f[1], 0, 23), dom: parseField(f[2], 1, 31),
    mon: parseField(f[3], 1, 12, MON), dow: parseField(f[4], 0, 7, DOW, true),
    domStar: f[2] === '*', dowStar: f[4] === '*',
  };
}
const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const dim = (y, m) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
function nextRun(expr, after) {
  if (typeof expr !== 'string' || !(after instanceof Date) || isNaN(after.getTime())) throw new TypeError('args');
  const c = parse(expr);
  const hours = [...c.hour].sort((a, b) => a - b), mins = [...c.min].sort((a, b) => a - b);
  const t0 = after.getTime();
  const start = Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate());
  const limit = Date.UTC(after.getUTCFullYear() + 10, after.getUTCMonth(), after.getUTCDate(), after.getUTCHours(), after.getUTCMinutes(), after.getUTCSeconds(), after.getUTCMilliseconds());
  for (let d = 0; d < 3700; d++) {
    const day = new Date(start + d * 86400000);
    const y = day.getUTCFullYear(), m = day.getUTCMonth() + 1, dd = day.getUTCDate();
    if (!c.mon.has(m) || dd > dim(y, m)) continue;
    const domOk = c.dom.has(dd), dowOk = c.dow.has(day.getUTCDay());
    const ok = (!c.domStar && !c.dowStar) ? (domOk || dowOk) : (domOk && dowOk);
    if (!ok) continue;
    for (const h of hours) for (const mi of mins) {
      const t = start + d * 86400000 + h * 3600000 + mi * 60000;
      if (t > t0) return t <= limit ? new Date(t) : null;
    }
  }
  return null;
}
module.exports = { nextRun };
