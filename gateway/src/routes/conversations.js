/**
 * Conversation history route, mounted under /api behind requireAuth.
 *
 * Purpose: lets a business administrator read the chat turns recorded in `conversation_logs`. The
 * collection is only written for a business that turned on `record_conversations` (opt-in, with a
 * visitor notice in the widget; see chat/conversationLog.js), so an empty answer is normal and the
 * response says whether recording is on, letting the dashboard explain how to turn it on.
 *
 * Security: the tenant filter always comes from authorizeTenantAccess (the session), never from a
 * request value on its own, so one business can never read another's conversations. Stored turns
 * already hold redacted questions and no IP, user agent, session id or document text, and the
 * projection below drops the database _id.
 *
 * Callers: the dashboard conversations page.
 */
const express = require("express");
const { getBusinessesCollection, getConversationLogsCollection } = require("../db/mongo");
const { authorizeTenantAccess } = require("../middleware/auth");
const { authorizeDelete } = require("../middleware/deleteAccess");
const { groupConversations, summarizeTurns } = require("../chat/conversationView");

const router = express.Router();

const DEFAULT_TURN_LIMIT = 1000;
const MAX_TURN_LIMIT = 2000;

function parseLimit(raw) {
    if (raw === undefined || raw === null || String(raw).trim() === "") return DEFAULT_TURN_LIMIT;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1) return null;
    return Math.min(value, MAX_TURN_LIMIT);
}

/**
 * GET /api/tenants/:tenantId/conversations
 * Auth: session cookie. Query: limit (turns, 1 to 2000, default 1000; the newest are kept).
 * Response 200 { recording_enabled, truncated, summary, conversations[] } with conversations
 * grouped like the CLI export and ordered newest first; 400 invalid limit; 403 tenant mismatch.
 */
router.get("/tenants/:tenantId/conversations", async (req, res) => {
    try {
        const authorizedTenantId = authorizeTenantAccess(req, res, req.params.tenantId);
        if (!authorizedTenantId) return;

        const limit = parseLimit(req.query.limit);
        if (limit === null) {
            return res.status(400).json({ error: "limit must be a positive whole number." });
        }

        const businesses = await getBusinessesCollection();
        const tenant = await businesses.findOne(
            { tenant_id: authorizedTenantId },
            { projection: { _id: 0, record_conversations: 1 } }
        );

        const logs = await getConversationLogsCollection();
        // One extra row tells us whether older turns were left out.
        const rows = await logs
            .find({ tenant_id: authorizedTenantId }, { projection: { _id: 0 } })
            .sort({ created_at: -1 })
            .limit(limit + 1)
            .toArray();
        const truncated = rows.length > limit;
        const turns = truncated ? rows.slice(0, limit) : rows;

        return res.json({
            recording_enabled: Boolean(tenant && tenant.record_conversations === true),
            truncated,
            summary: summarizeTurns(turns),
            conversations: groupConversations(turns, { newestFirst: true }),
        });
    } catch (error) {
        console.error("[GET /api/tenants/:tenantId/conversations] Error:", error.message);
        return res.status(500).json({ error: "Failed to fetch recorded conversations." });
    }
});

const CONVERSATION_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$/;

/**
 * DELETE /api/tenants/:tenantId/conversations/:conversationId
 * Auth: administrator session. Removes every recorded turn of one conversation. A ticket opened
 * from the same chat is a separate record and stays. Response 200 { status, conversation_id,
 * deleted_turns }; 400 bad id; 403 wrong tenant or demo login; 404 unknown conversation.
 */
router.delete("/tenants/:tenantId/conversations/:conversationId", async (req, res) => {
    try {
        const authorizedTenantId = authorizeDelete(req, res, req.params.tenantId);
        if (!authorizedTenantId) return;

        const { conversationId } = req.params;
        if (!CONVERSATION_ID_PATTERN.test(conversationId)) {
            return res.status(400).json({ error: "Invalid conversation identifier." });
        }

        const logs = await getConversationLogsCollection();
        const result = await logs.deleteMany({ tenant_id: authorizedTenantId, conversation_id: conversationId });
        if (!result.deletedCount) {
            return res.status(404).json({ error: "Conversation not found." });
        }
        return res.json({ status: "deleted", conversation_id: conversationId, deleted_turns: result.deletedCount });
    } catch (error) {
        console.error("[DELETE /api/tenants/:tenantId/conversations] Error:", error.message);
        return res.status(500).json({ error: "Failed to delete the conversation." });
    }
});

module.exports = router;
