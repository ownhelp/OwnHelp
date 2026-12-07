import { test } from "node:test";
import assert from "node:assert/strict";
import { fileRows, readableText } from "../src/lib/simpleDocuments.mjs";

test("files list newest first, by friendly name, with a date only when one was stored", () => {
    const rows = fileRows([
        { doc_id: "OLD_POLICY", created_at: "2026-01-05T12:00:00Z", chunk_count: 3 },
        { doc_id: "undated" },
        { doc_id: "CARE_GUIDE", created_at: "2026-11-20T12:00:00Z" },
    ]);
    assert.deepEqual(rows.map((r) => r.name), ["Care guide", "Old policy", "Undated"]);
    assert.equal(rows[0].updated, "2026-11-20");
    assert.equal(rows[2].updated, "");
    assert.equal("chunk_count" in rows[0], false);
    assert.deepEqual(fileRows(null), []);
});

test("markdown marks are removed but the wording and brackets are kept", () => {
    assert.equal(
        readableText("## Returns\n\n**30 days** [see policy](https://a.example/r) [email]", "md"),
        "Returns\n\n30 days see policy (https://a.example/r) [email]"
    );
    assert.equal(readableText('{"a": "**b**"}', "json"), '{"a": "**b**"}');
});
