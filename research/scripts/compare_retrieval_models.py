"""Compare embedding models, BM25 hybrid, k and rerankers on DEV tenants, fully in memory.

No Atlas connection, no writes, and the frozen Saltbridge test tenant is never loaded. Dev data: the four
training tenants (retrieval is not trained, so reusing them for retrieval tuning is fine) plus harbor_view
reported separately. Metrics per k: document hit, evidence hit (>= 1 gold quote in the chunks) and evidence
span coverage (share of gold quotes in the chunks; the generator usually needs all of them).

    uv run python scripts/compare_retrieval_models.py --out logs/retrieval_model_comparison.json
"""

import argparse
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

project_root = Path(__file__).resolve().parent.parent
sys.path.append(str(project_root))

from src.evaluation.retrieval_metrics import (  # noqa: E402
    compute_evidence_coverage, compute_hit_rate, parse_ground_truth_docs, parse_ground_truth_evidence,
)
from src.rag.ingestor import RAGDocumentIngestor  # noqa: E402

BGE_Q = "Represent this sentence for searching relevant passages: "
EMBEDDERS = {
    # name: (hf id, query prefix, passage prefix)
    "bge-small (current)": ("BAAI/bge-small-en-v1.5", BGE_Q, ""),
    "bge-base": ("BAAI/bge-base-en-v1.5", BGE_Q, ""),
    "bge-large": ("BAAI/bge-large-en-v1.5", BGE_Q, ""),
    "e5-base-v2": ("intfloat/e5-base-v2", "query: ", "passage: "),
    "gte-base": ("thenlper/gte-base", "", ""),
}
RERANKERS = ["BAAI/bge-reranker-base", "BAAI/bge-reranker-v2-m3"]
KS = (4, 6, 8)
POOL = 20


def tokens(text):
    return re.findall(r"[a-z0-9$%]+", text.lower())


class BM25:
    def __init__(self, texts, k1=1.5, b=0.75):
        self.docs = [Counter(tokens(t)) for t in texts]
        self.len = np.asarray([sum(d.values()) for d in self.docs], dtype=float)
        self.avg = self.len.mean() if len(texts) else 1.0
        df = Counter(w for d in self.docs for w in d)
        n = len(texts)
        self.idf = {w: math.log(1 + (n - f + 0.5) / (f + 0.5)) for w, f in df.items()}
        self.k1, self.b = k1, b

    def scores(self, query):
        out = np.zeros(len(self.docs))
        for w in set(tokens(query)):
            idf = self.idf.get(w)
            if idf is None:
                continue
            for i, d in enumerate(self.docs):
                f = d.get(w, 0)
                if f:
                    out[i] += idf * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg))
        return out


def load_tickets(dataset, tenants, sample_size, seed):
    df = pd.read_csv(dataset)
    df = df[df["business"].isin(tenants)].copy()
    df["answerable"] = df["is_answerable"].astype(str).str.lower() == "true"
    df = df[df["answerable"]].copy()
    df["gt_docs"] = df.apply(parse_ground_truth_docs, axis=1)
    df["gt_evidence"] = df.apply(parse_ground_truth_evidence, axis=1)
    df = df[(df["gt_docs"].map(len) > 0) & (df["gt_evidence"].map(len) > 0)]
    parts = [g.sample(n=min(sample_size, len(g)), random_state=seed) for _, g in df.groupby("business")]
    return pd.concat(parts).reset_index(drop=True)


def chunk_tenants(root, tenants):
    chunker = RAGDocumentIngestor.__new__(RAGDocumentIngestor)
    chunker.document_parser, chunker.chunk_size, chunker.chunk_overlap = "legacy", 500, 75
    return {t: chunker.collect_tenant_chunks(Path(root) / t) for t in tenants}


def rrf(rank_lists, k=60):
    score = Counter()
    for ranking in rank_lists:
        for pos, idx in enumerate(ranking):
            score[idx] += 1.0 / (k + pos + 1)
    return [i for i, _ in score.most_common()]


def score_run(tickets, rankings, chunks_by_tenant):
    """rankings[i] = ordered chunk indices for ticket i."""
    rows = {k: {"doc": [], "ev_any": [], "ev_all": []} for k in KS}
    for i, row in tickets.iterrows():
        chunks = chunks_by_tenant[row["business"]]
        ordered = [chunks[j] for j in rankings[i]]
        for k in KS:
            top = ordered[:k]
            rows[k]["doc"].append(compute_hit_rate(row["gt_docs"], [c["doc_id"] for c in top], k))
            cov = compute_evidence_coverage(row["gt_evidence"], top, k)
            rows[k]["ev_any"].append(cov["evidence_hit_rate"])
            rows[k]["ev_all"].append(cov["evidence_span_coverage"])
    return {f"@{k}": {m: round(float(np.mean(v)), 3) for m, v in rows[k].items()} for k in KS}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dataset", default=str(project_root / "data/cleaned/cleaned_tickets.csv"))
    ap.add_argument("--tenants-root", default=str(project_root / "data"))
    ap.add_argument("--train-tenants", nargs="*", default=["cinder_and_salt", "iron_and_oak", "kettle_and_loom", "northstar_auto"])
    ap.add_argument("--dev-extra", nargs="*", default=["harbor_view"])
    ap.add_argument("--sample-size", type=int, default=60)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--embedders", nargs="*", default=list(EMBEDDERS))
    ap.add_argument("--rerankers", nargs="*", default=RERANKERS)
    ap.add_argument("--out", default=str(project_root / "logs/retrieval_model_comparison.json"))
    args = ap.parse_args()
    if any("saltbridge" in t for t in args.train_tenants + args.dev_extra):
        sys.exit("Refusing: the frozen test tenant must not be used for retrieval tuning.")

    import torch
    from sentence_transformers import CrossEncoder, SentenceTransformer

    device = "cuda" if torch.cuda.is_available() else "cpu"
    tenants = args.train_tenants + args.dev_extra
    tickets = load_tickets(args.dataset, tenants, args.sample_size, args.seed)
    chunks_by_tenant = chunk_tenants(args.tenants_root, tenants)
    print(f"{len(tickets)} answerable dev queries; chunks per tenant: { {t: len(c) for t, c in chunks_by_tenant.items()} }", flush=True)

    groups = {"train_tenants": tickets[tickets["business"].isin(args.train_tenants)].index.tolist(),
              "harbor_view": tickets[tickets["business"].isin(args.dev_extra)].index.tolist()}
    results = {"n_queries": {g: len(ix) for g, ix in groups.items()}, "seed": args.seed, "device": device, "runs": {}}

    def record(name, rankings):
        results["runs"][name] = {}
        for g, ix in groups.items():
            sub = tickets.loc[ix]
            results["runs"][name][g] = score_run(sub.reset_index(drop=True), [rankings[i] for i in ix], chunks_by_tenant)
        a, b = results["runs"][name]["train_tenants"]["@4"], results["runs"][name]["harbor_view"]["@4"]
        print(f"{name:46s} train ev_any@4={a['ev_any']:.3f} ev_all@4={a['ev_all']:.3f} | harbor ev_any@4={b['ev_any']:.3f} ev_all@4={b['ev_all']:.3f}", flush=True)

    bm25 = {t: BM25([c["text"] for c in cs]) for t, cs in chunks_by_tenant.items()}
    bm25_rank = [list(np.argsort(-bm25[r["business"]].scores(r["customer_query"]))) for _, r in tickets.iterrows()]
    record("bm25 only", bm25_rank)

    dense_pools = {}
    for name in args.embedders:
        model_id, qp, pp = EMBEDDERS[name]
        model = SentenceTransformer(model_id, device=device)
        emb = {t: model.encode([pp + c["text"] for c in cs], batch_size=32, normalize_embeddings=True, show_progress_bar=False)
               for t, cs in chunks_by_tenant.items()}
        qv = model.encode([qp + q for q in tickets["customer_query"]], batch_size=32, normalize_embeddings=True, show_progress_bar=False)
        dense = [list(np.argsort(-(emb[r["business"]] @ qv[i]))) for i, r in tickets.iterrows()]
        dense_pools[name] = dense
        record(f"{name} dense", dense)
        record(f"{name} + BM25 (RRF)", [rrf([d, b]) for d, b in zip(dense, bm25_rank)])
        del model
        if device == "cuda":
            torch.cuda.empty_cache()

    # Rerankers applied on the current model's dense top-20, and on its hybrid top-20.
    base = "bge-small (current)"
    if base in dense_pools:
        hybrid = [rrf([d, b]) for d, b in zip(dense_pools[base], bm25_rank)]
        for rid in args.rerankers:
            ce = CrossEncoder(rid, device=device, max_length=512)
            for label, pools in (("dense", dense_pools[base]), ("hybrid", hybrid)):
                rankings = []
                for i, r in tickets.iterrows():
                    cand = pools[i][:POOL]
                    texts = [chunks_by_tenant[r["business"]][j]["text"] for j in cand]
                    sc = ce.predict([(r["customer_query"], t) for t in texts], batch_size=16, show_progress_bar=False)
                    rankings.append([cand[j] for j in np.argsort(-np.asarray(sc))] + pools[i][POOL:])
                record(f"{base} {label} + {rid.split('/')[-1]} (top{POOL})", rankings)
            del ce
            if device == "cuda":
                torch.cuda.empty_cache()

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    print("saved", out)


if __name__ == "__main__":
    main()
