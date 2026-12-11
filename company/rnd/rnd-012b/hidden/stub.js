class PatchError extends Error {}
module.exports = {
  satisfies: (v, r) => v === r, compare: () => 0, valid: (v) => typeof v === 'string' && v.split('.').length === 3,
  evaluate: (e) => Number(e), nextRun: (e, a) => new Date(a.getTime() + 60000),
  diff: (a, b) => (a === b ? '' : '--- a\n+++ b\n'), applyPatch: (t) => t, PatchError,
};
