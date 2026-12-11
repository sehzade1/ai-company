const path = require('path');
const assert = require('assert');
exports.assert = assert;
exports.load = function () {
  const p = path.resolve(process.argv[2] || '');
  try { return require(p); } catch (e) { console.log('LOADFAIL ' + e.message); return {}; }
};
exports.run = function (cases) {
  let pass = 0; const fails = [];
  for (const [name, fn] of cases) {
    try { fn(); pass++; } catch (e) { fails.push(name + ' :: ' + String(e && e.message).split('\n')[0].slice(0, 80)); }
  }
  console.log('PASS ' + pass + '/' + cases.length);
  for (const f of fails) console.log('FAIL ' + f);
};
exports.throwsT = (fn, T) => assert.throws(fn, e => e instanceof T);
