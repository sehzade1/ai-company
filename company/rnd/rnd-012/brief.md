# rnd-012 brief: single model vs cross-model review (and: should Gemini write code?)

You are the General Manager (Claude Sonnet) running this experiment headless. Work only inside
`{{HOME}}\.claude\company\rnd\rnd-012\`. Do NOT push to GitHub, do NOT draft LinkedIn posts, do NOT touch
any game project. Every wait on a background job has a timeout.

## Question
A developer friend claims different AI models cannot work together well because they were trained differently,
so cross-model work costs more than one model alone. Measure it: does a review by ANOTHER model catch more real
bugs per token than no review or a review by the SAME model? And is code written by Gemini, reviewed by Claude,
a cheaper path than Claude writing it?

## Setup (do these in order)
1. Write 3 small but non-trivial JavaScript tasks as specs in `tasks/T1.md`, `tasks/T2.md`, `tasks/T3.md`
   (each 40-120 lines of solution, with tricky edge cases), for example:
   T1 merge overlapping date ranges with inclusive/exclusive ends and invalid input;
   T2 parse CSV lines with quotes, escaped quotes, empty fields, CRLF;
   T3 an inventory with stacking limits, partial moves and rollback on failure.
2. BEFORE any model writes code, write hidden tests in `hidden/T1.test.js` etc. (plain Node, no packages, print
   `PASS x/y` and list failing case names; 15-25 cases each, include edge cases). Write a reference solution
   `hidden/ref-T1.js` etc. and confirm it passes 100%, and that a trivial stub fails most cases.
   Writers and reviewers must never see `hidden/`.
3. Drafts:
   - Claude draft: ONE Claude Sonnet subagent (general-purpose, model sonnet) writes `drafts/claude-T1.js` ..T3
     from the specs only.
   - Gemini draft: `company.ps1 delegate -Agent antigravity -Role researcher` is not a coder; instead use a plain
     prompt (`-Agent antigravity -Model gemini-4-hydrogen-high`) asking for the full code of each task in one
     ```js block; save it as `drafts/gemini-T1.js` ..T3 yourself (Gemini cannot write files headless).
4. Arms (each arm starts from a COPY of the draft; never edit drafts in place):
   - A  Claude draft, no review.
   - B  Claude draft + Codex review (`company.ps1 delegate -Agent codex -Role code-reviewer`, effort high) ->
        one Claude Sonnet fixer subagent applies only the findings it agrees with.
   - C  Claude draft + Claude review (a separate Claude Sonnet subagent reviews) -> same fixer procedure.
   - D  Claude draft + Gemini review (`-Agent antigravity -Role director-engineering`) -> same fixer procedure.
   - E  Gemini draft + Claude review -> Claude fixer.
   - F  Gemini draft, no review.
   If Codex exits 75 (limit), record arm B as "not run" and continue.
5. Score every final file with the hidden tests. For every review finding, classify it: real bug (fixing it
   raised the pass count or it matches a failing hidden case), harmless/style, or false alarm.

## Cost accounting
- Codex: real tokens from `company.ps1` output / ledger.
- Claude subagents: the usage the Agent tool reports per call (log each in `costs.csv`).
- Gemini: the ledger estimate AND the real day delta from `company.ps1 usage` before/after (note both).
- Also note wall time per arm.

## Output
`results.md` with: a table per arm (hidden tests passed per task and total, real bugs found by the review,
false alarms, tokens by provider, time), a cost-per-extra-passed-test line, and a plain conclusion that answers
the friend's claim with these numbers (say clearly if the sample is too small). Append one line to
`{{HOME}}\.claude\company\rnd\experiments.md`. Log Claude subagent tokens with
`company.ps1 log -Agent claude-sonnet -Department rnd -Task "rnd-012 ..." -Tokens N`.
End your final message with `RND012_DONE` or `RND012_BLOCKED <reason>`.
