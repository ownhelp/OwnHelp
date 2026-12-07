// Visitor session ids, one per tenant. The id is not a credential: it only lets the gateway
// group a visitor's messages into one conversation. It is kept in localStorage so a reload
// continues the conversation, and mirrored in memory so blocked storage (private windows,
// disabled cookies) still gives a stable id for the page's lifetime.
const memoryStore = new Map();

function generateId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function defaultStorage() {
    // Merely reading `localStorage` can throw (e.g. sandboxed iframes), hence the try/catch.
    try {
        return typeof localStorage !== "undefined" ? localStorage : null;
    } catch {
        return null;
    }
}

// Which build this is: "gateway" for the <script> embed, "npm" for the React package (set by the
// Vite `define` in vite.config.js; unbuilt code such as the unit tests counts as "npm"). Each build
// keeps its own stored id and tags it with this suffix, so a React widget and a script embed for
// the same tenant on one page never share a conversation, and the gateway can tell them apart.
const WIDGET_SOURCE = typeof __WIDGET_SOURCE__ !== "undefined" ? __WIDGET_SOURCE__ : "npm";

function storageKey(tenantId, source) {
    return `support_widget_session:${tenantId}:${source}`;
}

function generateSessionId(source) {
    return `${generateId()}-${source}`;
}

/**
 * Returns a stable per-tenant visitor session id. Uses localStorage when it is
 * available and falls back to in-memory storage (private windows, blocked storage).
 *
 * @param {string} tenantId Tenant the session belongs to.
 * @param {Pick<Storage, "getItem"|"setItem">|null} [storage] Storage to use (default: localStorage).
 * @param {string} [source] Build tag; defaults to this build's (tests pass it explicitly).
 * @returns {string} The session id, e.g. `<uuid>-npm` or `<uuid>-gateway`.
 */
export function getSessionId(tenantId, storage = defaultStorage(), source = WIDGET_SOURCE) {
    const key = storageKey(tenantId, source);
    if (memoryStore.has(key)) return memoryStore.get(key);
    try {
        const existing = storage ? storage.getItem(key) : null;
        if (existing) {
            memoryStore.set(key, existing);
            return existing;
        }
    } catch {
        // fall through to memory
    }
    if (memoryStore.has(key)) {
        return memoryStore.get(key);
    }
    const id = generateSessionId(source);
    memoryStore.set(key, id);
    try {
        if (storage) {
            storage.setItem(key, id);
        }
    } catch {
        // memory copy is enough
    }
    return id;
}

/** Test helper: clears the in-memory fallback. */
export function resetSessionMemory() {
    memoryStore.clear();
}

/**
 * Starts and persists a fresh conversation id for the tenant ("New chat"); existing server
 * history is untouched.
 *
 * @param {string} tenantId Tenant the session belongs to.
 * @param {Pick<Storage, "getItem"|"setItem">|null} [storage] Storage to use (default: localStorage).
 * @param {string} [source] Build tag; defaults to this build's (tests pass it explicitly).
 * @returns {string} The new session id.
 */
export function newSessionId(tenantId, storage = defaultStorage(), source = WIDGET_SOURCE) {
    const key = storageKey(tenantId, source);
    const id = generateSessionId(source);
    memoryStore.set(key, id);
    try { storage?.setItem(key, id); } catch { /* private-window fallback */ }
    return id;
}
