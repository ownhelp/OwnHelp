// Protects: businesses.dashboard_view is stored from signup and the config PUT only when it is "simple" or "detailed", and stays absent for a business that never chose.
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { createApp } = require("../src/server");
const { connectToDatabase, setDatabaseAdapter, resetDatabaseAdapter } = require("../src/db/mongo");
const { resetLoginRateLimiter } = require("../src/routes/auth");

function matches(doc, query = {}) {
    return Object.entries(query).every(([key, cond]) => doc[key] === cond);
}

// Just enough of a database for signup, the session check and the config update.
function buildMockDb(dbDocs) {
    return {
        databaseName: "dashboard_view_test_db",
        collection: (name) => {
            dbDocs[name] = dbDocs[name] || [];
            const find = (query) => dbDocs[name].find((d) => matches(d, query));
            return {
                createIndex: async () => "ok",
                countDocuments: async () => dbDocs[name].length,
                findOne: async (query = {}) => (find(query) ? { ...find(query) } : null),
                insertOne: async (doc) => {
                    dbDocs[name].push({ ...doc });
                    return { insertedId: "id" };
                },
                updateOne: async (query, update) => {
                    const doc = find(query);
                    if (doc && update.$set) Object.assign(doc, update.$set);
                    return { modifiedCount: doc ? 1 : 0 };
                },
                updateMany: async () => ({ modifiedCount: 0 }),
                deleteOne: async () => ({ deletedCount: 0 }),
                findOneAndUpdate: async (query, update) => {
                    const doc = find(query);
                    if (!doc) return null;
                    Object.assign(doc, update.$set);
                    return { ...doc };
                },
            };
        },
    };
}

describe("dashboard view preference", () => {
    let server;
    let baseUrl;
    let dbDocs;
    const savedEnv = { ...process.env };

    beforeEach(async () => {
        process.env.APP_MODE = "standard";
        resetLoginRateLimiter();
        dbDocs = {};
        setDatabaseAdapter(buildMockDb(dbDocs));
        await connectToDatabase();
        await new Promise((resolve) => {
            server = createApp().listen(0, resolve);
        });
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    afterEach(async () => {
        await new Promise((resolve) => server.close(resolve));
        resetDatabaseAdapter();
        process.env = { ...savedEnv };
    });

    function signup(extra = {}) {
        return fetch(`${baseUrl}/api/auth/signup`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                admin_name: "Pat Owner",
                email: "pat@example.com",
                password: "StrongPassword123!",
                business_name: "Pat Pottery",
                industry: "Ceramics",
                contact_email: "help@example.com",
                ...extra,
            }),
        });
    }

    const put = (cookie, body) =>
        fetch(`${baseUrl}/api/tenants/pat_pottery/config`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", Cookie: cookie },
            body: JSON.stringify(body),
        });

    test("signup stores the chosen view and returns it", async () => {
        const response = await signup({ dashboard_view: "simple" });
        assert.equal(response.status, 201);
        assert.equal((await response.json()).tenant.dashboard_view, "simple");
        assert.equal(dbDocs.businesses[0].dashboard_view, "simple");
    });

    test("signup without a choice stores no field; an unknown value is refused before any write", async () => {
        assert.equal((await signup({ dashboard_view: "fancy" })).status, 400);
        assert.equal((dbDocs.businesses || []).length, 0);
        assert.equal((await signup()).status, 201);
        assert.equal("dashboard_view" in dbDocs.businesses[0], false);
    });

    test("the config update switches the view alone and rejects other values", async () => {
        const created = await signup();
        const cookie = created.headers.get("set-cookie").split(";")[0];

        const updated = await put(cookie, { dashboard_view: "simple" });
        assert.equal(updated.status, 200);
        assert.equal((await updated.json()).dashboard_view, "simple");
        assert.equal(dbDocs.businesses[0].name, "Pat Pottery");

        assert.equal((await put(cookie, { dashboard_view: "" })).status, 400);
        assert.equal(dbDocs.businesses[0].dashboard_view, "simple");
    });
});
