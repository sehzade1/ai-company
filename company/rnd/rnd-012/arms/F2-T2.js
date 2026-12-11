'use strict';

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function parseCsv(text, opts) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  let delimiter = ',';
  if (opts !== undefined) {
    if (!isPlainObject(opts)) {
      throw new TypeError('opts must be a plain object');
    }
    if (opts.delimiter !== undefined) {
      delimiter = opts.delimiter;
      if (
        typeof delimiter !== 'string' ||
        delimiter.length !== 1 ||
        delimiter === '\u0022' ||
        delimiter === '\r' ||
        delimiter === '\n'
      ) {
        throw new RangeError(
          'delimiter must be a single character string other than quote, CR, or LF'
        );
      }
    }
  }

  const len = text.length;
  let i = len > 0 && text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const rows = [];

  while (i < len) {
    const row = [];
    while (true) {
      if (i < len && text[i] === '\u0022') {
        i++;
        let field = '';
        let chunkStart = i;
        let closed = false;
        while (i < len) {
          if (text[i] === '\u0022') {
            field += text.slice(chunkStart, i);
            if (i + 1 < len && text[i + 1] === '\u0022') {
              field += '\u0022';
              i += 2;
              chunkStart = i;
            } else {
              i++;
              closed = true;
              break;
            }
          } else {
            i++;
          }
        }
        if (!closed) {
          throw new SyntaxError('Unterminated quoted field');
        }
        row.push(field);
      } else {
        const start = i;
        while (i < len) {
          const ch = text[i];
          if (
            ch === delimiter ||
            ch === '\n' ||
            (ch === '\r' && i + 1 < len && text[i + 1] === '\n')
          ) {
            break;
          }
          i++;
        }
        row.push(text.slice(start, i));
      }

      if (i === len) {
        break;
      }
      if (text[i] === delimiter) {
        i++;
        continue;
      }
      if (text[i] === '\n') {
        i++;
        break;
      }
      if (text[i] === '\r' && i + 1 < len && text[i + 1] === '\n') {
        i += 2;
        break;
      }
      throw new SyntaxError('Unexpected character after closing quote');
    }
    rows.push(row);
  }

  return rows;
}

module.exports = { parseCsv };
