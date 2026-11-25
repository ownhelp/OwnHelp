/**
 * Pure helpers for the "Delete this business" danger zone on the profile page: the exact-match
 * confirmation rule and the message shown for a failed delete. Kept free of React so they can be
 * unit tested; the gateway repeats the confirmation check, so this only gates the button.
 */

/** True only when the typed text equals the tenant id exactly (no trimming, case-sensitive). */
export function deleteConfirmationMatches(typed, tenantId) {
    return (
        typeof typed === "string" &&
        typeof tenantId === "string" &&
        tenantId.length > 0 &&
        typed === tenantId
    );
}

/** Whether the danger zone may be offered at all: standard mode and a real, non-preset tenant. */
export function canOfferTenantDelete({ appMode, tenantId, presetTenantIds = [] }) {
    return (
        appMode === "standard" &&
        typeof tenantId === "string" &&
        tenantId.length > 0 &&
        !presetTenantIds.includes(tenantId)
    );
}

/** Turns a failed deleteTenant call into one sentence for the admin. */
export function describeDeleteFailure(error) {
    const code = error && error.code;
    if (code === "confirmation_mismatch") {
        return "The identifier you typed does not match. Type it exactly as shown.";
    }
    if (code === "tenant_delete_incomplete") {
        return error.message;
    }
    if (error && error.status === 403) {
        return "This business cannot be deleted from this session.";
    }
    return (error && error.message) || "Failed to delete the business.";
}
