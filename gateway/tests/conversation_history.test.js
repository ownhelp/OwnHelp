// Protects: GET /api/tenants/:tenantId/conversations (conversation history page): tenant isolation, the recording flag for the empty state, grouping and summary matching the CLI export, newest-first order, the turn limit and truncation flag.
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { createApp } = require("../src/server");
const {
    connectToDatabase,
    setDatabaseAdapter,
    resetDatabaseAdapter,
} = require("../src/db/mongo");
const { resetLoginRateLimiter } = require("../src/routes/auth");
const { groupConversations, summarizeTurns } = require("../src/chat/conversationView");

function matches(doc, query = {}) {
    return Object.entries(query).every(([key, cond]) => doc[key] === cond);
}

// In-memory database: signup/session support plus find().sort().limit() on any collection.
function buildMockDb(dbDocs) {
    return {
        databaseName: "conversation_history_test_db",
        collection: (name) => {
            dbDocs[name] = dbDocs[name] || [];
            return {
                createIndex: async () => "ok",
                countDocuments: async () => dbDocs[name].length,
                findOne: async (query = {}, options = {}) => {
                    const doc = dbDocs[name].find((d) => matches(d, query));
                    if (!doc) return null;
                    const copy = { ...doc };
                    for (const [key, flag] of Object.entries(options.projection || {})) {
                        if (flag === 0) delete copy[key];
                    }
                    return copy;
                },
                find: (query = {}, options = {}) => {
                    let rows = dbDocs[name].filter((d) => matches(d, query)).map((d) => ({ ...d }));
                    for (const [key, flag] of Object.entries(options.projection || {})) {
                        if (flag === 0) rows.forEach((r) => delete r[key]);
                    }
                    const cursor = {
                        sort: (spec) => {
                            const [[field, dir]] = Object.entries(spec);
                            rows = rows.sort((a, b) => String(a[field]).localeCompare(String(b[field])) * dir);
                            return cursor;
                        },
                        skip: () => cursor,
                        limit: (n) => {
                            rows = rows.slice(0, n);
                            return cursor;
                        },
                        toArray: async () => rows,
                    };
                    return cursor;
                },
                insertOne: async (doc) => {
                    const copy = { ...doc, _id: `id_${Math.random()}` };
                    dbDocs[name].push(copy);
                    return { insertedId: copy._id };
                },
                updateOne: async (filter, update) => {
                    const doc = dbDocs[name].find((d) => matches(d, filter));
                    if (!doc) return { modifiedCount: 0 };
                    if (update.$set) Object.assign(doc, update.$set);
                    return { modifiedCount: 1 };
                },
                updateMany: async () => ({ modifiedCount: 0 }),
                deleteOne: async () => ({ deletedCount: 0 }),
            };
        },
    };
}

function turn(tenantId, conversationId, minute, extra = {}) {
    return {
        tenant_id: tenantId,
        conversation_id: conversationId,
        created_at: `2026-11-20T10:${String(minute).padStart(2, "0")}:00.000Z`,
        question: `question ${conversationId} ${minute}`,
        answer: `answer ${minute}`,
        action: "answer",
        confidence: 0.8,
        cited_sources: ["FAQ"],
        retrieved: [{ doc_id: "FAQ", section: "A", score: 0.9 }],
        latency_ms: 1000,
        ...extra,
    };
}

describe("conversation history helpers", () => {
    test("grouping and summary use the same field names as the CLI export", () => {
        const turns = [
            turn("t", "CONV-B", 5, { action: "escalate", confidence: 0.4, latency_ms: 3000, retrieved: [] }),
            turn("t", "CONV-A", 1),
            turn("t", "CONV-A", 2, { confidence: 0.6, latency_ms: 2000 }),
        ];
        const conversations = groupConversations(turns);
        assert.deepEqual(conversations.map((c) => c.conversation_id), ["CONV-A", "CONV-B"]);
        assert.equal(conversations[0].turn_count, 2);
        assert.equal(conversations[0].escalated, false);
        assert.equal(conversations[1].escalated, true);
        assert.deepEqual(conversations[0].turns.map((t) => t.answer), ["answer 1", "answer 2"]);
        assert.deepEqual(groupConversations(turns, { newestFirst: true }).map((c) => c.conversation_id), ["CONV-B", "CONV-A"]);

        const summary = summarizeTurns(turns);
        assert.deepEqual(Object.keys(summary).sort(), [
            "answered", "conversations", "escalated", "escalation_rate", "first_turn_at", "last_turn_at",
            "mean_confidence", "median_latency_ms", "turns", "turns_with_no_retrieved_documents",
        ]);
        assert.equal(summary.turns, 3);
        assert.equal(summary.conversations, 2);
        assert.equal(summary.escalated, 1);
        assert.equal(summary.escalation_rate, 0.3333);
        assert.equal(summary.turns_with_no_retrieved_documents, 1);
        assert.equal(summary.mean_confidence, 0.6);
        assert.equal(summary.median_latency_ms, 2000);
        assert.equal(summary.first_turn_at, "2026-11-20T10:01:00.000Z");
    });

    test("an empty list gives null rates instead of failing", () => {
        const summary = summarizeTurns([]);
        assert.equal(summary.turns, 0);
        assert.equal(summary.escalation_rate, null);
        assert.equal(summary.mean_confidence, null);
        assert.equal(summary.first_turn_at, null);
        assert.deepEqual(groupConversations([]), []);
    });
});

describe("GET /api/tenants/:tenantId/conversations", () => {
    let server;
    let baseUrl;
    let dbDocs;
    const savedEnv = { ...process.env };

    async function signup(label) {
        const res = await fetch(`${baseUrl}/api/auth/signup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                admin_name: `Admin ${label}`,
                email: `${label}@history.example`,
                password: "HistoryPassword1!",
                business_name: `Shop ${label}`,
                industry: "Retail",
                contact_email: `support-${label}@history.example`,
            }),
        });
        assert.equal(res.status, 201);
        const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
        return { cookie, tenantId: (await res.json()).tenant.tenant_id };
    }

    function get(tenantId, cookie, query = "") {
        return fetch(`${baseUrl}/api/tenants/${tenantId}/conversations${query}`, {
            headers: cookie ? { Cookie: cookie } : {},
        });
    }

    beforeEach(async () => {
        process.env.APP_MODE = "standard";
        process.env.MONGODB_DB_NAME = "conversation_history_test_db";
        process.env.MONGODB_TRAINING_DB_NAME = "conversation_history_training_db";
        resetLoginRateLimiter();
        dbDocs = {};
        setDatabaseAdapter(buildMockDb(dbDocs));
        await connectToDatabase(process.env);
        const app = createApp();
        await new Promise((resolve) => {
            server = app.listen(0, "127.0.0.1", () => {
                baseUrl = `http://127.0.0.1:${server.address().port}`;
                resolve();
            });
        });
    });

    afterEach(async () => {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
            server = null;
        }
        resetDatabaseAdapter();
        resetLoginRateLimiter();
        process.env = { ...savedEnv };
    });

    test("a new business with recording off gets an empty list and recording_enabled false", async () => {
        const alpha = await signup("alpha");
        const res = await get(alpha.tenantId, alpha.cookie);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.recording_enabled, false);
        assert.equal(body.truncated, false);
        assert.deepEqual(body.conversations, []);
        assert.equal(body.summary.turns, 0);
    });

    test("reports recording_enabled true once the business opted in, even before any chat", async () => {
        const alpha = await signup("alpha");
        dbDocs.businesses.find((b) => b.tenant_id === alpha.tenantId).record_conversations = true;
        const body = await (await get(alpha.tenantId, alpha.cookie)).json();
        assert.equal(body.recording_enabled, true);
        assert.deepEqual(body.conversations, []);
    });

    test("returns only the session tenant's conversations, grouped, newest first", async () => {
        const alpha = await signup("alpha");
        const beta = await signup("beta");
        dbDocs.conversation_logs = [
            turn(alpha.tenantId, "CONV-A1", 1),
            turn(alpha.tenantId, "CONV-A1", 2),
            turn(alpha.tenantId, "CONV-A2", 10, { action: "escalate" }),
            turn(beta.tenantId, "CONV-B1", 3, { question: "beta secret question" }),
        ];
        const res = await get(alpha.tenantId, alpha.cookie);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.deepEqual(body.conversations.map((c) => c.conversation_id), ["CONV-A2", "CONV-A1"]);
        assert.equal(body.conversations[1].turn_count, 2);
        assert.equal(body.conversations[0].escalated, true);
        assert.equal(body.summary.turns, 3);
        assert.ok(!JSON.stringify(body).includes("beta secret question"));
        assert.ok(body.conversations.every((c) => c.turns.every((t) => t.tenant_id === alpha.tenantId)));
        assert.ok(body.conversations.every((c) => c.turns.every((t) => t._id === undefined)));
    });

    test("needs a session and refuses another tenant's id", async () => {
        const alpha = await signup("alpha");
        const beta = await signup("beta");
        dbDocs.conversation_logs = [turn(beta.tenantId, "CONV-B1", 3)];
        assert.equal((await get(beta.tenantId, null)).status, 401);
        const cross = await get(beta.tenantId, alpha.cookie);
        assert.equal(cross.status, 403);
        assert.ok(!(await cross.text()).includes("CONV-B1"));
        // A conflicting query selector cannot redirect the read either.
        const conflicting = await get(alpha.tenantId, alpha.cookie, `?tenant_id=${beta.tenantId}`);
        assert.equal(conflicting.status, 403);
    });

    test("limit keeps the newest turns and flags truncation; bad limits are rejected", async () => {
        const alpha = await signup("alpha");
        dbDocs.conversation_logs = [1, 2, 3, 4, 5].map((m) => turn(alpha.tenantId, `CONV-${m}`, m));
        const body = await (await get(alpha.tenantId, alpha.cookie, "?limit=3")).json();
        assert.equal(body.truncated, true);
        assert.deepEqual(body.conversations.map((c) => c.conversation_id), ["CONV-5", "CONV-4", "CONV-3"]);

        const exact = await (await get(alpha.tenantId, alpha.cookie, "?limit=5")).json();
        assert.equal(exact.truncated, false);

        for (const bad of ["0", "-1", "abc", "2.5"]) {
            assert.equal((await get(alpha.tenantId, alpha.cookie, `?limit=${bad}`)).status, 400, bad);
        }
    });
});
