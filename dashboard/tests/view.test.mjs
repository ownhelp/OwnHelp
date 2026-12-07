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

test("both layouts share pages under different names; files is simple only, analytics detailed only", () => {
    const hrefs = (view) => navItems(view).map((item) => item.href);
    assert.deepEqual(
        hrefs("simple").filter((href) => href !== "/documents"),
        hrefs("detailed").filter((href) => href !== "/analytics")
    );
    assert.equal(hrefs("detailed").includes("/documents"), false);
    assert.equal(navItems("simple").find((item) => item.href === "/documents").name, "Your files");
    assert.equal(navItems("simple").find((item) => item.href === "/profile").name, "Settings");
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
