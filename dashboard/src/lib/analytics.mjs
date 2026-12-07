/**
 * Pure maths for the simple view's home page. Everything is derived in the browser from what the gateway
 * already returns (documents, tickets, recorded conversations and the business record); nothing is
 * estimated or filled in, so an empty input gives zero or null and the page shows an empty state.
 *
 * Days are the viewer's local calendar days. `now` is a parameter so tests are deterministic.
 * No React and no network. Used by components/simple/SimpleHome.jsx.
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

// ---- Detailed analytics page ----

const documentKey = (name) => String(name || "").trim().replace(/\.(md|json)$/i, "");
const mean = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null);
const numbers = (turns, field) => turns.map((t) => t[field]).filter((v) => typeof v === "number");

/** Highest retrieval score of a turn, or null when nothing was retrieved. */
function topScore(turn) {
    const scores = (turn.retrieved || []).map((r) => r.score).filter((v) => typeof v === "number");
    return scores.length ? Math.max(...scores) : null;
}

function turnsInWindow(conversations, { now, days }) {
    const keys = windowKeys(now, days);
    return allTurns(conversations).filter((turn) => inWindow(turn.created_at, keys));
}

/** Speed, confidence and retrieval figures for the window; null when nothing was measured. */
export function performanceStats(conversations, { now = new Date(), days = WINDOW_DAYS } = {}) {
    const turns = turnsInWindow(conversations, { now, days });
    const latencies = numbers(turns, "latency_ms").sort((a, b) => a - b);
    return {
        // Nearest-rank 95th percentile.
        p95LatencyMs: latencies.length ? latencies[Math.ceil(latencies.length * 0.95) - 1] : null,
        meanConfidence: mean(numbers(turns, "confidence")),
        noRetrieval: turns.filter((turn) => topScore(turn) === null).length,
    };
}

/** One row per day of the window, oldest first. */
export function dailyBreakdown(conversations, { now = new Date(), days = WINDOW_DAYS } = {}) {
    const turns = turnsInWindow(conversations, { now, days });
    return conversationsPerDay(conversations, { now, days }).map((day) => {
        const own = turns.filter((turn) => localDayKey(new Date(turn.created_at)) === day.key);
        const handedOff = own.filter((turn) => turn.action === "escalate").length;
        return {
            key: day.key,
            label: day.label,
            conversations: day.count,
            questions: own.length,
            handedOff,
            handoffRate: own.length ? handedOff / own.length : null,
            medianLatencyMs: median(numbers(own, "latency_ms")),
            meanConfidence: mean(numbers(own, "confidence")),
        };
    });
}

/**
 * One row per document, including indexed documents nobody's question reached (useful to spot dead
 * content). `retrieved`, `cited` and `handedOff` count questions, not chunks; `meanScore` averages
 * each question's best score for that document.
 */
export function documentUsage(conversations, documents, { now = new Date(), days = WINDOW_DAYS } = {}) {
    const rows = new Map();
    const row = (name) => {
        const key = documentKey(name);
        if (!rows.has(key)) rows.set(key, { name: key, chunks: null, retrieved: 0, cited: 0, handedOff: 0, scores: [] });
        return rows.get(key);
    };
    for (const doc of documents || []) row(doc.doc_id).chunks = Number(doc.chunk_count) || 0;
    for (const turn of turnsInWindow(conversations, { now, days })) {
        const best = new Map();
        for (const source of turn.retrieved || []) {
            const key = documentKey(source.doc_id);
            if (!key) continue;
            best.set(key, Math.max(best.get(key) ?? 0, Number(source.score) || 0));
        }
        for (const [key, score] of best) {
            const entry = row(key);
            entry.retrieved += 1;
            entry.scores.push(score);
            if (turn.action === "escalate") entry.handedOff += 1;
        }
        for (const key of new Set((turn.cited_sources || []).map(documentKey).filter(Boolean))) row(key).cited += 1;
    }
    return [...rows.values()]
        .map(({ scores, ...rest }) => ({ ...rest, meanScore: mean(scores) }))
        .sort((a, b) => b.retrieved - a.retrieved || b.cited - a.cited || a.name.localeCompare(b.name));
}

const SCORE_BANDS = [
    { label: "Nothing retrieved", test: (s) => s === null },
    { label: "Below 0.70", test: (s) => s !== null && s < 0.7 },
    { label: "0.70 to 0.79", test: (s) => s >= 0.7 && s < 0.8 },
    { label: "0.80 to 0.89", test: (s) => s >= 0.8 && s < 0.9 },
    { label: "0.90 and up", test: (s) => s >= 0.9 },
];

/** Questions grouped by their best retrieval score, to help choose a similarity threshold. */
export function scoreBands(conversations, { now = new Date(), days = WINDOW_DAYS } = {}) {
    const turns = turnsInWindow(conversations, { now, days }).map((turn) => ({ ...turn, top: topScore(turn) }));
    return SCORE_BANDS.map(({ label, test }) => {
        const own = turns.filter((turn) => test(turn.top));
        const handedOff = own.filter((turn) => turn.action === "escalate").length;
        return { label, questions: own.length, handedOff, handoffRate: own.length ? handedOff / own.length : null };
    });
}

/** All tickets by status, split by why they were opened. */
export function ticketBreakdown(tickets) {
    return [
        ["pending_review", "Pending review"],
        ["flagged", "Flagged"],
        ["resolved", "Resolved"],
    ].map(([status, label]) => {
        const own = (tickets || []).filter((ticket) => ticket.status === status);
        const notInDocs = own.filter((t) => t.escalation_reason === "not_in_docs").length;
        const needsPerson = own.filter((t) => t.escalation_reason === "docs_require_human").length;
        return { status, label, total: own.length, notInDocs, needsPerson, other: own.length - notInDocs - needsPerson };
    });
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
            label: "Add your first file",
            help: "The assistant only answers from what you give it.",
            href: "/",
            done: documents ? documents.length > 0 : null,
        },
        {
            key: "origin",
            label: "Add your website address",
            help: "Lets the chat box on your site reach the assistant.",
            href: "/profile",
            done: tenant ? Array.isArray(origins) && origins.length > 0 : null,
        },
        {
            key: "recording",
            label: "Turn on saving conversations",
            help: "Optional. Shows you what visitors ask. Visitors are told.",
            href: "/profile",
            done: history ? history.recording_enabled === true : null,
        },
        {
            key: "conversation",
            label: "Get your first saved conversation",
            help: "Ask a question in the chat box on your website.",
            href: "/conversations",
            done: history ? (history.summary?.turns || 0) > 0 : null,
        },
    ];
}
