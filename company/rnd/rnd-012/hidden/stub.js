module.exports = {
  mergeRanges: (r) => r,
  parseCsv: (t) => t.split('\n').map(l => l.split(',')),
  Inventory: class { constructor() {} add() { return 0; } remove() { return 0; } count() { return 0; } snapshot() { return []; } capacityFor() { return 0; } batch() { return 0; } static transfer() { return 0; } },
};
