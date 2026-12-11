'use strict';

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function parseCsv(text, opts) {
  if (typeof text !== 'string') {
    throw new TypeError('text must be a string');
  }

  if (opts !== undefined && !isPlainObject(opts)) {
    throw new TypeError('opts must be a plain object');
  }

  const { delimiter = ',' } = opts || {};

  if (
    typeof delimiter !== 'string' ||
    delimiter.length !== 1 ||
    delimiter === '"' ||
    delimiter === '\r' ||
    delimiter === '\n'
  ) {
    throw new RangeError(
      "delimiter must be a single character string other than ', \\r, or \\n"
    );
  }

  if (text.charCodeAt(0) === 0xFEFF) {
    text = text.slice(1);
  }

  const rows = [];
  const len = text.length;
  let i = 0;

  while (i < len) {
    const row = [];

    while (true) {
      let field;

      if (i < len && text[i] === '"') {
        i++;
        let start = i;
        let closed = false;
        field = '';

        while (i < len) {
          if (text[i] === '"') {
            if (text[i + 1] === '"') {
              field += text.slice(start, i) + '"';
              i += 2;
              start = i;
            } else {
              field += text.slice(start, i);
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

        if (
          i < len &&
          text[i] !== delimiter &&
          text[i] !== '\n' &&
          !(text[i] === '\r' && text[i + 1] === '\n')
        ) {
          throw new SyntaxError('Unexpected character after closing quote');
        }
      } else {
        const start = i;
        while (i < len) {
          const ch = text[i];
          if (
            ch === delimiter ||
            ch === '\n' ||
            (ch === '\r' && text[i + 1] === '\n')
          ) {
            break;
          }
          i++;
        }
        field = text.slice(start, i);
      }

      row.push(field);

      if (i < len && text[i] === delimiter) {
        i++;
      } else if (i < len && text[i] === '\n') {
        i++;
        break;
      } else if (i < len && text[i] === '\r' && text[i + 1] === '\n') {
        i += 2;
        break;
      } else {
        break;
      }
    }

    rows.push(row);
  }

  return rows;
}

module.exports = { parseCsv };
