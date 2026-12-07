import { test } from "node:test";
import assert from "node:assert/strict";
import { CHUNK_COLUMN_MINIMUMS, CHUNK_COLUMN_WIDTHS, resizeColumns } from "../src/lib/columnWidths.mjs";

const total = (widths) => widths.reduce((sum, width) => sum + width, 0);

test("defaults fill exactly the table and respect their minimums", () => {
    assert.equal(total(CHUNK_COLUMN_WIDTHS), 100);
    CHUNK_COLUMN_WIDTHS.forEach((width, i) => assert.ok(width >= CHUNK_COLUMN_MINIMUMS[i], `column ${i}`));
});

test("a drag moves width between neighbours without changing the total", () => {
    const wider = resizeColumns(CHUNK_COLUMN_WIDTHS, 2, 5);
    assert.deepEqual([wider[2], wider[3]], [22, 20]);
    assert.equal(total(wider), 100);
});

test("dragging far stops at either column's minimum", () => {
    for (const delta of [1000, -1000]) {
        for (let index = 0; index < CHUNK_COLUMN_WIDTHS.length - 1; index += 1) {
            const next = resizeColumns(CHUNK_COLUMN_WIDTHS, index, delta);
            assert.equal(total(next), 100);
            next.forEach((width, i) => assert.ok(width >= CHUNK_COLUMN_MINIMUMS[i], `column ${i}`));
        }
    }
});

test("the last column has no divider after it", () => {
    assert.equal(resizeColumns(CHUNK_COLUMN_WIDTHS, 6, 5), CHUNK_COLUMN_WIDTHS);
});
