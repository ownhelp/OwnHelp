# Why run A still misses: diagnosis and retrieval options (December 5)

Companion to `saltbridge_v2_results.md`. The Saltbridge test set was used here **only to understand failures**. Every
choice (retriever, decision rule) was made on dev data: the four training tenants and `harbor_view` (held out of
training). Nothing has been tuned on Saltbridge, and no database was written.

## 1. Where run A q8 loses judged passes (live retrieval, 73 of 194 not passing)

| Count | Cause |
|---|---|
| 18 | Escalate-case **answered** (absent from the docs) |
| 8 | Answerable question **escalated** |
| 3 | Answerable question answered, but the needed passage was not retrieved |
| 29 | Right decision, but the judge found unsupported claims (minor 21, major 8) |
| 10 | Partly-correct answers (6), or cited a source that isn't in the evidence (4) |
| 5 | Judge output conflicted with the rubric table, so unjudged (counted as fails) |

## 2. Findings

**F1. The `action` label contradicts the model's own text and confidence (biggest, cheapest fix).**
The output JSON starts with `"action"`, so the model commits to a label before writing the answer and confidence.
Confidence is almost bimodal (about 0.3 or 0.95) and is usually the more reliable signal.
- Of the 18 wrongly answered escalate-cases, **11 have `action: answer` with confidence 0.30-0.35** and text such as
  "our documentation does not specify... I will connect you with a team member". Only 7 are real over-reach (confidence 0.95).
- Of the 12 "over-escalations", **3 have `action: escalate` with confidence 0.95** and a correct answer (for example the
  workshop schedule), and several others give the right answer text at confidence 0.35.
- Rule "answer iff confidence >= 0.9, else escalate":

| Set | Raw action accuracy | With rule |
|---|---|---|
| harbor_view live (dev) | 85.0% | **88.0%** (over-escalated 13 -> 11 of 46; wrongly answered 2 -> 1) |
| harbor_view ground truth (dev) | 90.0% | **93.0%** (over-escalated 9 -> 4 of 46; wrongly answered 1 -> 3) |
| Saltbridge live (diagnostic only) | 84.5% | 90.2% (wrongly answered 18 -> 7 of 104; over-escalated unchanged at 12 of 90) |
| Saltbridge ground truth (diagnostic only) | 96.4% | 95.4% |

It helps most under live retrieval. It cannot fix over-escalation caused by missing passages. The app
(`PRO390/src/chat/orchestrator.py`) currently passes the model's `action` straight through, so this would be a small
post-processing change there. **Not made.**

**F2. Retrieval misses explain about half the over-escalation (live).**
- Saltbridge answerable questions: gold passage in the retrieved context for 70/90, partly for 6, not at all for 14.
- Run A's 12 live over-escalations: **6 had the gold passage in context (model failure), 6 did not (arguably correct to
  escalate)**. Run A escalates 6 of the 14 missing-passage cases; full01 q8 escalated none of them (it answered all 14).
- The strict evidence metric understates retrieval: 27 of 31 "missing" gold quotes are in the chunks and differ only by
  markdown bold (`**$6 per piece**`) or punctuation. 4 gold quotes (product-catalogue JSON facts, such as which glazes
  the Tall Latte Mug comes in) are not preserved by the JSON chunker at all. Chunk size does not change the chunking
  here (68 chunks at 500, 800 and 1200).

**F3. Near-miss over-reach is a real model weakness.** When the context holds a related passage, the model answers from
it at confidence 0.95: rental glazes -> kiln fee, appointment question -> opening hours, drop-in clay body ->
quantity, invented 17 oz weight, "Ember Rust on the Tall Latte Mug". 7 of 104 escalate-cases even after F1. Fixing
it needs training signal ("related but does not answer"), not retrieval.

**F4. The judge penalises the handoff sentence.** Among run A q8's right-decision records that still fail on
groundedness, 12 of 29 (live) and 11 of 22 (ground truth) are escalations marked `minor_unsupported`, typically because the
model promises "our team will assist you" and the documents don't say so (I read a sample of these, not all). A fixed
handoff template in the app would likely avoid this class.

**F5. Ground-truth failures are model failures, not retrieval.** With only the gold quotes as context, run A still
over-escalated 6 of 90 and in one case invented opening hours (11-6) that contradict the quote.

## 3. Retrieval comparison (dev only; `scripts/compare_retrieval_models.py`, `logs/retrieval_model_comparison.json`)

240 answerable questions from the four training tenants plus 60 from harbor_view; in-memory indexes, same chunker.
Document hit@4 / strict evidence hit@4 (any gold quote), train tenants / harbor_view:

| Retriever | Doc hit@4 | Evidence any@4 | Evidence all quotes@4 |
|---|---|---|---|
| bge-small + prefix (current) | 0.87 / 0.75 | 0.59 / 0.55 | 0.46 / 0.37 |
| bge-base | 0.94 / 0.87 | 0.63 / 0.57 | 0.49 / 0.40 |
| bge-large | 0.93 / 0.80 | 0.60 / 0.58 | 0.47 / 0.40 |
| e5-base-v2 | 0.96 / 0.92 | 0.65 / 0.65 | 0.52 / 0.47 |
| gte-base | 0.94 / 0.88 | 0.62 / 0.57 | 0.48 / 0.39 |
| bge-small + BM25 (RRF) | 0.89 / 0.78 | 0.59 / 0.60 | 0.46 / 0.41 |
| bge-small + bge-reranker-base (top 20) | 0.95 / 0.92 | 0.64 / 0.67 | 0.50 / 0.49 |
| **bge-small + bge-reranker-v2-m3 (top 20)** | **0.97 / 0.93** | **0.67 / 0.70** | **0.53 / 0.50** |
| bge-small + BM25 + bge-reranker-v2-m3 | 0.99 / 0.97 | 0.68 / 0.73 | 0.53 / 0.53 |

- A bigger embedding model gives small gains and needs a re-index (new vector size). The `v2-m3` reranker gives the
  largest gain and **needs no re-index**: set `RERANKER_MODEL_NAME=BAAI/bge-reranker-v2-m3` (already supported by
  `RAGRetriever`). The earlier note "reranker: noise" covered MiniLM and `bge-reranker-base` only.
- End to end on dev (`harbor_view`, run A q8, live, `evaluation/harbor_dev_v2/`):

| Setting | Accuracy | Answerable over-escalated | Escalate-cases answered | Latency |
|---|---|---|---|---|
| current retriever | 85% | 13/46 | 2/54 | (contended GPU, not comparable) |
| + bge-reranker-v2-m3 | 88% | **7/46** | 5/54 | 2.6 s |
| + reranker + confidence rule | 89% | 7/46 | 4/54 | 2.6 s |

  Better retrieval cuts over-escalation but gives the model more near-miss text to over-reach on (F3), so the net
  gain is modest (+3 points). Extra cost: a 2.2 GB reranker model and roughly 0.5 s per question.

## 4. Suggested order

**Status after the follow-up run:** item 1 (confidence rule) is applied in the app. Item 2 (reranker) was tested once on
Saltbridge and did not help (85.1% vs 84.5% live action accuracy; over-escalation unchanged at 12/90), so it was not
deployed. See `saltbridge_v2_results.md`, section "Follow-up run". Items 3 to 5 are not done.

1. Confidence-consistency rule in the app (free, dev-validated, no retraining).
2. `bge-reranker-v2-m3` reranker (free, no re-index; costs latency and memory).
3. Fixed handoff template in the escalation message.
4. Retrain only if time allows: put `confidence`/`answer` before `action` in the target JSON, and add near-miss
   examples ("related passage, answer absent") to the hard negatives.
5. Catalogue JSON chunking: keep per-item fields (glazes, sizes) in the chunk text.

The Saltbridge set was run once more with the reranker and reported next to the first result, not iterated on.

## Caveats
- Dev sets are small (46 answerable and 54 escalate-cases on harbor_view); +/-3 points is within noise.
- harbor_view ground truth and contexts come from the older benchmark; its absolute numbers are not comparable to Saltbridge.
- Latency on dev runs was affected by other GPU jobs.
