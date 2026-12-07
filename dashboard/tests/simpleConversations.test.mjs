import { test } from "node:test";
import assert from "node:assert/strict";
import { filterConversations } from "../src/lib/conversations.mjs";
import {
    CONVERSATION_TABS,
    conversationHeading,
    questionCount,
    transcriptTurns,
} from "../src/lib/simpleConversations.mjs";

const CONVERSATION = {
    conversation_id: "abc123",
    escalated: true,
    turns: [
        {
            created_at: "2026-11-25T10:00:00Z",
            question: "How do I wash it?",
            answer: "**By hand** [CARE_GUIDE#Washing].",
            action: "answer",
            confidence: 0.9,
            latency_ms: 1200,
            retrieved: [{ doc_id: "CARE_GUIDE", score: 0.8 }],
        },
        { created_at: "2026-11-25T10:01:00Z", question: "Mail me at [email]", answer: "Sure.", action: "escalate" },
    ],
};

test("a transcript is plain text with no technical fields", () => {
    const turns = transcriptTurns(CONVERSATION);
    assert.deepEqual(turns[0], {
        askedAt: "2026-11-25T10:00:00Z",
        question: "How do I wash it?",
        answer: "By hand.",
        passedOn: false,
    });
    assert.equal(turns[1].passedOn, true);
    assert.equal(turns[1].question, "Mail me at [email]");
    assert.deepEqual(transcriptTurns(null), []);
});

test("headings and counts read plainly", () => {
    assert.equal(conversationHeading(CONVERSATION), "How do I wash it?");
    assert.equal(conversationHeading({ turns: [] }), "(no question saved)");
    assert.equal(questionCount(CONVERSATION), "2 questions");
    assert.equal(questionCount({ turns: [{}] }), "1 question");
});

test("tabs use the filters the shared helper understands", () => {
    const counts = CONVERSATION_TABS.map((tab) => filterConversations([CONVERSATION], { filter: tab.key }).length);
    assert.deepEqual(counts, [1, 0, 1]);
});
