import { test } from "node:test";
import assert from "node:assert/strict";
import {
    dailyBreakdown,
    documentUsage,
    performanceStats,
    scoreBands,
    ticketBreakdown,
} from "../src/lib/analytics.mjs";

const NOW = new Date(2026, 10, 25, 12, 0);
const at = (day) => new Date(2026, 10, day, 10).toISOString();
const HISTORY = [
    {
        conversation_id: "A",
        started_at: at(25),
        turns: [
            {
                created_at: at(25), action: "answer", confidence: 0.9, latency_ms: 1000, cited_sources: ["CARE.md"],
                retrieved: [{ doc_id: "CARE", score: 0.72 }, { doc_id: "CARE", score: 0.85 }],
            },
            { created_at: at(25), action: "escalate", confidence: 0.5, latency_ms: 3000, retrieved: [] },
        ],
    },
];

test("daily rows cover every day and summarise only that day's questions", () => {
    const rows = dailyBreakdown(HISTORY, { now: NOW, days: 7 });
    assert.equal(rows.length, 7);
    assert.deepEqual(
        [rows[6].conversations, rows[6].questions, rows[6].handedOff, rows[6].medianLatencyMs, rows[6].meanConfidence],
        [1, 2, 1, 2000, 0.7]
    );
    assert.deepEqual([rows[0].questions, rows[0].handoffRate, rows[0].medianLatencyMs], [0, null, null]);
});

test("documents count once per question and unused ones still appear", () => {
    const rows = documentUsage(HISTORY, [{ doc_id: "CARE.md", chunk_count: 4 }, { doc_id: "UNUSED", chunk_count: 2 }], {
        now: NOW,
    });
    assert.deepEqual(rows[0], { name: "CARE", chunks: 4, retrieved: 1, cited: 1, handedOff: 0, meanScore: 0.85 });
    assert.deepEqual(rows[1], { name: "UNUSED", chunks: 2, retrieved: 0, cited: 0, handedOff: 0, meanScore: null });
});

test("score bands use each question's best score", () => {
    const bands = scoreBands(HISTORY, { now: NOW });
    assert.deepEqual(bands.map((b) => b.questions), [1, 0, 0, 1, 0]);
    assert.equal(bands[0].handoffRate, 1);
});

test("performance figures, with nulls when there is no data", () => {
    assert.deepEqual(performanceStats(HISTORY, { now: NOW }), { p95LatencyMs: 3000, meanConfidence: 0.7, noRetrieval: 1 });
    assert.deepEqual(performanceStats([], { now: NOW }), { p95LatencyMs: null, meanConfidence: null, noRetrieval: 0 });
});

test("tickets split by status and reason", () => {
    const [pending, flagged] = ticketBreakdown([
        { status: "pending_review", escalation_reason: "not_in_docs" },
        { status: "pending_review", escalation_reason: "docs_require_human" },
        { status: "pending_review" },
    ]);
    assert.deepEqual([pending.total, pending.notInDocs, pending.needsPerson, pending.other], [3, 1, 1, 1]);
    assert.equal(flagged.total, 0);
});
