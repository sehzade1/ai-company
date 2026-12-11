# rnd-012: single model vs cross-model review (2026-12-02)

Question: does a review by ANOTHER model catch more real bugs per token than no review or a same-model review? Is Gemini-writes / Claude-reviews cheaper than Claude writing?

Setup: 3 tasks (T1 merge ranges, 26 hidden cases; T2 CSV parser, 26; T3 inventory with rollback, 27 = 79 cases). Reference solutions pass 79/79; a trivial stub passes 6/26, 7/26 and 1/27. Writers and reviewers never saw `hidden/`. The Claude agents were Sonnet subagents, Codex was gpt-6-luna at high effort, Gemini was gemini-4-hydrogen-high.

## Important confound found: the prompt transport corrupts quotes
`company.ps1 delegate` replaces every `"` with `'` in prompts (line 170). The T2 spec is full of double quotes, so Gemini and Codex saw a corrupted spec/code:
- Gemini's first T2 draft (F1/E) used `'` as the CSV quote and scored 15/26.
- Codex and Gemini reviews of the (correct) Claude T2 draft reported a "`'''` syntax error". That is a false alarm caused by the transport.
- I re-ran those three calls with quotes encoded as `<DQ>` (v2). Gemini's draft then passed 26/26, and both reviews found no bugs.

The tables below show both variants. v2 is the fair one. v1 is what a naive use of the company tooling gives.

## Per-arm results (hidden tests passed)
| Arm | Pipeline | T1 | T2 | T3 | Total /79 | Real bugs found by review | False alarms | Notes |
|---|---|---|---|---|---|---|---|---|
| A | Claude draft, no review | 26 | 26 | 27 | **79** | - | - | |
| B | Claude + Codex review + fixer | 26 | 26 | 27 | **79** | 0 (T1 precision above 2^53: real but outside spec and tests, fixer applied it, still 26/26) | v1: 1 (the `'''` claim); v2: 0 | |
| C | Claude + Claude review + fixer | 26 | 26 | 27 | **79** | 0 | 0 | only MINOR notes, all rejected |
| D | Claude + Gemini review + fixer | 26 | 26 | 27 | **79** | 0 | v1: 1 (the `'''` claim); v2: 0 | Gemini's style-only notes, all rejected |
| E | Gemini draft (v1) + Claude review + fixer | 26 | 26 | 27 | **79** | **1 class, 2 bugs** (T2 quote char and delimiter check, both real: fixing them took T2 from 15 to 26) | 0 | the draft was damaged by the transport, see above |
| F1 | Gemini draft v1, no review | 26 | 15 | 27 | **68** | - | - | quote-stripped prompt |
| F2 | Gemini draft v2 (quote-safe), no review | 26 | 26 | 27 | **79** | - | - | no review run on v2 (E on v2 not run) |

Arm B ran (Codex did not exit 75). Wall time per arm (calls were mostly parallel): A about 30 s; B about 30 s draft + 33 s Codex + 10 s fixer; C about 30 + 31 + 11 s; D about 30 + 70 + 7 s; E/F about 74 s draft (+ 29 s review + 10 s fixer for E).

## Tokens by provider (per arm, incl. its own draft)
Claude counts are the usage the Agent tool reported. Codex counts are the `company.ps1` ledger figures (these are close to real; see below). Gemini counts are ledger estimates only.

| Arm | Claude | Codex | Gemini (ledger est.) | Total |
|---|---|---|---|---|
| A | 54,768 | 0 | 0 | 54,768 |
| B | 110,777 | 28,700 (v1 T1/T3 11,283 + v2 T2 17,392; the v1 T2 call 6,479 is wasted) | 0 | 139,477 (+6,479 wasted) |
| C | 169,188 | 0 | 0 | 169,188 |
| D | 112,850 | 0 | 7,200 (v1 T2 call 2,027 wasted) | 120,050 |
| E | 114,219 | 0 | 4,595 | 118,814 |
| F1 | 0 | 0 | 4,595 | 4,595 |
| F2 | 0 | 0 | 4,595 incl. 1,251 re-run T2 | about 5,846 |

Real day deltas from `company.ps1 usage` (whole experiment, before 0 -> after):
- Gemini: 409,129 total tokens (input 237k, output 10k, rest cache reads). The ledger estimates sum to about 16k, so **the ledger underestimates Gemini by roughly 25x**.
- Codex: 71,378 real tokens against about 35k in the ledger, about 2x.
- Claude (all my own session plus subagents): 14.3M total including cache reads, so it is not comparable.

Each Claude subagent costs about 55-59k tokens even for trivial work, mostly fixed overhead. The fixer step always cost about 56k, even when nothing needed fixing.

## Cost per extra passed test
- Review by another model on a Claude draft (B, D): 0 extra tests, so cost per extra test is undefined (infinite). They added 85k to 115k tokens for no gain.
- Same-model review on a Claude draft (C): 0 extra tests for 114k tokens.
- E vs F1: +11 tests (68 -> 79) for 114,219 Claude tokens, **about 10.4k Claude tokens per extra passed test**. But the 11 tests were lost to the transport bug. With quote-safe prompting (F2), Gemini alone already scores 79/79 for about 5.8k ledger tokens, and review would add 0.
- Writer cost: Claude draft 54,768 tokens, Gemini draft 4.6k (ledger) or well under the roughly 100k real tokens its parallel calls used. Gemini is clearly cheaper on the ledger, and on real tokens it is probably cheaper or comparable. Real per-call Gemini numbers were not isolated.

## Conclusion
- **The friend's claim is not supported, but not refuted either.** The only review that caught real bugs was a Claude reviewer on a Gemini draft (the other-model review that mattered), and it caught them cleanly: precise failing inputs, and the Claude fixer fixed both with no regression. Cross-model cooperation worked. Gemini's draft and Codex/Gemini reviews of Claude code were also fine apart from the quote corruption.
- **Where it cost more:** the extra cost came from tooling, not model differences. The `"` -> `'` replacement in `company.ps1` corrupted the one task with quotes and produced a false alarm in two reviews. Cross-model work needs a quote-safe prompt path (`<DQ>` workaround worked).
- **No review on a Claude draft is the cheapest path here:** all three review arms (B, C, D) found 0 real bugs and cost 2-3x more (120k-169k vs 55k tokens). The sample is ceiling-bound: Claude's first drafts passed 79/79, so no review could show a gain.
- **Should Gemini write code?** Quote-safe, Gemini's draft passed 79/79 for about 5.8k ledger tokens versus 54.8k for Claude. On this sample, yes for simple, well-specified modules, as long as the spec has no characters the transport mangles. Claude review is then optional insurance, not a requirement.
- **Sample too small:** 3 tasks, 1 draft each, 1 reviewer per arm, no repeats, and the tasks were too easy to separate arms. Treat these as indications only. Reviews were static (nobody ran the code), which matches how the company tools work.

## Recommendations
1. Fix `company.ps1` line 170 or pass prompts through a file/`<DQ>` escaping so code and specs keep their double quotes.
2. Fix the Gemini ledger estimate (it is about 25x low versus real usage).
3. Skip the same-model review step when the draft passes tests; use a cross-model review only when tests are missing.
4. Repeat with harder tasks and at least 3 drafts per arm.
