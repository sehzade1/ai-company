# rnd-014: local worker A/B — Gemma 3 12B (Ollama) vs Qwen4-35B-A3B (colibri v2.4.0)

Date: 2026-12-12. Machine: Ryzen 9 9950X, 31 GB RAM, RTX 3060 12 GB. Script: `bench.py` (same 4 prompts, temperature 0.2, OpenAI-compatible API, Qwen with reasoning_effort=off). Arms run one at a time (shared VRAM).

## Speed (warm run, wall time incl. prompt)
| Task | Gemma 3 12B | Qwen4-35B |
|---|---|---|
| tr2en (50 tok) | 1.5 s | 9.7 s |
| en2tr (~52 tok) | 1.6 s | 6.9 s |
| summary_tr (70-92 tok) | 2.1 s | 12.9 s |
| code (103-277 tok) | 8.7 s (~32 tok/s) | 16.6 s (~6 tok/s) |
Cold first call: Gemma 56.8 s (model load), Qwen 33.4 s. Qwen expert-cache hit rate planned 72%; misses go to disk.

## Resources
Qwen4 via colibri: ~10.5 GB VRAM + RAM down to 6.4 GB free while serving, 37 GB on disk. Gemma: ~8 GB VRAM, 8.2 GB on disk.

## Quality (CEO read, 4 prompts, small sample)
- tr2en: both correct and natural; tie.
- en2tr: both good; Gemma's "tavsiye niteliğinde bir temizleyici" renders "advisory" better than Qwen's "uyarı temizleyicisi".
- summary_tr: Qwen more complete (keeps the ~317 USD, Gemini directors and fresh sessions); Gemma drops the Gemini detail. Qwen better.
- code: both correct; Qwen concise, Gemma verbose with docstring. Tie.
Overall: roughly equal quality, Qwen slightly better at faithful summarising.

## Verdict
KEEP Gemma 3 12B as the local worker. Qwen4-35B is 4-6x slower on this card and takes most of the free RAM, for a small quality gain. Revisit only with more VRAM (24 GB+), where colibri measures 78-106 tok/s, or if a private task needs better summarising and speed does not matter.
