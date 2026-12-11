'use strict';

function isPlainObject(o) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return false;
  const p = Object.getPrototypeOf(o);
  return p === Object.prototype || p === null;
}

function parseCsv(text, opts) {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  let delimiter = ',';
  if (opts !== undefined) {
    if (!isPlainObject(opts)) throw new TypeError('opts must be a plain object');
    if (opts.delimiter !== undefined) {
      const d = opts.delimiter;
      if (typeof d !== 'string' || d.length !== 1 || d === '"' || d === '\r' || d === '\n') {
        throw new RangeError('invalid delimiter');
      }
      delimiter = d;
    }
  }
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const n = text.length;
  const rows = [];
  if (n === 0) return rows;
  let i = 0;
  while (i < n) {
    const row = [];
    let endedRecord = false;
    while (true) {
      let field = '';
      if (text[i] === '"') {
        i++;
        let closed = false;
        while (i < n) {
          const c = text[i];
          if (c === '"') {
            if (text[i + 1] === '"') { field += '"'; i += 2; }
            else { i++; closed = true; break; }
          } else { field += c; i++; }
        }
        if (!closed) throw new SyntaxError('unterminated quoted field');
        if (i < n) {
          const c = text[i];
          if (c === delimiter) { /* handled below */ }
          else if (c === '\n') { /* ok */ }
          else if (c === '\r' && text[i + 1] === '\n') { /* ok */ }
          else throw new SyntaxError('unexpected character after closing quote');
        }
      } else {
        const start = i;
        while (i < n) {
          const c = text[i];
          if (c === delimiter || c === '\n' || (c === '\r' && text[i + 1] === '\n')) break;
          i++;
        }
        field = text.slice(start, i);
      }
      row.push(field);
      if (i >= n) { endedRecord = true; break; }
      if (text[i] === delimiter) {
        i++;
        if (i >= n) { row.push(''); endedRecord = true; break; }
        continue;
      }
      i += text[i] === '\r' ? 2 : 1;
      endedRecord = true;
      break;
    }
    rows.push(row);
  }
  return rows;
}

module.exports = { parseCsv };
