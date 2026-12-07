// Protects: DELETE of a document, a conversation and a ticket: only the signed-in tenant's records are removed, other tenants' ids give 403/404 and change nothing, and demo logins or anonymous callers cannot delete.
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { createApp } = require("../src/server");
const { connectToDatabase, setDatabaseAdapter, resetDatabaseAdapter } = require("../src/db/mongo");
const { resetLoginRateLimiter } = require("../src/routes/auth");
const { authorizeDelete } = require("../src/middleware/deleteAccess");

const matches = (doc, query = {}) => Object.entries(query).every(([key, value]) => doc[key] === value);

function buildMockDb(dbDocs) {
    return {
        databaseName: "record_delete_test_db",
        collection: (name) => {
            dbDocs[name] = dbDocs[name] || [];
            const remove = (filter, many) => {
                let deletedCount = 0;
                dbDocs[name] = dbDocs[name].filter((doc) => {
                    const hit = matches(doc, filter) && (many || deletedCount === 0);
                    if (hit) deletedCount += 1;
                    return !hit;
                });
                return { deletedCount };
            };
            return {
                createIndex: async () => "ok",
                countDocuments: async () => dbDocs[name].length,
                findOne: async (query = {}) => {
                    const doc = dbDocs[name].find((d) => matches(d, query));
                    return doc ? { ...doc } : null;
                },
                insertOne: async (doc) => {
                    const copy = { ...doc, _id: `id_${Math.random()}` };
                    dbDocs[name].push(copy);
                    return { insertedId: copy._id };
                },
                updateOne: async () => ({ modifiedCount: 1 }),
                updateMany: async () => ({ modifiedCount: 0 }),
                deleteOne: async (filter) => remove(filter, false),
                deleteMany: async (filter) => remove(filter, true),
            };
        },
    };
}

describe("deleting single records", () => {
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
                email: `${label}@delete.example`,
                password: "DeletePassword1!",
                business_name: `Shop ${label}`,
                industry: "Retail",
                contact_email: `support-${label}@delete.example`,
            }),
        });
        assert.equal(res.status, 201);
        const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
        const tenantId = dbDocs.businesses[dbDocs.businesses.length - 1].tenant_id;
        return { cookie, tenantId };
    }

    const send = (path, cookie) =>
        fetch(`${baseUrl}${path}`, {
            method: "DELETE",
            headers: { "X-Requested-With": "XMLHttpRequest", ...(cookie ? { Cookie: cookie } : {}) },
        });

    // The same ids for both tenants, so a missing tenant filter would show up.
    function seed(tenantId) {
        const rows = (name, ...docs) => {
            dbDocs[name] = [...(dbDocs[name] || []), ...docs.map((d) => ({ tenant_id: tenantId, ...d }))];
        };
        rows("doc_vectors", { doc_id: "FAQ", chunk_index: 0 }, { doc_id: "FAQ", chunk_index: 1 }, { doc_id: "CARE" });
        rows("conversation_logs", { conversation_id: "CONV-A" }, { conversation_id: "CONV-A" }, { conversation_id: "CONV-B" });
        rows("ticket_logs", { ticket_id: "TKT-1" }, { ticket_id: "TKT-2" });
    }

    const count = (name, tenantId) => (dbDocs[name] || []).filter((d) => d.tenant_id === tenantId).length;

    beforeEach(async () => {
        process.env.APP_MODE = "standard";
        delete process.env.MONGODB_COLLECTION_NAME;
        resetLoginRateLimiter();
        dbDocs = {};
        setDatabaseAdapter(buildMockDb(dbDocs));
        await connectToDatabase();
        server = createApp().listen(0);
        await new Promise((resolve) => server.once("listening", resolve));
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    afterEach(async () => {
        await new Promise((resolve) => server.close(resolve));
        resetDatabaseAdapter();
        process.env = { ...savedEnv };
    });

    test("each route removes only the chosen record of the signed-in tenant", async () => {
        const a = await signup("a");
        const b = await signup("b");
        seed(a.tenantId);
        seed(b.tenantId);

        let res = await send(`/api/tenants/${a.tenantId}/documents/FAQ`, a.cookie);
        assert.equal(res.status, 200);
        assert.equal((await res.json()).deleted_chunks, 2);
        res = await send(`/api/tenants/${a.tenantId}/conversations/CONV-A`, a.cookie);
        assert.equal((await res.json()).deleted_turns, 2);
        res = await send("/api/tickets/TKT-1", a.cookie);
        assert.equal(res.status, 200);

        assert.deepEqual(
            ["doc_vectors", "conversation_logs", "ticket_logs"].map((name) => count(name, a.tenantId)),
            [1, 1, 1]
        );
        assert.deepEqual(
            ["doc_vectors", "conversation_logs", "ticket_logs"].map((name) => count(name, b.tenantId)),
            [3, 3, 2]
        );

        for (const path of [
            `/api/tenants/${a.tenantId}/documents/FAQ`,
            `/api/tenants/${a.tenantId}/conversations/CONV-A`,
            "/api/tickets/TKT-1",
        ]) {
            assert.equal((await send(path, a.cookie)).status, 404, path);
        }
    });

    test("one chunk can be removed without touching the rest of its document", async () => {
        const a = await signup("e");
        const b = await signup("f");
        seed(a.tenantId);
        seed(b.tenantId);

        const res = await send(`/api/tenants/${a.tenantId}/chunks/FAQ/1`, a.cookie);
        assert.equal(res.status, 200);
        const faq = (tenantId) =>
            dbDocs.doc_vectors.filter((d) => d.tenant_id === tenantId && d.doc_id === "FAQ").map((d) => d.chunk_index);
        assert.deepEqual(faq(a.tenantId), [0]);
        assert.deepEqual(faq(b.tenantId), [0, 1]);

        assert.equal((await send(`/api/tenants/${a.tenantId}/chunks/FAQ/1`, a.cookie)).status, 404);
        assert.equal((await send(`/api/tenants/${a.tenantId}/chunks/FAQ/abc`, a.cookie)).status, 400);
        assert.equal((await send(`/api/tenants/${b.tenantId}/chunks/FAQ/0`, a.cookie)).status, 403);
        assert.deepEqual(faq(b.tenantId), [0, 1]);
    });

    test("another tenant and anonymous callers are refused and nothing changes", async () => {
        const a = await signup("c");
        const b = await signup("d");
        seed(b.tenantId);

        assert.equal((await send(`/api/tenants/${b.tenantId}/documents/FAQ`, a.cookie)).status, 403);
        assert.equal((await send(`/api/tenants/${b.tenantId}/conversations/CONV-A`, a.cookie)).status, 403);
        assert.equal((await send("/api/tickets/TKT-1", a.cookie)).status, 404);
        assert.equal((await send("/api/tickets/TKT-1")).status, 401);
        assert.deepEqual(
            ["doc_vectors", "conversation_logs", "ticket_logs"].map((name) => count(name, b.tenantId)),
            [3, 3, 2]
        );
    });

    test("a demo login may not delete", () => {
        let status = 0;
        const res = {
            status(code) {
                status = code;
                return this;
            },
            json() {},
        };
        const req = {
            params: {},
            query: {},
            body: {},
            headers: {},
            auth: { principalType: "demo_preset", tenantId: "t", authorizedTenantIds: ["t"] },
        };
        assert.equal(authorizeDelete(req, res), null);
        assert.equal(status, 403);
    });
});
