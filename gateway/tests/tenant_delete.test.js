// Protects: DELETE /api/tenants/:tenantId (business deletion): typed confirmation, tenant isolation, preset and mode blocks, full cascade over all six tenant collections, delete order, resumability after a mid-way failure, and session revocation.
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { createApp } = require("../src/server");
const {
    connectToDatabase,
    setDatabaseAdapter,
    resetDatabaseAdapter,
} = require("../src/db/mongo");
const { resetLoginRateLimiter } = require("../src/routes/auth");

const TENANT_COLLECTIONS = [
    "doc_vectors",
    "ticket_logs",
    "conversation_logs",
    "admin_sessions",
    "businesses",
    "admin_users",
];

// Matches the filter shapes the route and cascade use: equality, $in/$nin, $exists, $or, and
// "array contains value" (authorized_tenant_ids: "x" matches an array holding "x", as in MongoDB).
function matches(doc, query = {}) {
    return Object.entries(query).every(([key, cond]) => {
        if (key === "$or") return cond.some((sub) => matches(doc, sub));
        const value = doc[key];
        if (cond && typeof cond === "object" && !Array.isArray(cond)) {
            if ("$exists" in cond && (value !== undefined) !== Boolean(cond.$exists)) return false;
            if ("$in" in cond && !cond.$in.includes(value)) return false;
            if ("$nin" in cond && cond.$nin.includes(value)) return false;
            return true;
        }
        return Array.isArray(value) ? value.includes(cond) : value === cond;
    });
}

// In-memory database. `failures` maps "collection" to a function that throws on deleteMany, and
// `deleteLog` records the collection of every deleteMany in call order.
function buildMockDb(dbDocs, hooks) {
    return {
        databaseName: "tenant_delete_test_db",
        collection: (name) => {
            dbDocs[name] = dbDocs[name] || [];
            return {
                createIndex: async () => "ok",
                countDocuments: async (query = {}) => dbDocs[name].filter((d) => matches(d, query)).length,
                findOne: async (query = {}, options = {}) => {
                    const doc = dbDocs[name].find((d) => matches(d, query));
                    if (!doc) return null;
                    const copy = { ...doc };
                    for (const [key, flag] of Object.entries(options.projection || {})) {
                        if (flag === 0) delete copy[key];
                    }
                    return copy;
                },
                find: (query = {}) => {
                    const rows = dbDocs[name].filter((d) => matches(d, query));
                    const cursor = {
                        sort: () => cursor,
                        skip: () => cursor,
                        limit: () => cursor,
                        toArray: async () => rows.map((r) => ({ ...r })),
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
                deleteOne: async (filter) => {
                    const index = dbDocs[name].findIndex((d) => matches(d, filter));
                    if (index === -1) return { deletedCount: 0 };
                    dbDocs[name].splice(index, 1);
                    return { deletedCount: 1 };
                },
                deleteMany: async (filter) => {
                    hooks.deleteLog.push(name);
                    if (hooks.failures[name]) throw new Error(`simulated failure on ${name}`);
                    const before = dbDocs[name].length;
                    dbDocs[name] = dbDocs[name].filter((d) => !matches(d, filter));
                    return { deletedCount: before - dbDocs[name].length };
                },
            };
        },
    };
}

describe("DELETE /api/tenants/:tenantId", () => {
    let server;
    let baseUrl;
    let dbDocs;
    let hooks;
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
        const body = await res.json();
        return { cookie, tenantId: body.tenant.tenant_id, userId: body.user.user_id };
    }

    function del(tenantId, body, cookie, headers = {}) {
        return fetch(`${baseUrl}/api/tenants/${tenantId}`, {
            method: "DELETE",
            headers: {
                "Content-Type": "application/json",
                ...(cookie ? { Cookie: cookie } : {}),
                ...headers,
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    }

    // Gives a tenant one row in every tenant-scoped collection that signup does not already create.
    function seedTenantData(tenantId) {
        dbDocs.doc_vectors.push({ tenant_id: tenantId, doc_id: "FAQ", chunk_index: 0, text: "t", embedding: [0.1] });
        dbDocs.doc_vectors.push({ tenant_id: tenantId, doc_id: "FAQ", chunk_index: 1, text: "t2", embedding: [0.1] });
        dbDocs.ticket_logs.push({ tenant_id: tenantId, ticket_id: `T-${tenantId}` });
        dbDocs.conversation_logs.push({ tenant_id: tenantId, conversation_id: `c-${tenantId}` });
    }

    function countFor(collection, tenantId) {
        return dbDocs[collection].filter((d) => d.tenant_id === tenantId).length;
    }

    beforeEach(async () => {
        process.env.APP_MODE = "standard";
        process.env.MONGODB_DB_NAME = "tenant_delete_test_db";
        process.env.MONGODB_TRAINING_DB_NAME = "tenant_delete_training_db";
        resetLoginRateLimiter();
        dbDocs = {};
        for (const name of TENANT_COLLECTIONS) dbDocs[name] = [];
        hooks = { failures: {}, deleteLog: [] };
        setDatabaseAdapter(buildMockDb(dbDocs, hooks));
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

    test("deletes every collection for the tenant only, clears the cookie and ends the session", async () => {
        const alpha = await signup("alpha");
        const beta = await signup("beta");
        seedTenantData(alpha.tenantId);
        seedTenantData(beta.tenantId);

        const res = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.status, "deleted");
        assert.equal(body.tenant_id, alpha.tenantId);
        assert.deepEqual(body.deleted, {
            doc_vectors: 2,
            ticket_logs: 1,
            conversation_logs: 1,
            admin_sessions: 1,
            businesses: 1,
            admin_users: 1,
        });
        assert.match(res.headers.get("set-cookie") || "", /Max-Age=0/);

        for (const name of TENANT_COLLECTIONS) {
            assert.equal(countFor(name, alpha.tenantId), 0, `${name} should hold nothing for alpha`);
        }
        // The other tenant is completely untouched.
        assert.equal(countFor("doc_vectors", beta.tenantId), 2);
        assert.equal(countFor("ticket_logs", beta.tenantId), 1);
        assert.equal(countFor("conversation_logs", beta.tenantId), 1);
        assert.equal(countFor("businesses", beta.tenantId), 1);
        assert.equal(countFor("admin_users", beta.tenantId), 1);
        assert.equal(countFor("admin_sessions", beta.tenantId), 1);

        // The old cookie is dead, the other admin still works.
        const stale = await fetch(`${baseUrl}/api/auth/session`, { headers: { Cookie: alpha.cookie } });
        assert.equal(stale.status, 401);
        const other = await fetch(`${baseUrl}/api/auth/session`, { headers: { Cookie: beta.cookie } });
        assert.equal(other.status, 200);
    });

    test("requires the exact tenant id typed as confirmation; nothing is deleted otherwise", async () => {
        const alpha = await signup("alpha");
        seedTenantData(alpha.tenantId);
        const attempts = [
            undefined,
            {},
            { confirm_tenant_id: "" },
            { confirm_tenant_id: alpha.tenantId.toUpperCase() },
            { confirm_tenant_id: ` ${alpha.tenantId}` },
            { confirm_tenant_id: "some_other_shop" },
            { confirm_tenant_id: { $ne: null } },
            { confirm_tenant_id: [alpha.tenantId] },
        ];
        for (const body of attempts) {
            const res = await del(alpha.tenantId, body, alpha.cookie);
            assert.equal(res.status, 400, JSON.stringify(body));
            assert.equal((await res.json()).code, "confirmation_mismatch");
        }
        assert.equal(hooks.deleteLog.length, 0);
        assert.equal(countFor("businesses", alpha.tenantId), 1);
        assert.equal(countFor("doc_vectors", alpha.tenantId), 2);
    });

    test("needs a session, and an admin cannot delete another tenant", async () => {
        const alpha = await signup("alpha");
        const beta = await signup("beta");
        seedTenantData(beta.tenantId);

        const anonymous = await del(beta.tenantId, { confirm_tenant_id: beta.tenantId });
        assert.equal(anonymous.status, 401);

        const crossTenant = await del(beta.tenantId, { confirm_tenant_id: beta.tenantId }, alpha.cookie);
        assert.equal(crossTenant.status, 403);

        // A conflicting body tenant_id cannot redirect the delete either.
        const conflicting = await del(
            alpha.tenantId,
            { confirm_tenant_id: alpha.tenantId, tenant_id: beta.tenantId },
            alpha.cookie
        );
        assert.equal(conflicting.status, 403);

        assert.equal(hooks.deleteLog.length, 0);
        assert.equal(countFor("businesses", beta.tenantId), 1);
        assert.equal(countFor("businesses", alpha.tenantId), 1);
    });

    test("rejects cross-site browser requests (CSRF origin check)", async () => {
        const alpha = await signup("alpha");
        const res = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie, {
            Origin: "https://evil.example",
        });
        assert.equal(res.status, 403);
        assert.equal(hooks.deleteLog.length, 0);
    });

    test("preset tenants cannot be deleted", async () => {
        const alpha = await signup("alpha");
        dbDocs.businesses.push({ tenant_id: "harbor_view", name: "Harbor View" });
        const res = await del("harbor_view", { confirm_tenant_id: "harbor_view" }, alpha.cookie);
        assert.equal(res.status, 403);
        assert.equal(hooks.deleteLog.length, 0);
        assert.equal(countFor("businesses", "harbor_view"), 1);
    });

    test("is disabled in preset_training mode, even for a demo session", async () => {
        const alpha = await signup("alpha");
        process.env.APP_MODE = "preset_training";
        // A standard-mode cookie no longer works at all in this mode.
        const stale = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(stale.status, 401);

        // A real demo session reaches the route and is refused by the mode check.
        const demo = await fetch(`${baseUrl}/api/auth/demo-login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tenant_id: "harbor_view" }),
        });
        assert.equal(demo.status, 200);
        const demoCookie = (demo.headers.get("set-cookie") || "").split(";")[0];
        const res = await del("harbor_view", { confirm_tenant_id: "harbor_view" }, demoCookie);
        assert.equal(res.status, 403);
        assert.match((await res.json()).error, /preset_training/);
        assert.equal(hooks.deleteLog.length, 0);
        assert.equal(countFor("businesses", alpha.tenantId), 1);
    });

    test("removes every admin user and session of the tenant when there are several", async () => {
        const alpha = await signup("alpha");
        dbDocs.admin_users.push({ user_id: "usr_second", email: "second@delete.example", principal_type: "admin", tenant_id: alpha.tenantId });
        dbDocs.admin_sessions.push({
            session_id_hash: "second_session",
            user_id: "usr_second",
            tenant_id: alpha.tenantId,
            authorized_tenant_ids: [alpha.tenantId],
        });
        const beta = await signup("beta");

        const res = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.deleted.admin_users, 2);
        assert.equal(body.deleted.admin_sessions, 2);
        assert.equal(countFor("admin_users", alpha.tenantId), 0);
        assert.equal(dbDocs.admin_sessions.filter((s) => s.authorized_tenant_ids.includes(alpha.tenantId)).length, 0);
        assert.equal(countFor("admin_users", beta.tenantId), 1);
    });

    test("deletes the business row second to last and the admin users last", async () => {
        const alpha = await signup("alpha");
        seedTenantData(alpha.tenantId);
        const res = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(res.status, 200);
        assert.deepEqual(hooks.deleteLog, [
            "doc_vectors",
            "ticket_logs",
            "conversation_logs",
            "admin_sessions",
            "businesses",
            "admin_users",
        ]);
    });

    test("a failure before the business step leaves the business and its admin, and a retry finishes", async () => {
        const alpha = await signup("alpha");
        seedTenantData(alpha.tenantId);
        hooks.failures.ticket_logs = true;

        const failed = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(failed.status, 500);
        const failure = await failed.json();
        assert.equal(failure.code, "tenant_delete_incomplete");
        assert.equal(failure.failed_step, "ticket_logs");
        assert.deepEqual(failure.completed, { doc_vectors: 2 });
        // Nothing orphaned: the business row and the admin who can retry are still there.
        assert.equal(countFor("businesses", alpha.tenantId), 1);
        assert.equal(countFor("admin_users", alpha.tenantId), 1);
        assert.equal(countFor("doc_vectors", alpha.tenantId), 0);
        assert.equal(countFor("ticket_logs", alpha.tenantId), 1);
        // The session is still valid because sessions are removed after the data.
        const session = await fetch(`${baseUrl}/api/auth/session`, { headers: { Cookie: alpha.cookie } });
        assert.equal(session.status, 200);

        hooks.failures = {};
        const retry = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(retry.status, 200);
        for (const name of TENANT_COLLECTIONS) assert.equal(countFor(name, alpha.tenantId), 0, name);
    });

    test("a failure at the business step keeps the row and the admin so the owner can sign in and retry", async () => {
        const alpha = await signup("alpha");
        seedTenantData(alpha.tenantId);
        hooks.failures.businesses = true;

        const failed = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(failed.status, 500);
        assert.equal((await failed.json()).failed_step, "businesses");
        assert.equal(countFor("businesses", alpha.tenantId), 1);
        assert.equal(countFor("admin_users", alpha.tenantId), 1);
        assert.equal(countFor("admin_sessions", alpha.tenantId), 0);

        // Signing in again works and the retry completes.
        hooks.failures = {};
        const login = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "alpha@delete.example", password: "DeletePassword1!" }),
        });
        assert.equal(login.status, 200);
        const freshCookie = (login.headers.get("set-cookie") || "").split(";")[0];
        const retry = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, freshCookie);
        assert.equal(retry.status, 200);
        assert.equal(countFor("businesses", alpha.tenantId), 0);
    });

    test("a failure at the last step still leaves no business row and says so", async () => {
        const alpha = await signup("alpha");
        hooks.failures.admin_users = true;
        const failed = await del(alpha.tenantId, { confirm_tenant_id: alpha.tenantId }, alpha.cookie);
        assert.equal(failed.status, 500);
        const failure = await failed.json();
        assert.equal(failure.failed_step, "admin_users");
        assert.match(failure.error, /business was deleted/);
        assert.equal(countFor("businesses", alpha.tenantId), 0);
    });
});
