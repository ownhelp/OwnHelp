/**
 * Pure maths for the "/v2" dashboard. Everything is derived in the browser from what the gateway
 * already returns (documents, tickets, recorded conversations and the business record); nothing is
 * estimated or filled in, so an empty input gives zero or null and the page shows an empty state.
 *
 * Days are the viewer's local calendar days. `now` is a parameter so tests are deterministic.
 * No React and no network. Used by app/v2/page.jsx.
 */

export const WINDOW_DAYS = 14;

const pad = (n) => String(n).padStart(2, "0");

function localDayKey(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The local calendar days of the window, oldest first, ending today. Built from calendar fields so a
// daylight-saving change cannot skip or repeat a day.
function windowDates(now, days) {
    return Array.from(
        { length: days },
        (_, index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - index))
    );
}

function inWindow(value, keys) {
    const date = new Date(value || "");
    return !Number.isNaN(date.getTime()) && keys.has(localDayKey(date));
}

function windowKeys(now, days) {
    return new Set(windowDates(now, days).map(localDayKey));
}

/** Every recorded turn of the given conversations, as one list. */
function allTurns(conversations) {
    return (conversations || []).flatMap((conversation) =>
        (conversation.turns || []).map((turn) => ({ ...turn, conversation_id: conversation.conversation_id }))
    );
}

function median(values) {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** One bucket per day of the window, counting conversations by the day they started. */
export function conversationsPerDay(conversations, { now = new Date(), days = WINDOW_DAYS } = {}) {
    const buckets = windowDates(now, days).map((date) => ({
        key: localDayKey(date),
        label: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        count: 0,
    }));
    const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
    for (const conversation of conversations || []) {
        const started = new Date(conversation.started_at || "");
        if (Number.isNaN(started.getTime())) continue;
        const bucket = byKey.get(localDayKey(started));
        if (bucket) bucket.count += 1;
    }
    return buckets;
}

/**
 * Headline chat numbers for the window. `conversations` counts conversations started in it (so it
 * equals the sum of the daily bars); the other figures are over the questions asked in it.
 * Rates and medians are null when there is nothing to measure.
 */
export function chatStats(conversations, { now = new Date(), days = WINDOW_DAYS } = {}) {
    const keys = windowKeys(now, days);
    const turns = allTurns(conversations).filter((turn) => inWindow(turn.created_at, keys));
    const handedOff = turns.filter((turn) => turn.action === "escalate").length;
    return {
        conversations: (conversations || []).filter((c) => inWindow(c.started_at, keys)).length,
        questions: turns.length,
        handedOff,
        handoffRate: turns.length ? handedOff / turns.length : null,
        medianLatencyMs: median(turns.map((t) => t.latency_ms).filter((v) => typeof v === "number")),
    };
}

/**
 * Documents the assistant cited most in the window. A document counts once per question, and
 * "NAME" and "NAME.md" are the same document. Retrieved-but-uncited documents are ignored.
 */
export function topCitedDocuments(conversations, { now = new Date(), days = WINDOW_DAYS, limit = 5 } = {}) {
    const keys = windowKeys(now, days);
    const counts = new Map();
    for (const turn of allTurns(conversations)) {
        if (!inWindow(turn.created_at, keys)) continue;
        const names = new Set(
            (turn.cited_sources || [])
                .map((source) => String(source).trim().replace(/\.(md|json)$/i, ""))
                .filter(Boolean)
        );
        for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .slice(0, limit);
}

/** The newest questions the assistant handed to a person, from all loaded history. */
export function handedOffQuestions(conversations, { limit = 6 } = {}) {
    return allTurns(conversations)
        .filter((turn) => turn.action === "escalate")
        .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))
        .slice(0, limit)
        .map((turn) => ({
            conversationId: turn.conversation_id,
            question: turn.question || "(no question recorded)",
            askedAt: turn.created_at || null,
        }));
}

export function documentTotals(documents) {
    const list = documents || [];
    return {
        documents: list.length,
        chunks: list.reduce((sum, doc) => sum + (Number(doc.chunk_count) || 0), 0),
    };
}

export function ticketCounts(tickets) {
    const list = tickets || [];
    return {
        pending: list.filter((ticket) => ticket.status === "pending_review").length,
        flagged: list.filter((ticket) => ticket.status === "flagged").length,
        total: list.length,
    };
}

/**
 * The setup checklist, derived on every load and never stored. `done` is null when the data needed
 * to decide could not be loaded, so a failed request is not shown as an unfinished step.
 */
export function setupSteps({ documents, tenant, history }) {
    const origins = tenant?.widget_config?.allowed_origins;
    return [
        {
            key: "documents",
            label: "Upload your documents",
            help: "The assistant only answers from what you give it.",
            href: "/",
            done: documents ? documents.length > 0 : null,
        },
        {
            key: "origin",
            label: "Add your website address",
            help: "Lets the chat widget on your site reach the assistant.",
            href: "/profile",
            done: tenant ? Array.isArray(origins) && origins.length > 0 : null,
        },
        {
            key: "recording",
            label: "Turn on conversation recording",
            help: "Optional. Shows you what visitors ask. Visitors are told.",
            href: "/profile",
            done: history ? history.recording_enabled === true : null,
        },
        {
            key: "conversation",
            label: "Get your first recorded conversation",
            help: "Ask a question in the widget on your website.",
            href: "/conversations",
            done: history ? (history.summary?.turns || 0) > 0 : null,
        },
    ];
}
