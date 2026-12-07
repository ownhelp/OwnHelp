/**
 * Tenant profile and runtime-configuration routes, mounted at /api/tenants behind requireAuth.
 *
 * Purpose: the dashboard reads and edits the `businesses` document: name, contact details,
 * agent_config (prompt, tone, temperature, retrieval limits) and widget_config.allowed_origins.
 * The chat route reads these same fields on every message, so edits apply without a restart.
 *
 * Security: the tenant comes from the session via authorizeTenantAccess; PUT only writes fields
 * that pass validateAndBuildUpdate (an allowlist). assistant_policy is the shipped default core
 * prompt and is read-only; a tenant can override it for itself only via agent_config.core_policy
 * (null resets it). Mode rules hide preset tenants in standard mode.
 *
 * Callers: the dashboard settings page.
 */
const express = require("express");
const { getBusinessesCollection } = require("../db/mongo");
const { getAppMode } = require("../config/mode");
const { PRESET_TENANT_IDS, isPresetTenantId } = require("../config/presets");
const { authorizeTenantAccess, clearSessionCookie } = require("../middleware/auth");
const { parseAllowedOrigins } = require("../chat/origins");
const { deleteTenantCascade, DeleteTenantError } = require("../tenants/deleteTenant");
const { DASHBOARD_VIEW_ERROR, isDashboardView } = require("../tenants/dashboardView");

const { validEmail, normalizePhone } = require("../chat/followUp");
const assistantPolicy = require("../../../src/inference/system_policy.json");

const router = express.Router();

const MAX_CORE_POLICY_LENGTH = 8000;

// Allowlist validator for PUT: returns the Mongo $set / $unset documents plus every validation error
// (collected rather than failing on the first, so the dashboard can show them all). Unknown body
// fields are ignored, never written.
function validateAndBuildUpdate(body) {
    const errors = [];
    const setFields = {};
    const unsetFields = {};
    if (body.assistant_policy !== undefined) errors.push("assistant_policy is read-only.");
    if (body.contact_phone !== undefined) {
        const phone = normalizePhone(body.contact_phone);
        if (phone === null) errors.push("contact_phone must be a valid international phone number (with country code), optional extension of up to 10 digits, or empty.");
        else setFields.contact_phone = phone;
    }

    if (body.name !== undefined) {
        if (typeof body.name !== "string" || !body.name.trim()) {
            errors.push("name must be a non-empty string.");
        } else {
            setFields.name = body.name.trim();
        }
    }

    if (body.contact_email !== undefined) {
        if (
            typeof body.contact_email !== "string" ||
            !validEmail(body.contact_email.trim())
        ) {
            errors.push("contact_email must be a valid email address of at most 254 characters.");
        } else {
            setFields.contact_email = body.contact_email.trim();
        }
    }

    // Opt-in research logging of chat turns (chat/conversationLog.js); off unless set to true.
    if (body.record_conversations !== undefined) {
        if (typeof body.record_conversations !== "boolean") {
            errors.push("record_conversations must be true or false.");
        } else {
            setFields.record_conversations = body.record_conversations;
        }
    }

    if (body.dashboard_view !== undefined) {
        if (!isDashboardView(body.dashboard_view)) {
            errors.push(DASHBOARD_VIEW_ERROR);
        } else {
            setFields.dashboard_view = body.dashboard_view;
        }
    }

    if (body.industry !== undefined) {
        if (typeof body.industry !== "string") {
            errors.push("industry must be a string.");
        } else {
            setFields.industry = body.industry.trim();
        }
    }

    if (body.team_name !== undefined) {
        if (typeof body.team_name !== "string") {
            errors.push("team_name must be a string.");
        } else {
            setFields.team_name = body.team_name.trim();
        }
    }

    if (body.agent_config !== undefined) {
        if (
            typeof body.agent_config !== "object" ||
            body.agent_config === null ||
            Array.isArray(body.agent_config)
        ) {
            errors.push("agent_config must be an object.");
        } else {
            const ac = body.agent_config;

            if (ac.system_prompt !== undefined) {
                if (
                    typeof ac.system_prompt !== "string" ||
                    !ac.system_prompt.trim()
                ) {
                    errors.push(
                        "agent_config.system_prompt must be a non-empty string."
                    );
                } else {
                    setFields["agent_config.system_prompt"] =
                        ac.system_prompt.trim();
                }
            }

            // null (or an empty string) removes the override so the shipped default applies again.
            if (ac.core_policy !== undefined) {
                if (ac.core_policy === null || ac.core_policy === "") {
                    unsetFields["agent_config.core_policy"] = "";
                } else if (
                    typeof ac.core_policy !== "string" ||
                    !ac.core_policy.trim() ||
                    ac.core_policy.length > MAX_CORE_POLICY_LENGTH
                ) {
                    errors.push(
                        `agent_config.core_policy must be null (reset to default) or a non-empty string of at most ${MAX_CORE_POLICY_LENGTH} characters.`
                    );
                } else {
                    setFields["agent_config.core_policy"] = ac.core_policy.trim();
                }
            }

            if (ac.agent_tone !== undefined) {
                if (
                    typeof ac.agent_tone !== "string" ||
                    !ac.agent_tone.trim()
                ) {
                    errors.push(
                        "agent_config.agent_tone must be a non-empty string."
                    );
                } else {
                    setFields["agent_config.agent_tone"] = ac.agent_tone.trim();
                }
            }

            if (ac.temperature !== undefined) {
                const temp = Number(ac.temperature);
                if (Number.isNaN(temp) || temp < 0.0 || temp > 1.0) {
                    errors.push(
                        "agent_config.temperature must be a number between 0.0 and 1.0."
                    );
                } else {
                    setFields["agent_config.temperature"] = Number(
                        temp.toFixed(2)
                    );
                }
            }

            if (ac.max_context_chunks !== undefined) {
                const chunks = Number(ac.max_context_chunks);
                if (!Number.isInteger(chunks) || chunks < 1 || chunks > 8) {
                    errors.push(
                        "agent_config.max_context_chunks must be an integer between 1 and 8."
                    );
                } else {
                    setFields["agent_config.max_context_chunks"] = chunks;
                }
            }

            if (ac.similarity_threshold !== undefined) {
                const threshold = Number(ac.similarity_threshold);
                if (
                    Number.isNaN(threshold) ||
                    threshold < 0.5 ||
                    threshold > 0.95
                ) {
                    errors.push(
                        "agent_config.similarity_threshold must be a number between 0.50 and 0.95."
                    );
                } else {
                    setFields["agent_config.similarity_threshold"] = Number(
                        threshold.toFixed(2)
                    );
                }
            }
        }
    }

    if (body.widget_config !== undefined) {
        if (
            typeof body.widget_config !== "object" ||
            body.widget_config === null ||
            Array.isArray(body.widget_config)
        ) {
            errors.push("widget_config must be an object.");
        } else if (body.widget_config.allowed_origins !== undefined) {
            const parsed = parseAllowedOrigins(body.widget_config.allowed_origins);
            if (parsed.error) {
                errors.push(parsed.error);
            } else {
                setFields["widget_config.allowed_origins"] = parsed.origins;
            }
        }
    }

    return { errors, setFields, unsetFields };
}

/**
 * GET /api/tenants
 * Auth: session cookie. Response 200 array with exactly the session's own tenant (or []).
 * Returns ONLY the tenant(s) authorized for the current session.
 * In standard mode, preset tenants are strictly excluded even if old seeded records exist.
 */
router.get("/", async (req, res) => {
    try {
        const authorizedTenantId = authorizeTenantAccess(req, res);
        if (!authorizedTenantId) return;

        const currentMode = getAppMode(process.env);
        const allowedIds = (req.auth.authorizedTenantIds || []).filter((id) =>
            currentMode === "standard"
                ? !isPresetTenantId(id)
                : isPresetTenantId(id)
        );

        if (allowedIds.length === 0) {
            return res.json([]);
        }

        const filter =
            currentMode === "standard"
                ? {
                      tenant_id: {
                          $in: allowedIds,
                          $nin: Array.from(PRESET_TENANT_IDS),
                      },
                  }
                : {
                      tenant_id: {
                          $in: allowedIds,
                      },
                  };

        const businesses = await getBusinessesCollection();
        const tenants = await businesses
            .find(filter, { projection: { _id: 0 } })
            .sort({ name: 1 })
            .toArray();

        const filtered = tenants.filter((t) =>
            currentMode === "standard"
                ? !isPresetTenantId(t.tenant_id)
                : isPresetTenantId(t.tenant_id)
        );

        return res.json(filtered);
    } catch (error) {
        console.error("[GET /api/tenants] Error:", error.message);
        return res.status(500).json({
            error: "Failed to fetch tenants from database.",
        });
    }
});

/**
 * GET /api/tenants/:tenantId/config
 * Auth: session cookie. Response 200 the tenant document plus read-only assistant_policy; 403
 * tenant mismatch; 404 missing.
 * Returns specific tenant configuration document if and only if authorized for the session.
 */
router.get("/:tenantId/config", async (req, res) => {
    try {
        const authorizedTenantId = authorizeTenantAccess(
            req,
            res,
            req.params.tenantId
        );
        if (!authorizedTenantId) return;

        const businesses = await getBusinessesCollection();
        const tenant = await businesses.findOne(
            { tenant_id: authorizedTenantId },
            { projection: { _id: 0 } }
        );

        if (!tenant) {
            return res.status(404).json({
                error: `Tenant '${authorizedTenantId}' not found.`,
            });
        }

        return res.json({ ...tenant, assistant_policy: assistantPolicy });
    } catch (error) {
        console.error(
            "[GET /api/tenants/:tenantId/config] Error:",
            error.message
        );
        return res.status(500).json({
            error: "Failed to fetch tenant configuration.",
        });
    }
});

/**
 * PUT /api/tenants/:tenantId/config
 * Auth: session cookie (+ CSRF origin check). Response 200 updated document; 400 validation
 * (details[]); 403; 404. Partial update: omitted fields are untouched.
 * Validates and updates name, contact_email, industry, team_name, and agent_config using $set.
 */
router.put("/:tenantId/config", async (req, res) => {
    try {
        const authorizedTenantId = authorizeTenantAccess(
            req,
            res,
            req.params.tenantId
        );
        if (!authorizedTenantId) return;

        const { errors, setFields, unsetFields } = validateAndBuildUpdate(req.body || {});

        if (errors.length > 0) {
            return res.status(400).json({
                error: "Validation failed.",
                details: errors,
            });
        }

        if (Object.keys(setFields).length === 0 && Object.keys(unsetFields).length === 0) {
            return res.status(400).json({
                error: "No valid configuration fields provided for update.",
            });
        }

        setFields.updated_at = new Date().toISOString();

        const businesses = await getBusinessesCollection();
        const updatedTenant = await businesses.findOneAndUpdate(
            { tenant_id: authorizedTenantId },
            {
                $set: setFields,
                ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}),
            },
            { returnDocument: "after", projection: { _id: 0 } }
        );

        if (!updatedTenant) {
            return res.status(404).json({
                error: `Tenant '${authorizedTenantId}' not found.`,
            });
        }

        return res.json({ ...updatedTenant, assistant_policy: assistantPolicy });
    } catch (error) {
        console.error(
            "[PUT /api/tenants/:tenantId/config] Error:",
            error.message
        );
        return res.status(500).json({
            error: "Failed to update tenant configuration.",
        });
    }
});

/**
 * DELETE /api/tenants/:tenantId
 * Auth: session cookie of an administrator of this tenant (+ CSRF origin check). Body:
 * { confirm_tenant_id } which must equal the tenant id exactly. Standard mode only.
 * Response 200 { status: "deleted", tenant_id, deleted: {collection: count} } and the session
 * cookie is cleared; 400 confirmation_mismatch; 403 preset tenant, wrong tenant or preset_training
 * mode; 500 tenant_delete_incomplete with failed_step and completed (safe to run again).
 * Removes the business and everything it owns; see tenants/deleteTenant.js for the order.
 */
router.delete("/:tenantId", async (req, res) => {
    try {
        if (getAppMode(process.env) !== "standard") {
            return res.status(403).json({
                error: "Deleting a business is disabled in preset_training mode.",
            });
        }

        const authorizedTenantId = authorizeTenantAccess(
            req,
            res,
            req.params.tenantId
        );
        if (!authorizedTenantId) return;

        if (isPresetTenantId(authorizedTenantId)) {
            return res.status(403).json({
                error: "Preset training tenants cannot be deleted.",
            });
        }
        if (!req.auth || req.auth.principalType !== "admin") {
            return res.status(403).json({
                error: "Only a business administrator can delete a business.",
            });
        }

        const confirmation = req.body && req.body.confirm_tenant_id;
        if (typeof confirmation !== "string" || confirmation !== authorizedTenantId) {
            return res.status(400).json({
                error: "Type the exact business identifier to confirm deletion.",
                code: "confirmation_mismatch",
            });
        }

        const { deleted } = await deleteTenantCascade(authorizedTenantId);
        clearSessionCookie(res, req);
        return res.json({
            status: "deleted",
            tenant_id: authorizedTenantId,
            deleted,
        });
    } catch (error) {
        if (error instanceof DeleteTenantError) {
            console.error(
                `[DELETE /api/tenants/:tenantId] Failed at step ${error.step}:`,
                error.cause && error.cause.message
            );
            // The final step only removes admin rows after the business is gone, so its failure is
            // reported differently: there is nothing left to retry from the dashboard.
            const businessAlreadyGone = error.step === "admin_users";
            return res.status(500).json({
                error: businessAlreadyGone
                    ? "The business was deleted, but its administrator records could not be removed. They no longer grant access; ask the operator to clear them."
                    : "The business could not be fully deleted. Sign in again and repeat the deletion to finish.",
                code: "tenant_delete_incomplete",
                failed_step: error.step,
                completed: error.completed,
            });
        }
        console.error("[DELETE /api/tenants/:tenantId] Error:", error.message);
        return res.status(500).json({
            error: "Failed to delete the business.",
        });
    }
});

module.exports = router;
