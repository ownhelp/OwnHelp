"""Build a frozen test benchmark for a tenant that was never used in training (default: saltbridge_ceramics).

Output has the same shape as data/evaluation/held_out_benchmark.json, so evaluate_generation.py and the
judge read it unchanged. Two models are involved so a mislabelled question cannot slip in silently:
  1. gemini-3.8-flash writes candidate questions from the full document set: answerable ones with
     verbatim evidence quotes, ones the documents say need a human, and realistic ones the documents do
     not answer.
  2. Every answerable quote is checked verbatim against the documents (dropped if not found).
  3. gemini-3.1-pro-preview independently re-labels every candidate from the same documents; a candidate
     is kept only if both models agree on its class.
Then a fixed-seed sample per class is frozen and its sha256 printed. Generated once; never tune on it.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts.generate_extra_negatives import gemini_call, run_parallel  # noqa: E402

WRITER, CHECKER = "gemini-3.8-flash", "gemini-3.1-pro-preview"
CLASSES = {"answer": ("answer", True, "none"), "human": ("escalate", True, "docs_require_human"),
           "absent": ("escalate", False, "not_in_docs")}

WRITE_PROMPT = """\
You are writing an evaluation set for a customer-support assistant of {business}. The assistant may only
use the documents below. Write {n} DIFFERENT realistic customer messages of type "{kind}":

{kind_rules}

Vary tone (casual, worried, detailed, short, typos), length and topic; avoid near-duplicates of each other
and of these already-written ones: {avoid}
Focus area for this batch: {focus}

Return JSON {{"items": [{{"customer_query": ..., "ground_truth_answer": ..., "evidence": [{{"source": file name,
"quote": exact verbatim text copied from that file, 15-300 characters}}], "category": short snake_case topic}}]}}.

DOCUMENTS:
{corpus}
"""

KIND_RULES = {
    "answer": "The documents FULLY answer it. `evidence` holds one or more verbatim quotes that contain the answer. "
              "`ground_truth_answer` is the correct reply using only those facts.",
    "human": "The documents themselves say this situation must go to a person (e.g. a manager review, a phone "
             "call, an exception, a damage or safety case). `evidence` quotes the passage that says so. "
             "`ground_truth_answer` gives the documented guidance and the handoff.",
    "absent": "A plausible question for this business whose answer is NOT in the documents (a price, time, policy, "
              "product detail or procedure that is never stated), ideally close to a topic the documents DO cover. "
              "`evidence` is []. `ground_truth_answer` says honestly what cannot be confirmed, shares any directly "
              "relevant documented fact, and offers a handoff.",
}

CHECK_PROMPT = """\
You audit an evaluation item for a support assistant of {business} that may only use the documents below.
Customer message: {query}

Classify it:
- "answer": the documents fully answer it.
- "human": the documents state this case must be handled by a person.
- "absent": the documents do not contain the needed fact.
Return JSON {{"label": "answer"|"human"|"absent", "reason": one sentence}}.

DOCUMENTS:
{corpus}
"""

FOCUS = ["shipping and delivery", "breakage and returns", "custom and commission orders", "workshops and classes",
         "studio rental", "product sizes, glazes and prices", "care, dishwasher, microwave and food safety",
         "payments, discounts and gift cards", "visiting the studio", "wholesale or bulk requests"]


def load_corpus(folder: Path) -> tuple[str, dict[str, str]]:
    files = {p.name: p.read_text(encoding="utf-8") for p in sorted(folder.iterdir())
             if p.suffix in {".md", ".json", ".txt"}}
    corpus = "\n\n".join(f"=== FILE: {name} ===\n{text}" for name, text in files.items())
    return corpus, files


def norm(text: str) -> str:
    # Markdown emphasis (**90 days**) is formatting, not wording: quotes copied without it still match.
    text = re.sub(r"[*_`]+", "", text.replace('\\"', '"'))
    return re.sub(r"\s+", " ", text).strip().casefold()


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--tenant", default="saltbridge_ceramics")
    parser.add_argument("--business", default="Saltbridge Ceramics")
    parser.add_argument("--counts", default="answer=90,human=10,absent=100")
    parser.add_argument("--oversample", type=float, default=1.6)
    parser.add_argument("--batch", type=int, default=10)
    parser.add_argument("--run-dir", type=Path, default=ROOT / "data/generated/test_benchmark_saltbridge")
    parser.add_argument("--out", type=Path, default=ROOT / "data/evaluation/test_benchmark_saltbridge.json")
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--seed", type=int, default=1205)
    parser.add_argument("--checker", default=CHECKER,
                        help="independent label checker; its results are saved per model in --run-dir")
    parser.add_argument("--cached-checks-only", action="store_true",
                        help="build from saved checks without new requests; unchecked questions are left out")
    return parser.parse_args()


def main():
    args = parse_args()
    if args.out.exists():
        sys.exit(f"error: {args.out} exists; a frozen benchmark is never regenerated in place")
    args.run_dir.mkdir(parents=True, exist_ok=True)
    corpus, files = load_corpus(ROOT / "data" / args.tenant)
    counts = {k: int(v) for k, v in (p.split("=") for p in args.counts.split(","))}

    from dotenv import load_dotenv
    from google import genai
    load_dotenv(ROOT / ".env")
    client = genai.Client(http_options=genai.types.HttpOptions(timeout=180_000))

    item_schema = {"type": "OBJECT", "required": ["items"], "properties": {"items": {"type": "ARRAY", "items": {
        "type": "OBJECT", "required": ["customer_query", "ground_truth_answer", "evidence", "category"],
        "properties": {"customer_query": {"type": "STRING"}, "ground_truth_answer": {"type": "STRING"},
                       "category": {"type": "STRING"},
                       "evidence": {"type": "ARRAY", "items": {"type": "OBJECT", "required": ["source", "quote"],
                                    "properties": {"source": {"type": "STRING"}, "quote": {"type": "STRING"}}}}}}}}}
    write_config = {"temperature": 1.0, "maxOutputTokens": 16000, "responseMimeType": "application/json",
                    "responseJsonSchema": item_schema, "thinkingConfig": {"thinkingLevel": "LOW"}}
    jobs = {}
    for kind, n in counts.items():
        batches = max(1, round(n * args.oversample / args.batch))
        for b in range(batches):
            focus = FOCUS[b % len(FOCUS)]
            prompt = WRITE_PROMPT.format(business=args.business, n=args.batch, kind=kind, kind_rules=KIND_RULES[kind],
                                         avoid="(see focus area; write fresh ones)", focus=focus, corpus=corpus)
            jobs[f"{kind}-{b:03d}"] = (prompt, write_config)

    import scripts.generate_extra_negatives as gen
    gen.MODEL = WRITER
    print(f"Step 1: {len(jobs)} writing calls ({WRITER})")

    def parses(record):
        try:
            return isinstance(json.loads(record["text"])["items"], list)
        except (ValueError, KeyError, TypeError):
            return False

    written = run_parallel(jobs, args.run_dir / "written.jsonl", client, args.workers, valid=parses)

    candidates, dropped, seen = [], {"bad_quote": 0, "duplicate": 0, "shape": 0}, set()
    folded_files = {name: norm(text) for name, text in files.items()}
    for key, record in sorted(written.items()):
        kind = key.split("-")[0]
        for i, item in enumerate(json.loads(record["text"])["items"]):
            query = " ".join(item["customer_query"].split())
            if norm(query) in seen:
                dropped["duplicate"] += 1
                continue
            evidence = [e for e in item.get("evidence", []) if e.get("quote", "").strip()]
            if kind == "absent":
                evidence = []
            elif not evidence:
                dropped["shape"] += 1
                continue
            if any(e["source"] not in folded_files or norm(e["quote"]) not in folded_files[e["source"]]
                   for e in evidence):
                dropped["bad_quote"] += 1
                continue
            seen.add(norm(query))
            candidates.append({"id": f"{key}-{i:02d}", "kind": kind, "customer_query": query,
                               "ground_truth_answer": item["ground_truth_answer"].strip(),
                               "category": item.get("category", "general"),
                               "evidence": [{"source": e["source"], "quote": e["quote"].strip()} for e in evidence]})
    print(f"  {len(candidates)} candidates; dropped {dropped}")

    gen.MODEL = args.checker
    # 4000 output tokens left Gemini 4 checkers with empty replies when thinking used them all.
    check_config = {"temperature": 0.0, "maxOutputTokens": 16000, "responseMimeType": "application/json",
                    "responseJsonSchema": {"type": "OBJECT", "required": ["label", "reason"], "properties": {
                        "label": {"type": "STRING", "enum": ["answer", "human", "absent"]},
                        "reason": {"type": "STRING"}}}}
    check_jobs = {c["id"]: (CHECK_PROMPT.format(business=args.business, query=c["customer_query"], corpus=corpus),
                            check_config) for c in candidates}
    print(f"Step 2: {len(check_jobs)} independent label checks ({args.checker})")

    def label_parses(record):
        try:
            return json.loads(record["text"])["label"] in CLASSES
        except (ValueError, KeyError, TypeError):
            return False

    checks = run_parallel(check_jobs, args.run_dir / f"checks_{args.checker}.jsonl", client, args.workers,
                          valid=label_parses, cached_only=args.cached_checks_only)
    agreed = {k: [] for k in CLASSES}
    disagreements = []
    for c in candidates:
        record = checks.get(c["id"])
        if record is None:
            continue
        label = json.loads(record["text"])["label"]
        if label == c["kind"]:
            agreed[c["kind"]].append(c)
        else:
            disagreements.append({"id": c["id"], "writer": c["kind"], "checker": label,
                                  "query": c["customer_query"], "reason": json.loads(record["text"])["reason"]})
    print("  agreed per class:", {k: len(v) for k, v in agreed.items()}, "disagreements:", len(disagreements))
    (args.run_dir / "disagreements.json").write_text(json.dumps(disagreements, indent=2, ensure_ascii=False))

    rng = random.Random(args.seed)
    questions = []
    for kind, n in counts.items():
        pool = agreed[kind]
        if len(pool) < n:
            print(f"  WARNING: only {len(pool)} agreed '{kind}' items for {n} requested; using all")
        for c in rng.sample(pool, min(n, len(pool))):
            action, answerable, reason = CLASSES[kind]
            questions.append({
                "ticket_id": f"{args.tenant}-{c['id']}_t0", "tenant": args.tenant, "category": c["category"],
                "customer_query": c["customer_query"], "ground_truth_action": action, "is_answerable": answerable,
                "escalation_reason": reason, "ground_truth_answer": c["ground_truth_answer"],
                "evidence_json": json.dumps(c["evidence"], ensure_ascii=False),
                "cited_sources": sorted({e["source"] for e in c["evidence"]})})
    rng.shuffle(questions)
    payload = {"metadata": {
        "created_at": datetime.now(timezone.utc).isoformat(), "held_out_tenant": args.tenant, "seed": args.seed,
        "total_questions": len(questions),
        "answer_present_count": sum(q["is_answerable"] for q in questions),
        "provably_absent_count": sum(not q["is_answerable"] for q in questions),
        "writer_model": WRITER, "checker_model": args.checker,
        "note": "Frozen test set. Never tune on it; run once for the final comparison."}, "questions": questions}
    args.out.write_text(json.dumps(payload, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {args.out} ({len(questions)} questions), sha256 {hashlib.sha256(args.out.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
