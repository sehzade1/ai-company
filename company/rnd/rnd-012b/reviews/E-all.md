# Static review E-all (rnd-012b)

## (1) drafts/gemini-d1-T1.js vs T1.md

REAL BUGS
1. `<*` / `>*` ("none") is encoded as `NONE_BOUND = bound('<', 0n,0n,0n, null)`. A real `<0.0.0` bound is satisfied by `0.0.0-<pre>` through precedence, so "none" is not "nothing satisfies it" once another comparator in the same alternative carries a `0.0.0-x` prerelease.
   - Input: `satisfies('0.0.0-alpha', '>=0.0.0-alpha <*')`.
   - Expected: `false`, because `<*` is none.
   - Actual: `true`. `>=0.0.0-alpha` passes. `<0.0.0` passes by precedence, since `0.0.0-alpha < 0.0.0`. The prerelease rule passes through the first comparator.
   - Same for `'>0.0.0-a <*'` with `0.0.0-b`.
   - This is an exotic case. Draft 2 handles it with an explicit `none` op.

No other deviations found. I traced these cases and they match the spec: the grammar edge cases (`1.2.x-beta`, `x.2.3`, `~>`, `>= 1.0.0`, `==1.0.0`, `1.2.3-`, leading zeros), `^0.0`, `^0`, `^0.0.3`, hyphen ranges, the prerelease rule, empty alternatives, and BigInt comparisons.

MINOR
- `satisfies` returns `false` for an invalid version before parsing the range, so `satisfies('bad', '>>>')` returns `false` instead of throwing `SyntaxError`. The spec is ambiguous here. Draft 2 does the same.
- `OPS` is matched by `startsWith` order. This works, but a bare `=` followed by an empty rest relies on `parsePartialVersion('')` returning null. It does, so the result is a SyntaxError.
- `parseRange` is re-run on every call, with no caching. Fine.

## (2) drafts/gemini-d2-T1.js vs T1.md

REAL BUGS: none found.

I traced these cases and they match the spec:
- Version parsing: the build suffix is split off first, then the prerelease on the first `-`. This handles `1.2.3-beta+exp.sha-5`, `1.2.3+`, `1.2.3-`, and `01` / `0a` identifiers.
- Partial versions, including `1.0.0-2.0.0` as a single version and prerelease/build on a wildcard being a SyntaxError.
- Every operator for the full, `M.m`, `M` and `*` forms, including `^0.0`, `^0`, `^0.0.p` and the `<*` / `>*` none case.
- Hyphen ranges with a wildcard B and with an operator inside A or B (SyntaxError).
- The prerelease rule, empty alternatives, `~>`, and `>= 1.0.0`.

MINOR
- An invalid version with an invalid range returns `false` instead of `SyntaxError` (spec ambiguous, same as draft 1).
- `NONE_CMP` has no `pre` field. This is safe only because the `none` check returns first. A future refactor could hit `undefined !== null`.
- `parsePartial` accepts any `s.split('.')` length up to 3 after stripping `-`/`+`. This is correct, only noted.

## (3) drafts/gemini-d1-T4.js vs T4.md

REAL BUGS: none found.

I traced these cases and they match the spec:
- `splitLines` (`''`, `'\n'`, `'a\n\n'`, `'a'`) and the LCS table with the exact walk (delete when `L[i+1][j] >= L[i][j+1]`).
- Hunk grouping (`<= 2*context`, `context: 0`) and clamping.
- Header starts: `aIdx`/`bIdx` for a zero count, and `,count` omitted only for count 1.
- Both spec examples, and `''` for equal texts.
- The `\ No newline` marker for context, `-` and `+` lines. The round trip `a='a'`, `b='a\n'` gives `-a`, marker, `+a`, which parses and applies correctly.
- The patch parser: the marker handled both inside the body and directly after the last body line, an empty body line, extra body lines, a bad `@@` header, trailing garbage, and `\` in the wrong place.
- `applyPatch`: `oldStart` 0 with `oldCount > 0`, insert-after-line for `oldCount` 0, out of order or overlapping hunks, running past the end, and an unterminated line in the middle of the result.

MINOR
- An `oldCount = 0` hunk with `oldStart > lines.length` throws "runs past end". The spec is silent on this, and it is reasonable.
- The `L` table is O(n*m) Int32 memory. Fine for the spec.
- `diff` accepts any non-null `opts` and destructures it. A non-object such as a number is silently treated as `{}`.

## (4) drafts/gemini-d3-T3.js vs T3.md

REAL BUGS: none found.

I traced these cases and they match the spec:
- Field parsing: `*`, `*/n`, `a/n` (-> `a-max/n`, including dow `1/3` = 1,4,7 -> 0), `a-b/n`, empty items, `+1`, `1.5`, `-1`, `*/0`, `FRI-SUN` SyntaxError, names only in month/dow, and 7 -> 0 for day-of-week.
- Day rule: OR only when both fields are not exactly `*`, and the month always required.
- Non-existent days (a loop up to the real days in the month, Gregorian leap rule).
- Strictness: start = floor(after to the minute) + 1 minute handles `12:00:00.000`, `11:59:59.999` and `12:00:30` correctly.
- The examples: `*/15` -> 10:15, `0 0 29 2 *` -> 2024-02-29 and 2104-02-29 (2100 skipped), and `0 0 31 4 *` -> null.
- It does not mutate `after`, and the search is fast (day by day within at most 11 years).

MINOR
- The 10-year limit is built with `setUTCFullYear(y+10, m, d)`. For an `after` of Feb 29, this rolls to Mar 1. The exact limit is arguably ambiguous.
- `expr.trim()` strips all Unicode whitespace at the ends, not just spaces and tabs. Harmless.
- If `after` is invalid and `expr` is not a string, both throw `TypeError` (either order is fine).
