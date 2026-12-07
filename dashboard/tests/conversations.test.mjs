// Protects the conversation history page rules: which empty state shows, filtering, formatting and the export shape.
import test from "node:test";
import assert from "node:assert/strict";
import {
    buildExportJson,
    conversationTitle,
    filterConversations,
    formatConfidence,
    formatLatency,
    historyViewState,
} from "../src/lib/conversations.mjs";

const conversations = [
    {
        conversation_id: "CONV-NEW",
        started_at: "2026-11-21T09:00:00.000Z",
        escalated: true,
        turns: [{ question: "Do you sell kiln shelves?", answer: "I do not know that.", action: "escalate" }],
    },
    {
        conversation_id: "CONV-OLD",
        started_at: "2026-11-20T09:00:00.000Z",
        escalated: false,
        turns: [
            { question: "How long is a custom mug set?", answer: "5 to 6 weeks.", action: "answer" },
            { question: "And the deposit?", answer: "50 percent.", action: "answer" },
        ],
    },
];

test("empty states: recording off, waiting for the first chat, and history that outlives the switch", () => {
    assert.equal(historyViewState({ recordingEnabled: false, totalTurns: 0 }), "recording_off");
    assert.equal(historyViewState({ recordingEnabled: true, totalTurns: 0 }), "waiting");
    assert.equal(historyViewState({ recordingEnabled: true, totalTurns: 3 }), "has_data");
    assert.equal(historyViewState({ recordingEnabled: false, totalTurns: 3 }), "has_data");
});

test("filters by escalation and searches every question and answer, case-insensitively", () => {
    assert.equal(filterConversations(conversations).length, 2);
    assert.deepEqual(filterConversations(conversations, { filter: "escalated" }).map((c) => c.conversation_id), ["CONV-NEW"]);
    assert.deepEqual(filterConversations(conversations, { filter: "answered" }).map((c) => c.conversation_id), ["CONV-OLD"]);
    assert.deepEqual(filterConversations(conversations, { search: "DEPOSIT" }).map((c) => c.conversation_id), ["CONV-OLD"]);
    assert.deepEqual(filterConversations(conversations, { search: "5 to 6 weeks" }).map((c) => c.conversation_id), ["CONV-OLD"]);
    assert.deepEqual(filterConversations(conversations, { filter: "escalated", search: "mug" }), []);
    assert.equal(filterConversations(conversations, { search: "   " }).length, 2);
});

test("row title is the first question, with a fallback", () => {
    assert.equal(conversationTitle(conversations[1]), "How long is a custom mug set?");
    assert.equal(conversationTitle({ turns: [] }), "(no question recorded)");
    assert.equal(conversationTitle(null), "(no question recorded)");
});

test("confidence and latency formatting tolerate missing values", () => {
    assert.equal(formatConfidence(0.836), "84%");
    assert.equal(formatConfidence(null), "—");
    assert.equal(formatConfidence(undefined), "—");
    assert.equal(formatLatency(1234), "1.2 s");
    assert.equal(formatLatency(null), "—");
});

test("export is 4-space JSON with summary first and conversations oldest first", () => {
    const text = buildExportJson({ summary: { turns: 3 }, conversations });
    assert.ok(text.endsWith("}\n"));
    assert.ok(text.includes('\n    "summary": {\n        "turns": 3\n    }'));
    const parsed = JSON.parse(text);
    assert.deepEqual(Object.keys(parsed), ["summary", "conversations"]);
    assert.deepEqual(parsed.conversations.map((c) => c.conversation_id), ["CONV-OLD", "CONV-NEW"]);
    // The input list is not reordered.
    assert.equal(conversations[0].conversation_id, "CONV-NEW");
});
