# Static review (C-all)

## (1) drafts\claude-d3-T1.js vs T1.md

Real bugs: none found. Traced version regex and leading-zero rules, compare precedence, partial parsing (wildcard ordering, prerelease/build on partials, operator followed by space, `==`, `~>`), every operator expansion, hyphen ranges (including `1.0.0-2.0.0` as a single version), the empty alternative, and the prerelease rule against the spec examples. All match.

- MINOR: `satisfies` returns `false` for an invalid version before parsing the range. `satisfies('bad', '>=')` returns false rather than throwing SyntaxError. The spec ordering is ambiguous, so a test that expects the range to be validated first would fail.
- MINOR: whitespace other than space/tab (for example `\n` inside a range) ends up inside a token and gives SyntaxError. This is consistent with the spec ("spaces and tabs" only).
- MINOR: `void gt; void le;` and the unused `gt`/`le` helpers in `expand` are dead code.

## (2) drafts\claude-d1-T4.js vs T4.md

Real bugs: none found. Traced line splitting and the terminated/unterminated keys, the LCS walk tie-break (deletions before insertions), hunk grouping (`gap <= 2*context`), header start/count rules (0-count start, omitted `,1`), and the marker output. Both spec examples reproduce. Round trips also work for `'a'` -> `'a\n'`, `'' <-> 'x\n'` and `context: 0` insertions. applyPatch checks (body count, extra lines, `\` placement, oldStart 0 with count > 0, overlap/out-of-order, run-past-end, unterminated line not last) all follow the spec.

- MINOR: `opts` is only checked for null/undefined. A non-object such as a string is silently treated as having no options, because its properties read as undefined. The spec does not define this case.
- MINOR: `Number(mm[1])` loses precision for header numbers above 2^53. The result is still a PatchError through the bounds check, so there is no behavioural difference.

## (3) drafts\claude-d2-T3.js vs T3.md

Real bugs: none found. Checked strictly-after semantics (floor to the minute, then +1 minute), the 10-year limit, day-by-day search with month skipping (so `0 0 29 2 *` is fast and gives 2024 and 2104 correctly), the OR/AND day rule keyed on the text being exactly `*`, dow 7 -> 0 after expansion, `*` dow = 0-6, `a/n` = `a-max/n`, names, empty list items, steps, wrong field count, and no mutation of `after`.

- MINOR: Dates with years 0-99 AD break. `Date.UTC(year, ...)` maps those years to 1900-1999, so the search start is wrong. Practically irrelevant.
- MINOR: The 10-year limit is computed with `setUTCFullYear(+10)`. If `after` is Feb 29, the limit lands on Mar 1 of the target year. This is defensible, but a match exactly at the boundary is accepted (`res > limitMs` returns null only when strictly past).
- MINOR: The day-of-week step `*/n` uses 0-6, but `a/n` uses a-7. This matches the spec; noted only for awareness.
