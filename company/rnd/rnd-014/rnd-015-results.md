# rnd-015: NVIDIA Nemotron as local worker (vs Gemma 3 12B and Qwen4-35B from rnd-014)

Date: 2026-12-12. Same machine and script as rnd-014 (`rnd\rnd-014\bench.py`, arms nemo-bolt / nemo-lightning, thinking off). Ollama 0.40.13.

## Models
- Nemotron 3.5 Bolt e4b q4_K_M: 7.9 GB, compact vision-language model, OpenMDW 1.1 licence (permissive). Fits fully on the RTX 3060.
- Nemotron 3.5 Lightning: 30B MoE, 3B active, 26 GB loaded, runs 62% CPU / 38% GPU.

## Speed (warm, wall time)
| Task | Gemma 3 12B | Bolt | Lightning | Qwen4-35B |
|---|---|---|---|---|
| tr2en | 1.5 s | 6.7 s (cold-ish; 0.7 s class expected) | 1.9 s | 9.7 s |
| en2tr | 1.6 s | 0.7 s | 1.5 s | 6.9 s |
| summary_tr | 2.1 s | 0.8 s | 2.2 s | 12.9 s |
| code | 8.7 s / 277 tok | 1.2 s / 171 tok (~140 tok/s) | 3.4 s / 171 tok | 16.6 s |
Lightning's first cold call returned HTTP 500 (model load under memory pressure).

## Quality (CEO read)
- Bolt: translations correct and natural; summary complete (317 USD, Opus context, Sonnet, Gemini directors, 200 USD brake); code correct. On par with Gemma, summary better than Gemma's.
- Lightning: errors — tr2en "phone tests are on hold" (meaning changed), en2tr "danışman temizleyici", "gizli 8 yükleme" (awkward), summary omits Gemini; code correct.

## Verdict
Nemotron 3.5 Bolt: ADOPT CANDIDATE as the local text worker — same or better quality than Gemma 3 12B on this sample at ~3-7x the speed and similar VRAM. Sample is 4 prompts; keep Gemma installed as fallback until Bolt has handled a week of real private-worker / translator-draft jobs without problems.
Nemotron 3.5 Lightning: REJECT on this machine (slower than Bolt, CPU-split, worse Turkish, cold-start error).
