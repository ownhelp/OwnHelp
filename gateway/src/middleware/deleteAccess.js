/**
 * Access rule shared by the record deletion routes (a document, a conversation, a ticket): the
 * caller must be a signed-in business administrator of the tenant. Demo logins (preset_training
 * mode) can look and edit but never delete, as for deleting a business.
 */
const { authorizeTenantAccess } = require("./auth");

/** Returns the authorized tenant id, or null after sending the 401/403 response. */
function authorizeDelete(req, res, explicitTenantId = null) {
    const tenantId = authorizeTenantAccess(req, res, explicitTenantId);
    if (!tenantId) return null;
    if (req.auth.principalType !== "admin") {
        res.status(403).json({ error: "Only a business administrator can delete records." });
        return null;
    }
    return tenantId;
}

module.exports = { authorizeDelete };
