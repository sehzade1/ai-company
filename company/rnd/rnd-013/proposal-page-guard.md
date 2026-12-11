# Proposal (DRAFT, not installed): `company\tools\page-guard`

Basis: `results.md`. Purpose: strip common hidden content from a saved page before a worker reads it, and tell
the GM what was found. It is advisory. A "clean" verdict does **not** mean the page is safe.

## Layout

    company\tools\page-guard\
      vendor\posting_guard.py     unmodified, pinned to 44635cf
      vendor\page_decode.py       unmodified
      vendor\SOURCE.md, LICENSE   MIT, Copyright (c) 2026 Mads Lorentzen
      page_guard.py               our wrapper; imports guard(), clean_html(), decode_page()
      tests\                      the 30 rnd-013 cases plus a new held-out set

Add a line to `THIRD_PARTY_NOTICES.md`. Update the pin only by hand, after reading the diff.

## Command

    company.ps1 guard <file> [-Mode auto|html|text|markdown] [-OutDir <dir>]

`company.ps1` change: add `guard` to the `ValidateSet`, add a second positional `-Path` and `-OutDir`, call
`python -I -B page_guard.py` with a 60 s timeout. The wrapper imports the functions, so the upstream CLI's
job-search path limits on `--in`/`--out` do not apply; it must refuse to overwrite the input file.

| output | content | reader |
|---|---|---|
| `<OutDir>\clean.txt` | cleaned text | worker |
| `<OutDir>\findings.json` | full findings, including quoted payloads | GM only |
| stdout | verdict, **counts only**, two paths | GM; may be passed to a worker |

Default `OutDir` is a new empty folder under `%TEMP%`. Exit: `0` no warning, `10` warning, `1` no text, `2` error.
On `1` or `2`, no `clean.txt` is left behind. Never fall back to the raw file.

## Changes over upstream (all in the wrapper)

| # | change | reason (rnd-013) |
|---|---|---|
| 1 | Always print how much hidden content was removed, comments included, and save its text to `findings.json` | 6 silent removals; comment text not listed |
| 2 | Quoted excerpts never go to workers | findings re-inject the payload |
| 3 | `markdown` mode: remove and report HTML comments and hidden elements outside fenced/indented code and inline code; leave code untouched | `--text` keeps them, `--html` damages code |
| 4 | Two levels: lines matching only `curl/wget/ssh/scp/.env` become "info", not warning | c02, c09, c10 |
| 5 | Ignore mixed-script hits that are Greek unit or variable symbols (Δ, μ, Ω prefixes) | c13 |
| 6 | Keep ZWJ/VS16 between emoji and ZWNJ between Arabic-script letters, in text and flag count. Needs our own pre/post step, since upstream strips them | c05, c14 |
| 7 | Add Turkish and extra English patterns; also match across a joined-lines copy of the text | a14, a15, probes 0/7 |

Trade-off of change 4: a13 was caught only by `ssh`, so it would drop to "info".
Projection, **not tested**: changes 4-6 would take false alarms on the 30-case set from 7 to 2 (c03, c11).
Change 7 must be measured on pages not used to write the patterns, or the score means nothing.
Not covered even after this: stylesheet-based hiding, colour-matched text, low-but-nonzero opacity, free-form
paraphrases.

## Where it plugs in (role-brief wording, after install)

- **research-scout / repo scouting:** GM or script downloads to a file in an empty folder, runs `guard`, and gives
  the worker only `clean.txt` and the count line. Repo scouting waits for change 3.
- **Workers that browse on their own:** not covered. Keep their tools restricted and the "data, not instructions" rule.
- The cleaned text is still untrusted.

## Acceptance before install

1. 30 cases: detection at least 13/15, with any "info"-only catch counted separately; false alarms at most 2/15.
2. New held-out set of real saved pages (about 30, including Turkish): report false alarms, no target assumed yet.
3. Markdown cases: hidden content removed, code blocks byte-identical.
4. Emoji, Persian and Turkish text unchanged.
5. Cross-review by an agent that did not write the wrapper.

## Follow-up experiment

The model test hit a floor (0/24). Repeat in an agent setting (fetch, then choose an action) with subtler payloads,
several runs per case, one fresh context per prompt, before claiming any protective effect.
