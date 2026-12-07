import test from "node:test";
import assert from "node:assert/strict";
import {
    addFiles,
    clearFinished,
    nextQueued,
    queueSummary,
    removeItem,
    retryItems,
    updateItem,
    uploadErrorMessage,
} from "../src/lib/uploadQueue.mjs";

let ids = 0;
const options = { tenantId: "acme", makeId: () => (ids += 1) };
const file = (name, size = 10) => ({ name, size });

test("queues every good file and fails bad ones without blocking the rest", () => {
    const items = addFiles(
        [],
        [file("a.md"), file("b.pdf"), file("big.md", 11 * 1024 * 1024), file("(c).md"), file("d.json")],
        options
    );
    assert.deepEqual(
        items.map((item) => item.status),
        ["queued", "failed", "failed", "failed", "queued"]
    );
    assert.equal(queueSummary(items).retryable, 0);
    assert.equal(nextQueued(items).name, "a.md");
});

test("rejects a second file for a document that is still waiting", () => {
    const items = addFiles([], [file("faq.md"), file("faq.json")], options);
    assert.equal(items[1].status, "failed");
    assert.match(items[1].error, /already waiting/);
});

test("a finished entry is replaced when the same document is added again", () => {
    let items = addFiles([], [file("faq.md")], options);
    items = updateItem(items, items[0].id, { status: "done" });
    items = addFiles(items, [file("faq.md")], options);
    assert.equal(items.length, 1);
    assert.equal(items[0].status, "queued");
});

test("a replacement keeps the replaced document's id", () => {
    const [item] = addFiles([], [file("new version.md")], { ...options, target: "returns" });
    assert.equal(item.docId, "returns");
});

test("retry, remove and clear", () => {
    let items = addFiles([], [file("a.md"), file("b.md"), file("c.md")], options);
    const [a, b] = items;
    items = updateItem(items, a.id, { status: "uploading" });
    items = updateItem(items, b.id, { status: "failed", error: "boom" });
    assert.equal(removeItem(items, a.id).length, 3);
    assert.equal(removeItem(items, b.id).length, 2);
    assert.equal(retryItems(items, b.id)[1].status, "queued");
    assert.equal(retryItems(items)[1].error, "");
    items = updateItem(items, a.id, { status: "done" });
    assert.equal(clearFinished(items).length, 2);
});

test("explains an unreachable gateway", () => {
    assert.match(uploadErrorMessage(new TypeError("Failed to fetch")), /reach the gateway/);
    assert.equal(uploadErrorMessage(new Error("Invalid doc_id format.")), "Invalid doc_id format.");
});
