"""Generate extra hard-negative training rows (hardneg v2) with on-demand Gemini calls.

Why: the student still answers about 40% of unanswerable questions under live retrieval. v1 only
re-labelled the existing escalation tickets. This adds NEW questions whose topic is realistic for a
business but which its documents may not cover, labelled by the teacher against the passages the
retriever actually returns.

Steps (each step's output is cached in --run-dir, so a rerun resumes instead of paying twice):
  1. rewrite:  questions from the other training tenants are adapted into natural messages for the
               target tenant (same kind of request: price, policy, timing, booking...). The documents are
               NOT consulted, so many adapted questions are unanswerable there.
  2. label:    each adapted question is retrieved against the target tenant (offline index, same
               retriever settings as v1) and labelled by the teacher with the v1 hard-negative prompt.
  3. build:    validated labels become rows in the v1 training CSV schema, the selection favours
               escalations, and the result is appended to the v1 CSV in a NEW directory.

The held-out tenant is never read. Use --dry-run to see counts and a cost estimate without API calls.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.generation.hard_negatives import (DISTRACTOR_TYPE, HardNegativeLabel, extract_label,  # noqa: E402
                                           finalize_label, plan_requests)
from src.generation.training_merge import collapse  # noqa: E402

TRAIN_TENANTS = ["cinder_and_salt", "iron_and_oak", "kettle_and_loom", "northstar_auto"]
MODEL = "gemini-3.8-flash"
PRICE_IN, PRICE_OUT = 0.75, 3.75  # USD per million tokens, evaluation/pricing_gemini_20261027.json

REWRITE_PROMPT = """\
You write realistic customer messages for {business_name}, a small business. Its help documents are titled:
{doc_titles}

Below are customer messages written for OTHER businesses. Adapt each one into a message a real customer of \
{business_name} might send: keep the same KIND of request (a price, a policy, timing, booking, a complaint, \
an exception, a special case) but move it into this business's world. Vary tone and length: some casual, \
some detailed, some with typos. Do NOT check or restrict yourself to what the documents cover; many good \
messages ask about things the documents never mention. Never mention documents.

Return a JSON object {{"messages": [...]}} with exactly {n} strings, in the same order.

Messages:
{numbered}
"""


def business_names() -> dict[str, str]:
    """Display names as used by the v1 teacher prompts."""
    names = {}
    path = ROOT / "data/generated/hardneg_v1/requests.jsonl"
    for line in path.read_text(encoding="utf-8").splitlines():
        record = json.loads(line)
        tenant = record["key"].split("-hn")[0]
        if tenant not in names:
            text = record["request"]["contents"][0]["parts"][0]["text"]
            names[tenant] = re.search(r"assistant for (.+?)\.\n", text).group(1)
    return names


def doc_titles(tenant: str) -> str:
    files = sorted(p.stem.replace("_", " ") for p in (ROOT / "data" / tenant).iterdir()
                   if p.suffix in {".md", ".json", ".txt"})
    return "\n".join(f"- {t}" for t in files)


def gemini_call(client, prompt: str, config: dict, attempts: int = 8) -> tuple[str, dict]:
    from google.genai import types
    gen = types.GenerateContentConfig(
        temperature=config.get("temperature"), max_output_tokens=config.get("maxOutputTokens"),
        response_mime_type=config.get("responseMimeType"), response_json_schema=config.get("responseJsonSchema"),
        thinking_config=(types.ThinkingConfig(thinking_level=config["thinkingConfig"]["thinkingLevel"].lower())
                         if config.get("thinkingConfig") else None))
    for attempt in range(attempts):
        try:
            response = client.models.generate_content(model=MODEL, contents=prompt, config=gen)
            usage = response.usage_metadata
            tokens = {"in": usage.prompt_token_count or 0,
                      "out": (usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0)}
            return response.text or "", tokens
        except Exception as error:  # rate limits and transient server errors
            if attempt == attempts - 1:
                raise
            print(f"  retry {attempt + 1}: {type(error).__name__}: {str(error)[:120]}", flush=True)
            time.sleep(min(2 ** attempt * 5, 90))
    raise RuntimeError("unreachable")


def run_parallel(jobs: dict[str, tuple[str, dict]], out_path: Path, client, workers: int,
                 valid=lambda record: True, rename: dict[str, str] | None = None,
                 cached_only: bool = False) -> dict[str, dict]:
    """Run {key: (prompt, config)} and append {"key","text","tokens"} lines; skip keys already saved.

    A saved record that fails `valid` (e.g. truncated JSON) is requested again. `rename` maps keys of
    records saved under an older key scheme to the current one.
    """
    done = {}
    if out_path.exists():
        for line in out_path.read_text(encoding="utf-8").splitlines():
            record = json.loads(line)
            record["key"] = (rename or {}).get(record["key"], record["key"])
            if valid(record):
                done[record["key"]] = record
    # cached_only: use what is saved and request nothing (jobs left out are simply missing).
    todo = {} if cached_only else {k: v for k, v in jobs.items() if k not in done}
    print(f"  {len(done)} cached, {len(todo)} to request")
    with out_path.open("a", encoding="utf-8") as handle, ThreadPoolExecutor(workers) as pool:
        futures = {pool.submit(gemini_call, client, prompt, config): key for key, (prompt, config) in todo.items()}
        for i, future in enumerate(as_completed(futures), 1):
            key = futures[future]
            try:
                text, tokens = future.result()
            except Exception as error:
                print(f"  FAILED {key}: {error}")
                continue
            record = {"key": key, "text": text, "tokens": tokens}
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")
            handle.flush()
            done[key] = record
            if i % 50 == 0:
                print(f"  {i}/{len(todo)}")
    return done


def spent(records: dict[str, dict]) -> float:
    tin = sum(r["tokens"]["in"] for r in records.values())
    tout = sum(r["tokens"]["out"] for r in records.values())
    return (tin * PRICE_IN + tout * PRICE_OUT) / 1e6


def label_schema() -> dict:
    from google.genai._transformers import t_schema
    return {"type": "OBJECT", "required": ["tickets"], "properties": {"tickets": {
        "type": "ARRAY", "minItems": 1, "maxItems": 1, "items": t_schema(None, HardNegativeLabel).to_json_dict()}}}


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--run-dir", type=Path, default=ROOT / "data/generated/hardneg_v2_extra")
    parser.add_argument("--source-csv", type=Path, default=ROOT / "data/cleaned/train_tickets.csv")
    parser.add_argument("--v1-csv", type=Path, default=ROOT / "data/cleaned/hardneg_v1/train_tickets.csv")
    parser.add_argument("--out-dir", type=Path, default=ROOT / "data/cleaned/hardneg_v2")
    parser.add_argument("--candidates-per-tenant", type=int, default=260)
    parser.add_argument("--target-rows", type=int, default=750)
    parser.add_argument("--max-answer-share", type=float, default=0.25,
                        help="at most this share of the added rows may be 'answer' labels")
    parser.add_argument("--rewrite-batch", type=int, default=20)
    parser.add_argument("--top-k", type=int, default=4)
    parser.add_argument("--max-context-chars", type=int, default=3000)
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--budget-usd", type=float, default=20.0, help="stop before labelling if over this")
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--dry-run", action="store_true")
    return parser.parse_args()


def main():
    args = parse_args()
    args.run_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(args.seed)
    names = business_names()
    source = pd.read_csv(args.source_csv, keep_default_na=False)
    v1 = pd.read_csv(args.v1_csv, keep_default_na=False)
    if "harbor_view" in set(source["business"]) | set(v1["business"]):
        sys.exit("error: held-out tenant found in an input CSV")

    # 1. Rewrite: sample single-turn customer questions from the OTHER tenants.
    pool = source[source["num_messages"].astype(int) == 1]
    rewrite_jobs, rewrite_inputs = {}, {}
    # Thinking tokens count toward maxOutputTokens: 4000 truncated half the batches, so keep thinking low.
    rewrite_config = {"temperature": 0.9, "maxOutputTokens": 12000, "responseMimeType": "application/json",
                      "thinkingConfig": {"thinkingLevel": "LOW"},
                      "responseJsonSchema": {"type": "OBJECT", "required": ["messages"], "properties": {
                          "messages": {"type": "ARRAY", "items": {"type": "STRING"}}}}}
    for tenant in TRAIN_TENANTS:
        others = pool[pool["business"] != tenant]["customer_query"].tolist()
        picked = rng.sample(others, args.candidates_per_tenant)
        for b in range(0, len(picked), args.rewrite_batch):
            chunk = picked[b:b + args.rewrite_batch]
            key = f"{tenant}-rw{b // args.rewrite_batch:03d}"
            numbered = "\n".join(f"{i}. {q}" for i, q in enumerate(chunk, 1))
            prompt = REWRITE_PROMPT.format(business_name=names[tenant], doc_titles=doc_titles(tenant),
                                           n=len(chunk), numbered=numbered)
            rewrite_jobs[key] = (prompt, rewrite_config)
            rewrite_inputs[key] = chunk
    n_candidates = sum(len(v) for v in rewrite_inputs.values())
    est = (n_candidates * 1900 * PRICE_IN + n_candidates * 1100 * PRICE_OUT) / 1e6 + len(rewrite_jobs) * 0.01
    print(f"Plan: {len(rewrite_jobs)} rewrite calls -> {n_candidates} candidate questions -> "
          f"{n_candidates} teacher labels. Estimated total ≈ USD {est:.2f} (list price).")
    if args.dry_run:
        return

    from dotenv import load_dotenv
    from google import genai
    load_dotenv(ROOT / ".env")
    # Without a timeout one stalled connection blocks the run forever; a timeout becomes a retry.
    client = genai.Client(http_options=genai.types.HttpOptions(timeout=120_000))

    print("Step 1: rewriting questions")
    def parses(record):
        try:
            return isinstance(json.loads(record["text"])["messages"], list)
        except (ValueError, KeyError, TypeError):
            return False

    rewrites = run_parallel(rewrite_jobs, args.run_dir / "rewrites.jsonl", client, args.workers, valid=parses)
    existing = set(v1["customer_query"].str.strip().str.casefold())
    rows, seen = [], set()
    for key, record in sorted(rewrites.items()):
        tenant = key.split("-rw")[0]
        try:
            messages = json.loads(record["text"])["messages"]
        except (ValueError, KeyError, TypeError):
            continue
        for i, text in enumerate(messages):
            text = " ".join(str(text).split())
            folded = text.casefold()
            if len(text) < 10 or folded in existing or folded in seen:
                continue
            seen.add(folded)
            rows.append({"business": tenant, "ticket_id": f"{key}-{i:02d}", "category": "cross_tenant",
                         "escalation_reason": "cross_tenant",
                         "messages_json": json.dumps([{"role": "customer", "content": text}], ensure_ascii=False)})
    print(f"  {len(rows)} usable candidate questions; rewrite cost so far USD {spent(rewrites):.2f}")

    # 2. Label: retrieve exactly as v1 did, then ask the teacher.
    print("Step 2: retrieving context (offline index) and labelling")
    from src.rag.offline import build_offline_retriever
    retriever = build_offline_retriever(ROOT / "data", TRAIN_TENANTS)

    def retrieve(query, tenant):
        return retriever.retrieve(query, tenant, top_k=args.top_k)

    prompts, plan, skipped = plan_requests(rows, retrieve, ROOT / "data", names, args.max_context_chars, args.top_k)
    # Key labels by the question's own id, not its list position, so adding candidates never
    # attaches a saved label to a different question. Labels saved under the older position-based
    # keys are translated through the plan.json they were made with.
    prompts = {f"x2-{plan[k]['source_ticket_id']}": p for k, p in prompts.items()}
    plan = {f"x2-{v['source_ticket_id']}": v for v in plan.values()}
    plan_path = args.run_dir / "plan.json"
    rename = {}
    if plan_path.exists():
        rename = {old_key: f"x2-{entry['source_ticket_id']}"
                  for old_key, entry in json.loads(plan_path.read_text(encoding="utf-8")).items()}
        plan_path.rename(args.run_dir / f"plan_superseded_{int(time.time())}.json")
    plan_path.write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8")
    est_label = (sum(len(p) for p in prompts.values()) / 3.5 * PRICE_IN + len(prompts) * 1100 * PRICE_OUT) / 1e6
    print(f"  {len(prompts)} label requests ({len(skipped)} skipped), estimated USD {est_label:.2f}")
    if spent(rewrites) + est_label > args.budget_usd:
        sys.exit(f"error: estimate exceeds --budget-usd {args.budget_usd}; nothing labelled")
    config = {"temperature": 0.2, "maxOutputTokens": 2500, "responseMimeType": "application/json",
              "responseJsonSchema": label_schema(), "thinkingConfig": {"thinkingLevel": "LOW"}}
    labels = run_parallel({k: (p, config) for k, p in prompts.items()}, args.run_dir / "labels.jsonl",
                          client, args.workers, rename=rename)
    print(f"  labelling cost USD {spent(labels):.2f}; total USD {spent(rewrites) + spent(labels):.2f}")

    # 3. Build rows in the v1 CSV schema.
    accepted, rejected = [], {}
    for key, record in labels.items():
        if key not in plan:
            continue
        raw ={"key": key, "response": {"candidates": [{"content": {"parts": [{"text": record["text"]}]}}]}}
        label = extract_label(raw)
        ticket, reason = finalize_label(plan[key], label) if label else (None, "unparseable")
        if ticket is None:
            rejected[reason] = rejected.get(reason, 0) + 1
            continue
        entry = plan[key]
        context = [{k: c[k] for k in ("source", "section", "quote")} for c in entry["context"]]
        if ticket["interaction_type"] == DISTRACTOR_TYPE:
            evidence, answerable = [], False
        else:
            evidence, answerable = ticket["evidence"], True
            for item in evidence:
                if not any(collapse(item["quote"]) in collapse(c["quote"]) for c in context):
                    context.append({"source": item["source"], "section": "", "quote": item["quote"]})
        query = entry["messages"][-1]["content"]
        accepted.append({
            "ticket_id": f"{key}_t0", "batch_key": f"x2-{hashlib.sha1(key.encode()).hexdigest()[:10]}",
            "business": entry["business"], "interaction_type": ticket["interaction_type"],
            "category": "cross_tenant", "action": ticket["action"], "is_answerable": answerable,
            "escalation_reason": ticket["escalation_reason"], "confidence": ticket["confidence"],
            "customer_query": query, "answer": ticket["answer"], "rationale": ticket["rationale"],
            "ticket_summary": ticket["ticket_summary"], "num_messages": len(entry["messages"]),
            "messages_json": json.dumps(entry["messages"], ensure_ascii=False),
            "evidence_json": json.dumps(evidence, ensure_ascii=False),
            "context_json": json.dumps(context, ensure_ascii=False)})
    new = pd.DataFrame(accepted)
    print(f"  accepted {len(new)}, rejected {rejected}")
    print(new.groupby(["action", "escalation_reason"]).size().to_string())

    # Favour escalations; cap answers at --max-answer-share of the added rows.
    escal = new[new["action"] == "escalate"].sample(frac=1, random_state=args.seed)
    answers = new[new["action"] == "answer"].sample(frac=1, random_state=args.seed)
    n_answer_max = int(args.target_rows * args.max_answer_share)
    take_escal = escal.head(args.target_rows - min(n_answer_max, len(answers)))
    take_answer = answers.head(args.target_rows - len(take_escal))
    added = pd.concat([take_escal, take_answer]).sort_values("ticket_id")
    added = added[list(v1.columns)]

    args.out_dir.mkdir(parents=True, exist_ok=False)
    combined = pd.concat([v1, added], ignore_index=True)
    out_csv = args.out_dir / "train_tickets.csv"
    combined.to_csv(out_csv, index=False)
    added.to_csv(args.run_dir / "added_rows.csv", index=False)
    manifest = {
        "v1_csv": str(args.v1_csv.relative_to(ROOT)),
        "v1_sha256": hashlib.sha256(args.v1_csv.read_bytes()).hexdigest(),
        "out_csv_sha256": hashlib.sha256(out_csv.read_bytes()).hexdigest(),
        "rows_v1": len(v1), "rows_added": len(added), "rows_total": len(combined),
        "added_by_label": added.groupby(["action", "escalation_reason"]).size().rename("n").reset_index()
                               .to_dict(orient="records"),
        "rejected": rejected, "skipped_no_context": len(skipped),
        "gemini_usd_actual": round(spent(rewrites) + spent(labels), 2), "model": MODEL,
        "held_out_tenant_absent": "harbor_view" not in set(combined["business"]),
    }
    (args.out_dir.parent / "hardneg_v2_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
