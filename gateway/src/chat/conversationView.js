/**
 * Pure helpers that turn recorded chat turns (`conversation_logs` documents) into what the
 * dashboard's conversation history page shows: turns grouped by conversation plus headline numbers.
 *
 * Mirrors `to_conversations` and `summarize` in src/analytics/conversation_export.py (the CLI export
 * used for research), so the page and `scripts/export_conversations.py` agree on the shape:
 * { conversation_id, started_at, turn_count, escalated, turns[] } and the summary field names. The
 * gateway cannot call the Python module, so the small logic is repeated here and kept in step by
 * tests that check the same field names.
 *
 * No database access, no I/O. Callers: routes/conversations.js.
 */

function byCreatedAt(a, b) {
    return String(a.created_at || "").localeCompare(String(b.created_at || ""));
}

/**
 * Groups turns by conversation_id. Turns inside a conversation are oldest first; the conversations
 * are ordered by start time, newest first when `newestFirst` is true (the page) or oldest first
 * (the export convention).
 */
function groupConversations(turns, { newestFirst = false } = {}) {
    const grouped = new Map();
    for (const turn of [...turns].sort(byCreatedAt)) {
        const id = turn.conversation_id || "unknown";
        if (!grouped.has(id)) grouped.set(id, []);
        grouped.get(id).push(turn);
    }
    const conversations = [];
    for (const [conversationId, items] of grouped) {
        conversations.push({
            conversation_id: conversationId,
            started_at: items[0].created_at || null,
            last_turn_at: items[items.length - 1].created_at || null,
            turn_count: items.length,
            escalated: items.some((item) => item.action === "escalate"),
            turns: items,
        });
    }
    conversations.sort((a, b) => String(a.started_at || "").localeCompare(String(b.started_at || "")));
    if (newestFirst) conversations.reverse();
    return conversations;
}

function mean(values) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Headline numbers; every field tolerates missing values, like the Python summarize. */
function summarizeTurns(turns) {
    const total = turns.length;
    const confidences = turns.map((t) => t.confidence).filter((v) => typeof v === "number");
    const latencies = turns.map((t) => t.latency_ms).filter((v) => typeof v === "number");
    const escalated = turns.filter((t) => t.action === "escalate").length;
    const noRetrieval = turns.filter((t) => !Array.isArray(t.retrieved) || t.retrieved.length === 0).length;
    const ordered = [...turns].sort(byCreatedAt);
    return {
        turns: total,
        conversations: new Set(turns.map((t) => t.conversation_id)).size,
        answered: total - escalated,
        escalated,
        escalation_rate: total ? Math.round((escalated / total) * 10000) / 10000 : null,
        turns_with_no_retrieved_documents: noRetrieval,
        mean_confidence: confidences.length ? Math.round(mean(confidences) * 10000) / 10000 : null,
        median_latency_ms: latencies.length ? Math.round(median(latencies)) : null,
        first_turn_at: total ? ordered[0].created_at || null : null,
        last_turn_at: total ? ordered[total - 1].created_at || null : null,
    };
}

module.exports = { groupConversations, summarizeTurns };
