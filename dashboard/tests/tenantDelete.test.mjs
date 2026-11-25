// Protects the delete-business danger zone rules: exact-match confirmation, when it may be shown, and the failure text.
import test from "node:test";
import assert from "node:assert/strict";
import {
    canOfferTenantDelete,
    deleteConfirmationMatches,
    describeDeleteFailure,
} from "../src/lib/tenantDelete.mjs";

test("confirmation needs the exact tenant id: no trimming, no case folding, no empty match", () => {
    assert.equal(deleteConfirmationMatches("saltbridge_ceramics", "saltbridge_ceramics"), true);
    assert.equal(deleteConfirmationMatches("Saltbridge_Ceramics", "saltbridge_ceramics"), false);
    assert.equal(deleteConfirmationMatches(" saltbridge_ceramics", "saltbridge_ceramics"), false);
    assert.equal(deleteConfirmationMatches("saltbridge_ceramics ", "saltbridge_ceramics"), false);
    assert.equal(deleteConfirmationMatches("", ""), false);
    assert.equal(deleteConfirmationMatches(undefined, "x"), false);
    assert.equal(deleteConfirmationMatches("x", undefined), false);
});

test("the danger zone is offered only in standard mode for a non-preset tenant", () => {
    assert.equal(canOfferTenantDelete({ appMode: "standard", tenantId: "shop_one" }), true);
    assert.equal(canOfferTenantDelete({ appMode: "preset_training", tenantId: "shop_one" }), false);
    assert.equal(canOfferTenantDelete({ appMode: "standard", tenantId: "" }), false);
    assert.equal(
        canOfferTenantDelete({ appMode: "standard", tenantId: "harbor_view", presetTenantIds: ["harbor_view"] }),
        false
    );
});

test("failure messages: mismatch, incomplete run passes the server text through, forbidden, fallback", () => {
    assert.match(describeDeleteFailure({ code: "confirmation_mismatch" }), /does not match/);
    const incomplete = { code: "tenant_delete_incomplete", message: "Sign in again and repeat the deletion to finish." };
    assert.equal(describeDeleteFailure(incomplete), incomplete.message);
    assert.match(describeDeleteFailure({ status: 403, message: "x" }), /cannot be deleted/);
    assert.equal(describeDeleteFailure(new Error("Network down")), "Network down");
    assert.equal(describeDeleteFailure(null), "Failed to delete the business.");
});
