/**
 * Column widths for a resizable table, as percentages that always add up to 100, so dragging can
 * never push the table wider than its box. Used by the Vector Chunk Explorer. Pure functions.
 */

// Order: index, doc_id, section, snippet, chars, tokens, actions.
export const CHUNK_COLUMN_WIDTHS = [7, 17, 17, 25, 7, 11, 16];
export const CHUNK_COLUMN_MINIMUMS = [6, 8, 8, 8, 6, 10, 16];

/**
 * Moves the divider after column `index` by `delta` percent: that column grows and its right-hand
 * neighbour shrinks by the same amount (or the reverse), never below either minimum.
 */
export function resizeColumns(widths, index, delta, minimums = CHUNK_COLUMN_MINIMUMS) {
    if (index < 0 || index >= widths.length - 1 || !Number.isFinite(delta)) return widths;
    const lowest = Math.min(0, minimums[index] - widths[index]);
    const highest = Math.max(0, widths[index + 1] - minimums[index + 1]);
    const step = Math.min(highest, Math.max(lowest, delta));
    const next = [...widths];
    next[index] += step;
    next[index + 1] -= step;
    return next;
}
