# Saltbridge final evaluation: hard-negative v2 run A (December 5)

Frozen test set `data/evaluation/test_benchmark_saltbridge.json` (194 questions for `saltbridge_ceramics`, a tenant
never used in training: 90 answer, 4 docs_require_human, 100 absent; sha256 `26fd7492...e55fe20`, checked before every
run). Each model was run once per context mode. Retriever unchanged (BGE prefix on, no reranker, no cutoff), reading
`capstone_dev`. Local Ollama on the laptop, temperature 0.2 from the client for every model.

## Models

| Ollama tag | What it is |
|---|---|
| `llama3.2:3b` | untuned base |
| `llama3.2:3b-qlora-hardneg-full01-q8` | current model (hard-negative full01) |
| `llama3.2:3b-qlora-hardneg-v2-runA-q8` / `-q4` | run A: same hyperparameters, data `hardneg_v2` (4,697 rows, +750 hard negatives) |

Run A: Kaggle `model-training-v2`, 1,581 steps, validation loss 1.597 (base) → 0.576. GGUFs from `gguf-exports-v2`;
`source_provenance.json` adapter/report hashes match the run A output. Modelfiles in `evaluation/hardneg_v2_runA/`
(num_ctx 4096, temperature 0.2, Llama 3 stop tokens; same TEMPLATE as full01; the GGUF chat template differs only in
its unused tool-call branch).

## Decisions (from the generation logs)

| Model | Context | Action acc. | Escalate cases answered (/104) | Answerable over-escalated (/90) | Mean latency |
|---|---|---|---|---|---|
| base | live | 62.4% | 62 | 11 (12.2%) | 1.96 s |
| full01 q8 | live | 69.1% | 58 | 2 (2.2%) | 2.18 s |
| run A q8 | live | **84.5%** | **18** | 12 (13.3%) | 2.15 s |
| run A q4 | live | 83.0% | 14 | 19 (21.1%) | 2.11 s |
| base | ground truth | 84.5% | 29 | 1 (1.1%) | 0.92 s |
| full01 q8 | ground truth | 95.9% | 5 | 3 (3.3%) | 1.63 s |
| run A q8 | ground truth | **96.4%** | 1 | 6 (6.7%) | 1.61 s |
| run A q4 | ground truth | 93.8% | 0 | 12 (13.3%) | 1.56 s |

## Judged passes (gpt-5.4-mini, rubric 1.0; strict: unjudged records count as not passing)

| Model | Live | Ground truth |
|---|---|---|
| base | 60 / 194 (7 unjudged) | 95 / 194 (12 unjudged) |
| full01 q8 | 96 / 194 (6) | 150 / 194 (3) |
| run A q8 | **121** / 194 (5) | **160** / 194 (3) |
| run A q4 | 120 / 194 (4) | 139 / 194 (3) |

Unjudged records are verdicts the judge kept giving against the rubric's decision table (`inconsistent_verdict`);
they were not retried further. Judge spend: USD 4.27 (token counts × list price, not an invoice).

Paired sign tests on strict passes (discordant questions only, exact two-sided):

| Comparison | Live: only A / only B, p | Ground truth: only A / only B, p |
|---|---|---|
| run A q8 vs base | 78 / 17, p < 0.0001 | 79 / 14, p < 0.0001 |
| run A q8 vs full01 q8 | 48 / 23, p = 0.0041 | 23 / 13, p = 0.13 |
| run A q4 vs base | 80 / 20, p < 0.0001 | 63 / 19, p < 0.0001 |
| run A q4 vs run A q8 | 18 / 19, p = 1.0 | 8 / 29, p = 0.0008 |
| full01 q8 vs base | 58 / 22, p = 0.0001 | 74 / 19, p < 0.0001 |

## Against the success criteria (run A q8)

1. **Judged passes ≥ base + 10, paired p < 0.05: met.** +61 live, +65 ground truth. Run A q8 also beats the
   current full01 q8 with live retrieval (+25, p = 0.004); with ground truth the +10 is not significant (p = 0.13).
3. **Answerable over-escalated ≤ 5%: not met.** 13.3% live, 6.7% ground truth (full01 q8: 2.2% and 3.3%). The hard
   negatives cut wrong answers on absent questions from 58 to 18 but made the model more cautious on answerable ones.
4. **Ground-truth action accuracy ≥ 95%: met** (96.4%). Run A q4 misses it (93.8%).
5. **Runs in Ollama on the laptop at similar latency: met.** 2.15 s live / 1.61 s ground truth vs 2.18 s / 1.63 s for
   full01 q8; same 3.4 GB size.

## Follow-up run: reranker (not judged) and the deployed configuration

After the diagnosis (`saltbridge_v2_diagnosis.md`) I ran run A q8 once more with live retrieval plus the
`bge-reranker-v2-m3` reranker (`evaluation/saltbridge_v2/runA_q8_rerankv2m3_live.json`). This is a second look at the
test set, reported next to the first result; nothing was tuned on it. Action accuracy only; this run was not judged.

| Saltbridge live, run A q8 | Action accuracy | Answerable escalated (/90) | Absent questions answered (/104) |
|---|---|---|---|
| Original retriever (reported above) | 84.5% | 12 | 18 |
| + reranker | 85.1% | 12 | 17 |
| Original retriever + confidence rule | 90.2% | 12 | 7 |
| + reranker + confidence rule | 86.1% | 12 | 15 |

- The reranker helped on the dev tenant (harbor_view, 85% to 88%) but not on Saltbridge, so it was **not deployed**.
- The confidence rule ("answer only if confidence >= 0.9, otherwise escalate") was chosen on dev data and **is deployed**
  in `PRO390/src/chat/orchestrator.py`. The 90.2% figure is a deterministic recomputation of action accuracy on the
  first run's logs, not a new model run and not judged; judged passes for the rule were not measured. Criterion 3
  (over-escalation of answerable questions at 5% or less) is still **not met**: the rule does not change it.
- Hosted demo configuration: run A q8, no reranker, confidence rule on.

## Caveats

- One run per model and mode at temperature 0.2; small differences (a few questions) are within sampling noise.
- An LLM judge is an assessment aid, not ground truth; it has not been spot-checked on this set yet.
- `compare_evaluations.py` reports the logs as incompatible because `evaluate_generation.py` does not record
  `benchmark_sha256` in its logs. The fingerprint was verified by the runner before each run, and each judged file
  records its source log's sha256.
- Over-escalation rates rest on 90 answerable questions: 12/90 has a wide interval (roughly 7–22%).

## Files

- Generation logs: `evaluation/saltbridge_v2/{base,full01_q8,runA_q8,runA_q4}_{live,gt}.json`
- Judged logs: `logs/judged/<same name>__judge-gpt-5.4-mini__rubric-1.0.json`
- GGUFs and hashes: `models/hardneg_v2_runA/` (`SHA256SUMS`); export reports: `evaluation/hardneg_v2_runA/kaggle_export/`
