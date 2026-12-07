/**
 * Rules for the background upload queue. An item is { id, tenantId, file, name, docId, target,
 * overwrite, status, stage, error, chunks, retryable } with status "queued" | "uploading" | "done" |
 * "failed". Pure functions, no React or network. Used by: context/UploadContext and UploadPanel.
 */

// Mirror the gateway's limits (routes/documents.js, config/presets.js) so a bad file is reported at
// once instead of after waiting its turn. The gateway still validates every upload.
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const DOC_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,120}$/;

const isActive = (item) => item.status === "queued" || item.status === "uploading";

/** The doc_id the gateway will give a file: the replaced document's, else the name without extension. */
function docIdFor(name, target) {
    return (target || name.replace(/\.[^.]*$/, "")).trim().replace(/\.(md|json)$/i, "");
}

function rejectionReason(file, docId, taken) {
    if (!/\.(md|json)$/i.test(file.name)) return "That file type isn't supported. Use a .md or .json file.";
    if (file.size > MAX_FILE_BYTES) return "This file is larger than 10 MB.";
    if (!DOC_ID_PATTERN.test(docId) || docId.includes("..")) {
        return "Rename this file using only letters, numbers, spaces, dots, dashes and underscores.";
    }
    if (taken) return "Another file with this name is already waiting. Add this one after it finishes.";
    return "";
}

/**
 * Appends files to the queue and returns the new list. A file that cannot be uploaded is added as
 * "failed" and not retryable, so every chosen file is accounted for. A finished or failed entry for
 * the same document is dropped. `makeId()` returns a unique id.
 */
export function addFiles(items, files, { tenantId, target = "", overwrite = true, makeId }) {
    let next = [...items];
    for (const file of files) {
        const docId = docIdFor(file.name, target);
        const same = (item) => item.tenantId === tenantId && item.docId === docId;
        const reason = rejectionReason(file, docId, next.some((item) => same(item) && isActive(item)));
        if (!reason) next = next.filter((item) => !same(item) || isActive(item));
        next.push({
            id: makeId(),
            tenantId,
            file,
            name: file.name,
            docId,
            target,
            overwrite,
            status: reason ? "failed" : "queued",
            stage: "",
            error: reason,
            chunks: null,
            retryable: !reason,
        });
    }
    return next;
}

export function updateItem(items, id, changes) {
    return items.map((item) => (item.id === id ? { ...item, ...changes } : item));
}

export function nextQueued(items) {
    return items.find((item) => item.status === "queued") || null;
}

/** Puts failed uploads back in line: one by id, or every retryable one when no id is given. */
export function retryItems(items, id = null) {
    return items.map((item) =>
        item.status === "failed" && item.retryable && (id === null || item.id === id)
            ? { ...item, status: "queued", stage: "", error: "" }
            : item
    );
}

/** Removes one entry. The file being uploaded stays: the gateway already has it. */
export function removeItem(items, id) {
    return items.filter((item) => item.id !== id || item.status === "uploading");
}

export function clearFinished(items) {
    return items.filter((item) => item.status !== "done");
}

export function queueSummary(items) {
    const count = (status) => items.filter((item) => item.status === status).length;
    return {
        total: items.length,
        done: count("done"),
        failed: count("failed"),
        active: items.filter(isActive).length,
        retryable: items.filter((item) => item.status === "failed" && item.retryable).length,
    };
}

/** A readable reason for a failed upload. fetch() throws a TypeError when the gateway is unreachable. */
export function uploadErrorMessage(error) {
    if (error?.name === "TypeError") return "Couldn't reach the gateway. Check that it's running, then retry.";
    return error?.message || "The upload failed. Please try again.";
}
