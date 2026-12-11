const { load, run, assert, throwsT } = require('./harness');
const { Inventory: I } = load();
const eq = assert.deepStrictEqual;
const mk = (o) => new I(Object.assign({ slots: 4, stackLimits: { a: 5, b: 3 }, defaultStack: 1 }, o || {}));
const msg = (fn, m) => assert.throws(fn, e => e instanceof Error && e.message === m);
run([
  ['ctor validation', () => { throwsT(() => new I({ slots: 0 }), RangeError); throwsT(() => new I({ slots: 2.5 }), RangeError); throwsT(() => new I({ slots: 2, defaultStack: 0 }), RangeError); throwsT(() => new I({ slots: 2, stackLimits: { a: 0 } }), RangeError); throwsT(() => new I({ slots: 2, stackLimits: 'x' }), TypeError); }],
  ['add fills in order', () => { const v = mk(); assert.strictEqual(v.add('a', 7), 7); eq(v.snapshot(), [{ item: 'a', qty: 5 }, { item: 'a', qty: 2 }, null, null]); }],
  ['add tops up before new slot', () => { const v = mk(); v.add('a', 2); v.add('b', 1); assert.strictEqual(v.add('a', 4), 4); eq(v.snapshot(), [{ item: 'a', qty: 5 }, { item: 'b', qty: 1 }, { item: 'a', qty: 1 }, null]); }],
  ['add partial when full', () => { const v = mk({ slots: 2 }); assert.strictEqual(v.add('a', 20), 10); assert.strictEqual(v.add('a', 1), 0); }],
  ['add validation', () => { const v = mk(); throwsT(() => v.add('', 1), TypeError); throwsT(() => v.add('a', 0), RangeError); throwsT(() => v.add('a', 1.5), RangeError); throwsT(() => v.add('a', '1'), TypeError); throwsT(() => v.add(5, 1), TypeError); }],
  ['default stack 1', () => { const v = mk(); assert.strictEqual(v.add('zzz', 3), 3); eq(v.snapshot().filter(Boolean).length, 3); }],
  ['prototype keys use default', () => { const v = mk({ slots: 3 }); assert.strictEqual(v.add('constructor', 3), 3); assert.strictEqual(v.add('toString', 1), 0); eq(v.snapshot()[0], { item: 'constructor', qty: 1 }); }],
  ['count', () => { const v = mk(); v.add('a', 7); assert.strictEqual(v.count('a'), 7); assert.strictEqual(v.count('q'), 0); }],
  ['remove from highest slot first', () => { const v = mk(); v.add('a', 7); assert.strictEqual(v.remove('a', 3), 3); eq(v.snapshot(), [{ item: 'a', qty: 4 }, null, null, null]); }],
  ['remove spans stacks and frees slots', () => { const v = mk(); v.add('a', 12); v.remove('a', 8); eq(v.snapshot(), [{ item: 'a', qty: 4 }, null, null, null]); }],
  ['remove across interleaved items', () => { const v = mk(); v.add('a', 2); v.add('b', 3); v.add('a', 5); v.remove('a', 6); eq(v.snapshot(), [{ item: 'a', qty: 1 }, { item: 'b', qty: 3 }, null, null]); }],
  ['remove insufficient leaves unchanged', () => { const v = mk(); v.add('a', 4); const s = v.snapshot(); msg(() => v.remove('a', 5), 'insufficient'); eq(v.snapshot(), s); }],
  ['remove validation', () => { const v = mk(); throwsT(() => v.remove('a', 0), RangeError); throwsT(() => v.remove('', 1), TypeError); }],
  ['snapshot is a copy', () => { const v = mk(); v.add('a', 2); const s = v.snapshot(); s[0].qty = 99; s[1] = { item: 'x', qty: 1 }; eq(v.snapshot()[0], { item: 'a', qty: 2 }); assert.strictEqual(v.snapshot().length, 4); eq(v.snapshot()[1], null); }],
  ['capacityFor', () => { const v = mk({ slots: 3 }); v.add('a', 3); assert.strictEqual(v.capacityFor('a'), 12); assert.strictEqual(v.capacityFor('b'), 6); assert.strictEqual(v.capacityFor('zz'), 2); }],
  ['capacityFor full', () => { const v = mk({ slots: 1 }); v.add('a', 5); assert.strictEqual(v.capacityFor('a'), 0); assert.strictEqual(v.capacityFor('b'), 0); }],
  ['batch success', () => { const v = mk(); assert.strictEqual(v.batch([{ op: 'add', item: 'a', qty: 6 }, { op: 'remove', item: 'a', qty: 2 }]), 2); assert.strictEqual(v.count('a'), 4); }],
  ['batch rollback no space', () => { const v = mk({ slots: 2 }); v.add('a', 3); const s = v.snapshot(); msg(() => v.batch([{ op: 'remove', item: 'a', qty: 2 }, { op: 'add', item: 'b', qty: 3 }, { op: 'add', item: 'a', qty: 20 }]), 'no space'); eq(v.snapshot(), s); }],
  ['batch rollback keeps slot positions', () => { const v = mk(); v.add('a', 2); v.add('b', 1); v.add('a', 5); v.remove('b', 1); const s = v.snapshot(); msg(() => v.batch([{ op: 'remove', item: 'a', qty: 7 }, { op: 'add', item: 'b', qty: 1 }, { op: 'remove', item: 'zz', qty: 1 }]), 'insufficient'); eq(v.snapshot(), s); }],
  ['batch bad op rollback', () => { const v = mk(); v.add('a', 1); const s = v.snapshot(); msg(() => v.batch([{ op: 'add', item: 'a', qty: 1 }, { op: 'nuke', item: 'a', qty: 1 }]), 'bad op'); eq(v.snapshot(), s); throwsT(() => v.batch('x'), TypeError); }],
  ['batch empty and invalid qty rollback', () => { const v = mk(); assert.strictEqual(v.batch([]), 0); v.add('a', 1); const s = v.snapshot(); throwsT(() => v.batch([{ op: 'add', item: 'a', qty: 1 }, { op: 'add', item: 'a', qty: -1 }]), RangeError); eq(v.snapshot(), s); }],
  ['transfer basic', () => { const x = mk(), y = mk({ stackLimits: { a: 2 } }); x.add('a', 5); assert.strictEqual(I.transfer(x, y, 'a', 3), 3); assert.strictEqual(x.count('a'), 2); eq(y.snapshot(), [{ item: 'a', qty: 2 }, { item: 'a', qty: 1 }, null, null]); }],
  ['transfer no space throws and unchanged', () => { const x = mk(), y = mk({ slots: 1 }); x.add('a', 5); y.add('b', 1); const sx = x.snapshot(), sy = y.snapshot(); msg(() => I.transfer(x, y, 'a', 2), 'no space'); eq(x.snapshot(), sx); eq(y.snapshot(), sy); }],
  ['transfer partial moves what fits', () => { const x = mk(), y = mk({ slots: 1, stackLimits: { a: 3 } }); x.add('a', 5); assert.strictEqual(I.transfer(x, y, 'a', 5, { partial: true }), 3); assert.strictEqual(x.count('a'), 2); assert.strictEqual(y.count('a'), 3); }],
  ['transfer insufficient even with partial', () => { const x = mk(), y = mk(); x.add('a', 2); msg(() => I.transfer(x, y, 'a', 3, { partial: true }), 'insufficient'); assert.strictEqual(x.count('a'), 2); assert.strictEqual(y.count('a'), 0); }],
  ['transfer partial zero capacity no change', () => { const x = mk(), y = mk({ slots: 1 }); x.add('a', 2); y.add('b', 1); assert.strictEqual(I.transfer(x, y, 'a', 2, { partial: true }), 0); assert.strictEqual(x.count('a'), 2); }],
  ['transfer arg checks', () => { const x = mk(); msg(() => I.transfer(x, x, 'a', 1), 'same inventory'); throwsT(() => I.transfer(x, {}, 'a', 1), TypeError); }],
]);
