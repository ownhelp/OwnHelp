import { test } from "node:test";
import assert from "node:assert/strict";
import { describeVectorIndex } from "../src/lib/health.mjs";
import { assistantStatus, navItems, resolveView } from "../src/lib/view.mjs";

test("only an explicit simple choice changes the layout", () => {
    assert.equal(resolveView({ dashboard_view: "simple" }), "simple");
    for (const tenant of [null, {}, { dashboard_view: "detailed" }, { dashboard_view: "Simple" }]) {
        assert.equal(resolveView(tenant), "detailed");
    }
});

test("both layouts reach the same pages under different names; only detailed adds analytics", () => {
    assert.deepEqual(
        navItems("simple").map((item) => item.href),
        navItems("detailed").map((item) => item.href).filter((href) => href !== "/analytics")
    );
    assert.equal(navItems("simple")[3].name, "Settings");
    assert.deepEqual(navItems("anything"), navItems("detailed"));
});

test("health becomes one plain status", () => {
    const status = (health, unreachable = false) =>
        assistantStatus({ health, indexStatus: describeVectorIndex(health), unreachable }).label;
    assert.equal(status({ vector_index_state: "ready", ollama_ready: true }), "Assistant ready");
    assert.equal(status({ vector_index_state: "building", ollama_ready: true }), "Assistant is starting...");
    assert.equal(status({ vector_index_state: "ready", ollama_ready: false }), "Assistant is starting...");
    assert.equal(status({ vector_index_state: "failed" }), "Assistant needs attention");
    assert.equal(status(null), "Checking your assistant...");
    assert.equal(status(null, true), "Can't reach your assistant");
});
