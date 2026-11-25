/**
 * Pure helpers for the conversation history page: which empty state to show, client-side
 * filtering, and the export file. No React and no network, so they are unit tested.
 *
 * The export has the same shape as scripts/export_conversations.py --format json ({ summary,
 * conversations[] }, 4-space indent) so a file downloaded here can be analysed with the same tools.
 */

/**
 * Which view the page shows. "recording_off": the business never turned recording on and nothing is
 * stored; "waiting": recording is on but no visitor has chatted yet; "has_data": there is history.
 * Recorded history can exist while recording is off (it was switched off later), which counts as data.
 */
export function historyViewState({ recordingEnabled, totalTurns }) {
    if (totalTurns > 0) return "has_data";
    return recordingEnabled ? "waiting" : "recording_off";
}

/** Text of the first visitor question, used as the row title. */
export function conversationTitle(conversation) {
    const first = conversation && conversation.turns && conversation.turns[0];
    return (first && first.question) || "(no question recorded)";
}

/**
 * Filters conversations by action ("all", "escalated", "answered") and a case-insensitive search
 * over every question and answer in the conversation. "answered" means no turn escalated.
 */
export function filterConversations(conversations, { filter = "all", search = "" } = {}) {
    const needle = String(search || "").trim().toLowerCase();
    return conversations.filter((conversation) => {
        if (filter === "escalated" && !conversation.escalated) return false;
        if (filter === "answered" && conversation.escalated) return false;
        if (!needle) return true;
        return conversation.turns.some(
            (turn) =>
                String(turn.question || "").toLowerCase().includes(needle) ||
                String(turn.answer || "").toLowerCase().includes(needle)
        );
    });
}

/** Confidence as a percentage string, or an em dash when the turn has none. */
export function formatConfidence(value) {
    return typeof value === "number" && Number.isFinite(value) ? `${Math.round(value * 100)}%` : "—";
}

/** Latency as seconds with one decimal ("1.2 s"), or an em dash. */
export function formatLatency(ms) {
    return typeof ms === "number" && Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)} s` : "—";
}

/** The downloadable JSON text: summary plus conversations, oldest first like the CLI export. */
export function buildExportJson({ summary, conversations }) {
    const oldestFirst = [...conversations].sort((a, b) =>
        String(a.started_at || "").localeCompare(String(b.started_at || ""))
    );
    return JSON.stringify({ summary, conversations: oldestFirst }, null, 4) + "\n";
}
