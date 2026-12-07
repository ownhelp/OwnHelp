/**
 * Wording rules for the simple "Your files" page, from the existing documents endpoint. Pure
 * functions, no React or network.
 */

import { formatLocalDateTime } from "./dateTime.mjs";
import { friendlyFileName } from "./simpleTickets.mjs";

/** One row per file, most recently updated first. `updated` is "" when no date was stored. */
export function fileRows(documents) {
    return (documents || [])
        .filter((doc) => doc?.doc_id)
        .map((doc) => ({
            docId: doc.doc_id,
            name: friendlyFileName(doc.doc_id),
            time: Date.parse(doc.created_at) || 0,
            updated: formatLocalDateTime(doc.created_at, { fallback: "" }).slice(0, 10),
        }))
        .sort((a, b) => b.time - a.time || a.name.localeCompare(b.name));
}

/** Removes Markdown marks so a file reads as ordinary text. Data (.json) files are left as they are. */
export function readableText(rawText, format) {
    const text = String(rawText || "");
    if (format === "json") return text;
    return text
        .replace(/^#{1,6}[ \t]+/gm, "")
        .replace(/\*\*([^*\n]+)\*\*/g, "$1")
        .replace(/\[([^\]\n]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)/g, "$1 ($2)");
}
