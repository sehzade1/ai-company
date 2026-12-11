const { load, run, assert } = require('./harness');
const { diff, applyPatch, PatchError } = load();
const eq = assert.strictEqual;
const thr = (fn, E) => assert.throws(fn, e => e instanceof E);
const pe = (text, patch) => thr(() => applyPatch(text, patch), PatchError);
const H = '--- a\n+++ b\n';
const nums = (n) => Array.from({ length: n }, (_, i) => String(i + 1)).join('\n') + '\n';
const chg = (n, ch) => nums(n).split('\n').map((l, i) => (ch[i + 1] !== undefined ? ch[i + 1] : l)).join('\n');
let seed = 12345; const rnd = (k) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k; };
const rtext = () => { const n = rnd(7); let s = []; for (let i = 0; i < n; i++) s.push('abc'[rnd(3)]); return s.join('\n') + (n && rnd(3) ? '\n' : ''); };
run([
  ['identical gives empty', () => { eq(diff('a\nb\n', 'a\nb\n'), ''); eq(diff('', ''), ''); eq(diff('x', 'x'), ''); }],
  ['spec example 1', () => eq(diff('a\nb\nc\n', 'a\nB\nc\n', { context: 1 }), H + '@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n')],
  ['spec example no newline', () => eq(diff('a\nb', 'a\nb\n'), H + '@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+b\n')],
  ['delete all and insert all', () => { eq(diff('x\ny\n', ''), H + '@@ -1,2 +0,0 @@\n-x\n-y\n'); eq(diff('', 'x\ny\n'), H + '@@ -0,0 +1,2 @@\n+x\n+y\n'); }],
  ['count one omitted', () => { eq(diff('a\n', 'b\n'), H + '@@ -1 +1 @@\n-a\n+b\n'); eq(diff('', 'a\n'), H + '@@ -0,0 +1 @@\n+a\n'); eq(diff('a\n', ''), H + '@@ -1 +0,0 @@\n-a\n'); }],
  ['custom names', () => eq(diff('a\n', 'b\n', { aName: 'old.txt', bName: 'new.txt' }), '--- old.txt\n+++ new.txt\n@@ -1 +1 @@\n-a\n+b\n')],
  ['context zero', () => { eq(diff('a\nb\nc\nd\n', 'a\nX\nc\nY\n', { context: 0 }), H + '@@ -2 +2 @@\n-b\n+X\n@@ -4 +4 @@\n-d\n+Y\n'); eq(diff('a\nb\n', 'a\nX\nb\n', { context: 0 }), H + '@@ -1,0 +2 @@\n+X\n'); eq(diff('a\nX\nb\n', 'a\nb\n', { context: 0 }), H + '@@ -2 +1,0 @@\n-X\n'); }],
  ['hunks merge at gap 2*context', () => eq(diff(nums(8), chg(8, { 3: 'X', 6: 'Y' }), { context: 1 }), H + '@@ -2,6 +2,6 @@\n 2\n-3\n+X\n 4\n 5\n-6\n+Y\n 7\n')],
  ['hunks split at gap above 2*context', () => eq(diff(nums(9), chg(9, { 3: 'X', 7: 'Y' }), { context: 1 }), H + '@@ -2,3 +2,3 @@\n 2\n-3\n+X\n 4\n@@ -6,3 +6,3 @@\n 6\n-7\n+Y\n 8\n')],
  ['default context is 3', () => eq(diff(nums(20), chg(20, { 10: 'X' })), H + '@@ -7,7 +7,7 @@\n 7\n 8\n 9\n-10\n+X\n 11\n 12\n 13\n')],
  ['default context far changes split', () => { const out = diff(nums(30), chg(30, { 3: 'X', 20: 'Y' })); eq(out, H + '@@ -1,6 +1,6 @@\n 1\n 2\n-3\n+X\n 4\n 5\n 6\n@@ -17,7 +17,7 @@\n 17\n 18\n 19\n-20\n+Y\n 21\n 22\n 23\n'); }],
  ['tie break deletes before inserts', () => { eq(diff('a\nb\n', 'b\na\n', { context: 0 }), H + '@@ -1 +0,0 @@\n-a\n@@ -2,0 +2 @@\n+a\n'); eq(diff('a\n', 'b\nc\n', { context: 0 }), H + '@@ -1 +1,2 @@\n-a\n+b\n+c\n'); }],
  ['changed block with several lines', () => eq(diff('a\nb\nc\n', 'a\nX\nY\nc\n'), H + '@@ -1,3 +1,4 @@\n a\n-b\n+X\n+Y\n c\n')],
  ['lcs picks longest', () => eq(diff('a\nb\nc\nd\n', 'b\nd\n', { context: 0 }), H + '@@ -1 +0,0 @@\n-a\n@@ -3 +1,0 @@\n-c\n')],
  ['unterminated context both sides', () => { eq(diff('x\na', 'y\na'), H + '@@ -1,2 +1,2 @@\n-x\n+y\n a\n\\ No newline at end of file\n'); }],
  ['only newline at end changes', () => { eq(diff('a', 'a\n'), H + '@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+a\n'); eq(diff('a\n', 'a'), H + '@@ -1 +1 @@\n-a\n+a\n\\ No newline at end of file\n'); }],
  ['newline only text and blank lines', () => { eq(diff('\n', ''), H + '@@ -1 +0,0 @@\n-\n'); eq(diff('a\n\nb\n', 'a\nb\n'), H + '@@ -1,3 +1,2 @@\n a\n-\n b\n'); }],
  ['carriage return is content', () => eq(diff('a\r\nb\r\n', 'a\nb\r\n'), H + '@@ -1,2 +1,2 @@\n-a\r\n+a\n b\r\n')],
  ['diff argument errors', () => { thr(() => diff('a', 'b', { context: -1 }), RangeError); thr(() => diff('a', 'b', { context: 1.5 }), RangeError); thr(() => diff(1, 'b'), TypeError); thr(() => diff('a', null), TypeError); }],
  ['roundtrip fuzz', () => { for (let k = 0; k < 300; k++) { const a = rtext(), b = rtext(), c = [0, 1, 3][k % 3]; const p = diff(a, b, { context: c }); eq(applyPatch(a, p), b, JSON.stringify([a, b, c, p])); } }],
  ['roundtrip hand cases', () => { for (const [a, b] of [['', ''], ['', 'a'], ['a', ''], ['a\n', 'a'], ['a', 'a\n'], ['a\nb', 'a\nc'], [nums(30), chg(30, { 2: 'X', 29: 'Y' })], ['x\n\n\ny\n', 'x\ny\n']]) for (const c of [0, 1, 2, 3, 10]) eq(applyPatch(a, diff(a, b, { context: c })), b); }],
  ['apply handwritten with header and trailer text', () => { eq(applyPatch('a\nb\nc\n', '--- foo\n+++ bar\n@@ -2 +2 @@ some heading\n-b\n+B\n'), 'a\nB\nc\n'); eq(applyPatch('a\nb\nc\n', 'junk\n@@ -2 +99 @@\n-b\n+B'), 'a\nB\nc\n'); }],
  ['apply empty or hunkless patch', () => { eq(applyPatch('a\nb', ''), 'a\nb'); eq(applyPatch('a\nb', H), 'a\nb'); eq(applyPatch('', ''), ''); }],
  ['apply two hunks use original positions', () => eq(applyPatch(nums(10), '@@ -2,0 +3,2 @@\n+x\n+y\n@@ -5,2 +7 @@\n-5\n-6\n+Z\n'), '1\n2\nx\ny\n3\n4\nZ\n7\n8\n9\n10\n'.replace('3\n4\nZ', '3\n4\nZ'))],
  ['context mismatch rejected', () => { pe('a\nb\nc\n', '@@ -1,3 +1,3 @@\n a\n-X\n+B\n c\n'); pe('a\nb\nc\n', '@@ -1,3 +1,3 @@\n z\n-b\n+B\n c\n'); }],
  ['no offset search', () => { pe('p\na\nb\nc\n', '@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n'); pe('a\nb\nc\n', '@@ -2,3 +2,3 @@\n a\n-b\n+B\n c\n'); }],
  ['hunk past end rejected', () => { pe('a\n', '@@ -2 +2 @@\n-b\n+c\n'); pe('a\nb\n', '@@ -2,2 +2,1 @@\n-b\n-c\n+d\n'); pe('a\n', '@@ -3,0 +4 @@\n+x\n'); }],
  ['bad start rejected', () => { pe('a\n', '@@ -0,1 +1 @@\n-a\n+b\n'); eq(applyPatch('a\n', '@@ -0,0 +1 @@\n+z\n'), 'z\na\n'); eq(applyPatch('a\nb\n', '@@ -1,0 +2 @@\n+X\n'), 'a\nX\nb\n'); eq(applyPatch('a\nb\n', '@@ -2,0 +3 @@\n+X\n'), 'a\nb\nX\n'); }],
  ['overlap and order rejected', () => { pe(nums(6), '@@ -4 +4 @@\n-4\n+X\n@@ -2 +2 @@\n-2\n+Y\n'); pe(nums(6), '@@ -2,2 +2,2 @@\n-2\n-3\n+X\n+Y\n@@ -3 +3 @@\n-3\n+Z\n'); eq(applyPatch(nums(3), '@@ -1 +1 @@\n-1\n+A\n@@ -2 +2 @@\n-2\n+B\n'), 'A\nB\n3\n'); }],
  ['count mismatches rejected', () => { pe('a\nb\nc\n', '@@ -1,3 +1,3 @@\n a\n-b\n+B\n'); pe('a\nb\nc\n', '@@ -1 +1 @@\n-a\n+A\n+B\n'); pe('a\nb\nc\n', '@@ -1 +1 @@\n a\n b\n'); pe('a\n', '@@ -1,2 +1 @@\n-a\n'); pe('a\n', '@@ -1 +1 @@\n-a\n-b\n+c\n'); }],
  ['malformed headers rejected', () => { pe('a\n', '@@ -x +1 @@\n-a\n'); pe('a\n', '@@ -1,1 +1,1\n-a\n+b\n'); pe('a\n', '@@ -1 @@\n-a\n'); pe('a\n', '@@@@\n'); pe('a\n', '@@ -1 +1 @@\n-a\n+b\n@@ nonsense\n'); }],
  ['malformed body rejected', () => { pe('a\nb\n', '@@ -1,2 +1,2 @@\n a\n\n b\n'); pe('a\n', '@@ -1 +1 @@\n*a\n+b\n'); pe('a\n', '@@ -1 +1 @@\n\\ No newline at end of file\n-a\n+b\n'); pe('a\n', '@@ -1 +1 @@\n-a\n+b\ngarbage\n'); pe('a\n', '@@ -1 +1 @@\n-a\n+b\n\n\n'); }],
  ['unterminated lines in patches', () => {
    eq(applyPatch('a\nb', '@@ -1,2 +1,2 @@\n a\n-b\n\\ No newline at end of file\n+b\n'), 'a\nb\n');
    pe('a\nb', '@@ -2 +2 @@\n-b\n+c\n');
    eq(applyPatch('x\na', '@@ -1,2 +1,2 @@\n-x\n+y\n a\n\\ No newline at end of file\n'), 'y\na');
    pe('x\na\n', '@@ -1,2 +1,2 @@\n-x\n+y\n a\n\\ No newline at end of file\n');
    eq(applyPatch('a\n', '@@ -1 +1 @@\n-a\n+a\n\\ No newline at end of file\n'), 'a');
  }],
  ['unterminated in middle rejected', () => { pe('a\nc\n', '@@ -1,2 +1,3 @@\n a\n+b\n\\ No newline at end of file\n c\n'); eq(applyPatch('a\n', '@@ -1 +1,2 @@\n a\n+b\n\\ No newline at end of file\n'), 'a\nb'); }],
  ['apply argument errors', () => { thr(() => applyPatch(1, ''), TypeError); thr(() => applyPatch('a', null), TypeError); const e = (() => { try { applyPatch('a\n', '@@ -1 +1 @@\n-z\n+y\n'); } catch (x) { return x; } })(); assert.ok(e instanceof Error && e.name === 'PatchError'); }],
]);
