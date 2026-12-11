# rnd-012b: cross-model review, round 2 (harder tasks, 3 drafts per writer) - 2026-12-04

## Setup
- Sanity check (Gemini, prompt with `"`, `\`, `ş`): came back unchanged. `-PromptFile` used for every spec/code prompt.
- 4 tasks with hidden tests: T1 semver ranges (32 cases), T2 expression evaluator (32), T3 cron next-run (29), T4 line diff+patch (35) = 128 cases. Reference solutions 128/128; stub scores 0/32, 0/32, 0/29, 2/35 (2/128).
- Writers: 3 Sonnet subagents (all 4 tasks each) and Gemini `gemini-4-hydrogen-high` (12 calls). Reviews were static. Codex `gpt-6-luna` high, 3 calls (cap was 6; no exit 75). Claude subagents used: 3 drafts + 2 reviews + 5 fixers = 10 (cap 14, arm C kept).
- Reviewed: every failing draft (3) plus 2 passing per writer, so Claude: 3 drafts (d3-T1 failing; d1-T4, d2-T3 passing); Gemini: 4 drafts (d1-T1, d2-T1 failing; d1-T4, d3-T3 passing).

## Result 1: the tasks were still not hard enough (ceiling again)
Arms A / F (no review), hidden-test pass counts:

| Writer | draft | T1/32 | T2/32 | T3/29 | T4/35 | total/128 |
|---|---|---|---|---|---|---|
| Claude (A) | d1 | 32 | 32 | 29 | 35 | 128 |
| | d2 | 32 | 32 | 29 | 35 | 128 |
| | d3 | 31 | 32 | 29 | 35 | 127 |
| | mean / spread | 31.67 | 32 | 29 | 35 | **127.67** (99.7%), range 127-128 |
| Gemini (F) | d1 | 31 | 32 | 29 | 35 | 127 |
| | d2 | 31 | 32 | 29 | 35 | 127 |
| | d3 | 32 | 32 | 29 | 35 | 128 |
| | mean / spread | 31.33 | 32 | 29 | 35 | **127.33** (99.5%), range 127-128 |

All three failing drafts (Claude d3, Gemini d1, d2) failed the SAME single case: T1 "invalid range anywhere throws, even with invalid version" (they return `false` for an invalid version before parsing the range; the other 3 drafts that passed parse the range first). **Caveat: that case tests an ordering the T1 spec does not state** ("invalid version -> false", "invalid range -> SyntaxError"). It is an ambiguity in my spec/test, not a clear coding mistake. T2, T3, T4 were 100% for all 6 writers x 3 drafts. So the "first drafts should fail some hidden cases" goal was missed; this round again cannot show a pass-count gain from review.

## Result 2: arms B-G, re-scored after fixers
No arm raised any pass count (every re-score identical to the draft score).

| Arm | Pipeline | Drafts reviewed | Pass before -> after (on reviewed set) | Extra tests | Real bugs found (strict: fixed a hidden fail) | Real defects outside the hidden tests | False alarms | Wall (review+fix) |
|---|---|---|---|---|---|---|---|---|
| A | Claude, no review | - | 127.67 mean /128 | - | - | - | - | drafts ~165 s |
| F | Gemini, no review | - | 127.33 mean /128 | - | - | - | - | drafts ~7.5 min for 12 calls (6 parallel; ~100-160 s each) |
| B | Claude + Codex + fixer | 3 | 95 -> 95 (of 96) | 0 | 0 | 1 (T3 `Date.UTC` maps years 0-99 to 1900s; fixer applied) | 0 | 39-59 s + 13 s |
| C | Claude + Claude + fixer | 3 | 95 -> 95 | 0 | 0 | 0 (the same year bug was mentioned only as MINOR and the fixer rejected it) | 0 | 92 s (one batch) + 23 s |
| D | Claude + Gemini + fixer | 3 | 95 -> 95 | 0 | 0 | 2 (same year bug; plus premature `null` when after+10y overflows max Date; fixer applied both) | 0 | 97-113 s + 20 s |
| E | Gemini + Claude + fixer | 4 | 127+127+128+128 -> unchanged (of 4 T-sets) | 0 | 0 | 1 (gemini-d1-T1: `<*` encoded as `<0.0.0`, so `satisfies('0.0.0-alpha','>=0.0.0-alpha <*')` is true instead of false; fixer applied) | 0 | 177 s (batch) + 19 s |
| G | Gemini + Gemini + fixer | 4 | unchanged | 0 | 0 | 0 | 0 | 103-118 s + 15 s |

"Real defects outside the hidden tests" were verified only by the fixer's quick check and my reading of the reviewer's concrete input; no hidden test covers them, so they do not move any pass count. They are exotic (year < 100, max Date, `<*` with a 0.0.0 prerelease).

The one hidden failure (invalid version + invalid range ordering) was flagged as a MINOR note by 6 reviews (C and D on claude-d3-T1, E and G on gemini-d1-T1 and gemini-d2-T1); the Codex review of claude-d3-T1 did not mention it; the fixers (all Claude Sonnet) rejected it every time as "spec does not say which check first". Codex did not mention it. So no reviewer, of any model, called it a real bug.

False alarms: 0 (no review reported a bug that was not a genuine deviation or exotic-but-true defect). Style notes (dead code, memory, caching) were all labelled MINOR and rejected.

## Tokens by provider
Claude = Agent tool usage (includes ~55k overhead per call). Codex = ledger (equals real non-cache in+out: 43,247 + 5,970). Gemini = ledger estimate vs real `company.ps1 usage` delta (non-cache input+output; the cache reads add ~1.6M more in total).

| Item | Claude | Codex | Gemini ledger | Gemini real (non-cache in+out) |
|---|---|---|---|---|
| Drafts Claude (3 calls, 12 files) | 239,790 | | | |
| Drafts Gemini (12 calls) | | | 41,305 | 779,636 (2.35M incl. cache) |
| Review B + fixer B | 58,350 | 49,217 (3 calls; 176k incl. cache) | | |
| Review C + fixer C | 75,089 + 66,699 = 141,788 | | | |
| Review D + fixer D | 61,175 | | 11,851 | ~83k (D+G 7 calls: 194,941 / 342,771 incl. cache) |
| Review E + fixer E | 95,614 + 59,930 = 155,544 | | | |
| Review G + fixer G | 62,222 | | 18,114 | ~111k |
| **Total experiment** | **718,869 (10 calls)** | **49,217** | **71,270** | **~974k non-cache, 2.69M with cache** |

The Gemini ledger underestimates by ~19x for drafts (779,636 vs 41,305) and ~6.5x for reviews (194,941 vs 29,965). Better than the ~25x of rnd-012, still unreliable.

## Cost per extra passed test
Undefined (infinite) for every arm: 0 extra tests. Adding review cost 60k-155k Claude tokens (B-G arms incl. fixer) or 50k Codex plus 58k fixer; the baseline draft is 80k Claude tokens per 4-task draft (60k for 3 arms' fixer alone). Compared with Gemini drafting cost 41k on the ledger but ~780k real non-cache tokens for 12 calls (~65k per task call). Claude: ~80k per 4-task draft = ~20k per task. On real tokens Gemini is NOT cheaper than Claude here. Gemini tokens are not billed on this plan, Claude's are, so the cost is about subscription load, not equal tokens.

## Comparison with rnd-012
Same picture: ceiling effect (Claude and Gemini drafts ~99.5% first time), reviews found no pass-count gains, review arms cost 2-3x the draft. New: with `-PromptFile` the quote corruption is gone (Gemini drafts all 100% on T2 including no quoting damage), so rnd-012's only "review win" (Claude review fixing a quote-broken Gemini draft) did not recur. Reviews now surfaced exotic real defects (3 across B, D, E) that tests did not cover, i.e. some value beyond the test suite, cheap with Gemini or Codex as reviewer.

## Conclusions
- **Friend's claim (models trained differently cannot work together well): not supported.** Gemini reviewed Claude code, Codex reviewed Claude code, Claude reviewed Gemini code; reviews were precise, with concrete inputs; fixers (Claude) applied Gemini/Codex/Claude findings without regressions (all re-scores unchanged, none lower). Cross-model reviewers found as many or more extra defects (B 1, D 2, E 1) as the same-model reviewers (C 0, G 0). Sample: 7 real-ish findings in total, so treat as an indication.
- **Does a review by another model catch more real bugs per token than none or same-model?** On hidden-test bugs: no (nothing to catch; the only failing case is a spec ambiguity none called a bug). On exotic defects: cross-model 4 findings across 3 arms (B 1, D 2, E 1) vs same-model 0 (C 0, G 0), small numbers, and Claude reviewers (C) saw the same year bug but rated it MINOR, so there is a hint that a different model's tendencies help, nothing more.
- **Should Gemini write code?** On these tasks yes in quality terms: 99.5% vs 99.7%, spread identical, so no measurable difference in correctness. Wall time is much slower (100-160 s per call vs ~45 s per task for Claude agents) and its real tokens are larger than the ledger says. If Gemini quota is free capacity it is a fine writer for well-specified modules; do not expect it to save tokens overall.
- **Same-model review (C, G): not worth it** here (0 findings, 90k-155k tokens). **Cheap cross-model review (Codex ~16k tokens/call or Gemini ~50k) as insurance** surfaced something in 3 of 4 arms-with-different-reviewer; only worthwhile if exotic edge cases matter.
- **Where the sample is small:** 4 tasks, 3 drafts per writer, every task except T1 at 100%, one ambiguous hidden case, reviews only on 3-4 drafts per arm, 3 Codex calls. Tasks are still too easy to separate arms; the next round should use tasks where first drafts score 70-90%, or hidden tests written to catch the exotic classes (year < 100, overflow) the reviewers found.
- **Process notes:** a bad kill command took down my shell once and a PowerShell `Start-Job` param clash (`$D`/`$d`) delayed the Gemini drafts by two minutes (restarted cleanly, no cost beyond ~3 aborted calls whose output was deleted; they may still appear in the Gemini usage delta). `rm reviews/*` was blocked by the safety check and not needed.
