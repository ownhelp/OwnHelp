/**
 * Turns a recorded conversation into what a non-technical owner needs: what was asked, what the
 * assistant said and whether it was passed on to them. Confidence, timing, ids, sources and model
 * settings are deliberately left out; they stay in the detailed view. Pure functions.
 * Used by components/simple/SimpleConversation*.jsx.
 */

import { plainText } from "./simpleTickets.mjs";

// Keys are the ones filterConversations() in conversations.mjs understands.
export const CONVERSATION_TABS = [
    { key: "all", label: "All" },
    { key: "answered", label: "Answered" },
    { key: "escalated", label: "Passed to you" },
];

export function conversationHeading(conversation) {
    return plainText(conversation?.turns?.[0]?.question) || "(no question saved)";
}

export function questionCount(conversation) {
    const count = conversation?.turns?.length || 0;
    return `${count} ${count === 1 ? "question" : "questions"}`;
}

/** [{ askedAt, question, answer, passedOn }] in the order they were said, as plain text. */
export function transcriptTurns(conversation) {
    return (conversation?.turns || []).map((turn) => ({
        askedAt: turn.created_at,
        question: plainText(turn.question),
        answer: plainText(turn.answer),
        passedOn: turn.action === "escalate",
    }));
}
