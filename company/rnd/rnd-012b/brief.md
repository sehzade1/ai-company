# rnd-012b brief: cross-model review, second round (harder tasks, 3 drafts per writer)

You are the General Manager (Claude Sonnet) running this experiment headless. Work only inside
`{{HOME}}\.claude\company\rnd\rnd-012b\`. Do NOT push, do NOT draft LinkedIn posts, do NOT touch any project.
Every wait on a background job has a timeout. Read `..\rnd-012\results.md` first: this round fixes its limits
(tasks too easy, 1 draft per arm, quote-mangled prompts).

## Question (same as rnd-012)
Does a review by ANOTHER model catch more real bugs per token than no review or a same-model review? Is
"Gemini writes, Claude reviews" cheaper than Claude writing? Answer the developer friend's claim that models
trained differently cannot work together well.

## Prompt transport (fixed 2026-12-04)
`company.ps1` now keeps double quotes. For every Gemini/Codex call that contains a spec or code, write the prompt
to a UTF-8 file and use `-PromptFile <path>`. Before the experiment, run one sanity check: send a short prompt
with `"`, `\` and `ş` to Gemini and confirm it comes back unchanged; if not, stop with RND012B_BLOCKED.

## Tasks (harder: first drafts should fail some hidden cases)
Write 4 JavaScript specs in `tasks/` (each 80-200 lines of solution, precise rules, many edge cases):
- T1 semver range matching: `^ ~ >= < ||`, hyphen ranges, x-ranges, prerelease rules (a prerelease matches only
  if the comparator has the same major.minor.patch with a prerelease), invalid input.
- T2 arithmetic expression parser/evaluator: precedence, right-assoc `^`, unary minus (`-2^2 = -4`), implicit
  errors (empty parens, trailing operator, unknown identifiers), variables, integer division by zero error.
- T3 cron expression next-run calculator (5 fields, ranges, steps, lists, names like MON/JAN, day-of-month OR
  day-of-week rule when both are restricted, Feb 29, no time zones: UTC only).
- T4 line diff + patch: LCS-based unified diff of two texts and applying a patch with context check; reject
  a patch that does not apply; handle trailing newline / no trailing newline.
Hidden tests first (`hidden/T*.test.js`, plain Node, 25-35 cases each, print `PASS x/y` + failing names) and
reference solutions passing 100%; a trivial stub must fail most cases. Writers and reviewers never see `hidden/`.

## Drafts
- Claude: 3 independent Sonnet subagents (general-purpose, model sonnet); each writes all 4 tasks from the specs
  only -> `drafts/claude-d{1,2,3}-T{1..4}.js` (12 files).
- Gemini: 3 independent drafts per task with `-Agent antigravity -Model gemini-4-hydrogen-high` (one call per task
  per draft, prompt via `-PromptFile`) -> `drafts/gemini-d{1,2,3}-T{1..4}.js` (12 files).
- Score every draft with the hidden tests (= arms A and F, no review).

## Reviews (static, reviewers do not run code; each arm starts from COPIES)
Review every draft that failed at least one hidden case, plus 2 passing drafts per writer (to count false alarms).
- B Claude draft + Codex review (`-Agent codex -Role code-reviewer -Effort high`). Codex is on a limited plan:
  at most 6 Codex calls in total; if it exits 75, record B as partial and continue.
- C Claude draft + Claude review (one Sonnet subagent may review a batch of drafts in one call).
- D Claude draft + Gemini review (`-Agent antigravity -Role director-engineering`).
- E Gemini draft + Claude review (batch allowed).
- G Gemini draft + Gemini review (same-model, cheap; new arm).
After each review, a Claude Sonnet fixer subagent applies only the findings it agrees with (batch per arm is
fine). Re-score. Classify every finding: real bug (fixing it raised the pass count or it matches a failing hidden
case), harmless/style, false alarm.
Hard cap: at most 14 Claude subagent calls in the whole experiment (each costs ~55k tokens of overhead). Plan
batching so the cap holds; if you cannot, drop arm C first and say so.

## Cost accounting
Claude subagent usage per call in `costs.csv`; Codex from the ledger; Gemini both the ledger estimate and the
real `company.ps1 usage` delta (before/after). Wall time per arm.

## Output
`results.md`: per-arm table (pass rate per task and total, mean and spread over the 3 drafts, real bugs found,
false alarms, tokens by provider, time), cost per extra passed test per arm, comparison with rnd-012, and a plain
conclusion on the friend's claim and on "should Gemini write code" (say clearly where the sample is still small).
Append one line to `..\experiments.md`. Log Claude subagent tokens with
`company.ps1 log -Agent claude-sonnet -Department rnd -Task "rnd-012b ..." -Tokens N`.
End your final message with `RND012B_DONE` or `RND012B_BLOCKED <reason>`.
