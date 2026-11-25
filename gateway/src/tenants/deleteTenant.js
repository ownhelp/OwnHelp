/**
 * Cascade delete of one tenant (a business and everything it owns).
 *
 * Why a separate module: the HTTP route only authenticates and validates; the ordering and failure
 * rules below are the part that must be right, so they live here where a test can drive them with
 * a fake database and force a failure at any step.
 *
 * The tenant owns data in six collections, all keyed by `tenant_id` (the complete list; the chat
 * service keeps nothing else per tenant, and the widget's visitor-session memory is in process
 * memory with a 30 minute idle TTL):
 *   doc_vectors, ticket_logs, conversation_logs, admin_sessions, businesses, admin_users.
 *
 * Order and why:
 *   1. doc_vectors, 2. ticket_logs, 3. conversation_logs   (the bulky data; the admin can still log
 *      in to retry if one of these fails)
 *   4. admin_sessions   (ends every login for the tenant, including the caller's)
 *   5. businesses       (the tenant record, deliberately after all data and sessions)
 *   6. admin_users      (last: the business row is already gone, so a failure here cannot leave an
 *      orphan business; it leaves only inert admin rows that no longer match any tenant)
 * Every step is an idempotent deleteMany, so a failed run is resumable by running it again. Steps 1
 * to 5 can be retried by signing in again (the admin user still exists); a failure at step 6 needs
 * no retry for the system to behave correctly (login finds no tenant), but it keeps the admin's
 * email reserved until the leftover rows are removed.
 *
 * More than one admin: all admin users with this tenant_id are removed together (an admin belongs
 * to exactly one tenant, and any admin of the tenant may delete it, as they may edit it). Their
 * sessions go in step 4.
 *
 * Inputs: tenantId. Output: { deleted: {collection: count} } or a DeleteTenantError carrying the
 * failed step and the steps already completed.
 * Callers: routes/tenants.js (DELETE /api/tenants/:tenantId).
 */
const {
    getBusinessesCollection,
    getDocVectorsCollection,
    getTicketLogsCollection,
    getConversationLogsCollection,
    getAdminUsersCollection,
    getAdminSessionsCollection,
} = require("../db/mongo");

class DeleteTenantError extends Error {
    constructor(step, completed, cause) {
        super(`Tenant deletion failed at step '${step}'.`);
        this.name = "DeleteTenantError";
        this.step = step;
        this.completed = completed;
        this.cause = cause;
    }
}

// Each entry: the step name reported to the caller, the collection getter and the filter. The
// sessions filter also matches the authorized list so no session can outlive its tenant.
function buildSteps(tenantId) {
    return [
        { name: "doc_vectors", collection: getDocVectorsCollection, filter: { tenant_id: tenantId } },
        { name: "ticket_logs", collection: getTicketLogsCollection, filter: { tenant_id: tenantId } },
        { name: "conversation_logs", collection: getConversationLogsCollection, filter: { tenant_id: tenantId } },
        {
            name: "admin_sessions",
            collection: getAdminSessionsCollection,
            filter: { $or: [{ tenant_id: tenantId }, { authorized_tenant_ids: tenantId }] },
        },
        { name: "businesses", collection: getBusinessesCollection, filter: { tenant_id: tenantId } },
        { name: "admin_users", collection: getAdminUsersCollection, filter: { tenant_id: tenantId } },
    ];
}

/** Deletes everything the tenant owns, in the order documented above. Throws DeleteTenantError. */
async function deleteTenantCascade(tenantId) {
    const deleted = {};
    for (const step of buildSteps(tenantId)) {
        try {
            const collection = await step.collection();
            const result = await collection.deleteMany(step.filter);
            deleted[step.name] = result && Number.isFinite(result.deletedCount) ? result.deletedCount : 0;
        } catch (error) {
            throw new DeleteTenantError(step.name, { ...deleted }, error);
        }
    }
    return { deleted };
}

module.exports = { deleteTenantCascade, DeleteTenantError };
