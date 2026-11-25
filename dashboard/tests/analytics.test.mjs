import { test } from "node:test";
import assert from "node:assert/strict";
import {
    chatStats,
    conversationsPerDay,
    documentTotals,
    handedOffQuestions,
    setupSteps,
    ticketCounts,
    topCitedDocuments,
} from "../src/lib/analytics.mjs";

// Local-time constructors keep these tests independent of the machine's timezone.
const NOW = new Date(2026, 10, 25, 12, 0);
const at = (day, hour = 10) => new Date(2026, 10, day, hour).toISOString();

const turn = (day, extra = {}) => ({ created_at: at(day), action: "answer", cited_sources: [], ...extra });
const conversation = (id, turns) => ({ conversation_id: id, started_at: turns[0].created_at, turns });

const HISTORY = [
    conversation("A", [
        turn(25, { question: "Mugs?", latency_ms: 1000, cited_sources: ["SHIPPING.md", "SHIPPING"] }),
        turn(25, { question: "Refund?", latency_ms: 3000, action: "escalate" }),
    ]),
    conversation("B", [turn(12, { latency_ms: 2000, cited_sources: ["SHIPPING", "CARE"] })]),
    // The day before the 14-day window starts.
    conversation("OLD", [turn(11, { question: "Old one", action: "escalate", cited_sources: ["OLD"] })]),
];

test("days: 14 local days ending today, older conversations left out", () => {
    const days = conversationsPerDay(HISTORY, { now: NOW });
    assert.equal(days.length, 14);
    assert.equal(days[0].key, "2026-11-12");
    assert.equal(days[13].key, "2026-11-25");
    assert.equal(days[0].count, 1);
    assert.equal(days[13].count, 1);
    assert.equal(days.reduce((sum, d) => sum + d.count, 0), 2);
});

test("days: a late-evening conversation counts on the viewer's local day", () => {
    const days = conversationsPerDay([conversation("L", [{ created_at: at(24, 23) }])], { now: NOW });
    assert.equal(days[12].count, 1);
    assert.equal(days[13].count, 0);
});

test("chat stats cover only the window and agree with the daily bars", () => {
    assert.deepEqual(chatStats(HISTORY, { now: NOW }), {
        conversations: 2,
        questions: 3,
        handedOff: 1,
        handoffRate: 1 / 3,
        medianLatencyMs: 2000,
    });
});

test("chat stats with no history give zero counts and null rates", () => {
    assert.deepEqual(chatStats([], { now: NOW }), {
        conversations: 0,
        questions: 0,
        handedOff: 0,
        handoffRate: null,
        medianLatencyMs: null,
    });
});

test("top documents count once per question and merge the file extension", () => {
    assert.deepEqual(topCitedDocuments(HISTORY, { now: NOW }), [
        { name: "SHIPPING", count: 2 },
        { name: "CARE", count: 1 },
    ]);
});

test("handed-off questions are newest first and include older history", () => {
    assert.deepEqual(
        handedOffQuestions(HISTORY).map((q) => [q.conversationId, q.question]),
        [["A", "Refund?"], ["OLD", "Old one"]]
    );
    assert.equal(handedOffQuestions(HISTORY, { limit: 1 }).length, 1);
});

test("document and ticket totals", () => {
    assert.deepEqual(documentTotals([{ chunk_count: 3 }, { chunk_count: 4 }]), { documents: 2, chunks: 7 });
    assert.deepEqual(documentTotals(null), { documents: 0, chunks: 0 });
    assert.deepEqual(
        ticketCounts([{ status: "pending_review" }, { status: "flagged" }, { status: "resolved" }]),
        { pending: 1, flagged: 1, total: 3 }
    );
});

test("setup steps: new business, finished business and data that failed to load", () => {
    const done = (input) => setupSteps(input).map((step) => step.done);
    assert.deepEqual(
        done({ documents: [], tenant: {}, history: { recording_enabled: false, summary: { turns: 0 } } }),
        [false, false, false, false]
    );
    assert.deepEqual(
        done({
            documents: [{}],
            tenant: { widget_config: { allowed_origins: ["https://example.com"] } },
            history: { recording_enabled: true, summary: { turns: 2 } },
        }),
        [true, true, true, true]
    );
    assert.deepEqual(done({ documents: null, tenant: null, history: null }), [null, null, null, null]);
});
