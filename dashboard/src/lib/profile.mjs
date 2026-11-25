/**
 * Pure helpers that translate between the gateway's business document and the profile form:
 * reading the server-owned assistant policy and building the PUT payload on save.
 */
import { originsToText, parseOriginsInput, widgetConfigPayload } from "./origins.mjs";
import { normalizeContactPhone, splitContactPhone, validateContactFields } from "./contactValidation.mjs";
import { DEFAULT_AGENT_NUMBERS, DEFAULT_AGENT_TONE, buildDefaultBusinessInstructions } from "./agentDefaults.mjs";

// Maps the gateway's business document to form state. The fallbacks match the gateway's defaults,
// so an older document missing a field still renders; the phone is split into number and extension.
export function normalizeDocToForm(doc) {
    const phone = splitContactPhone(doc?.contact_phone || "");
    return {
        tenant_id: doc?.tenant_id || "",
        name: doc?.name || "",
        industry: doc?.industry || "",
        contact_email: doc?.contact_email || "",
        contact_phone: phone.number,
        contact_phone_extension: phone.extension,
        assistant_policy: readAssistantPolicy(doc),
        team_name: doc?.team_name || "",
        // One origin per line, as typed (widget_config.allowed_origins).
        allowed_origins: originsToText(doc?.widget_config?.allowed_origins),
        // Opt-in research log of chat turns; off unless an admin turns it on.
        record_conversations: doc?.record_conversations === true,
        agent_config: {
            system_prompt: doc?.agent_config?.system_prompt || "",
            // "" means the shipped default core policy applies.
            core_policy: doc?.agent_config?.core_policy || "",
            agent_tone: doc?.agent_config?.agent_tone || DEFAULT_AGENT_TONE,
            temperature:
                typeof doc?.agent_config?.temperature === "number"
                    ? doc.agent_config.temperature
                    : DEFAULT_AGENT_NUMBERS.temperature,
            max_context_chunks:
                typeof doc?.agent_config?.max_context_chunks === "number"
                    ? doc.agent_config.max_context_chunks
                    : DEFAULT_AGENT_NUMBERS.max_context_chunks,
            similarity_threshold:
                typeof doc?.agent_config?.similarity_threshold === "number"
                    ? doc.agent_config.similarity_threshold
                    : DEFAULT_AGENT_NUMBERS.similarity_threshold,
        },
        updated_at: doc?.updated_at || null,
    };
}

/**
 * The simple settings' one choice in place of the two retrieval sliders. "Balanced" is a new
 * business's default; the other two are starting values to try against real questions.
 */
export const STRICTNESS_OPTIONS = [
    {
        value: "strict",
        label: "Only close matches",
        help: "Answers only when your files clearly cover the question. Passes more questions to you.",
        settings: { similarity_threshold: 0.8, max_context_chunks: 3 },
    },
    {
        value: "balanced",
        label: "Balanced",
        help: "The recommended starting point.",
        settings: {
            similarity_threshold: DEFAULT_AGENT_NUMBERS.similarity_threshold,
            max_context_chunks: DEFAULT_AGENT_NUMBERS.max_context_chunks,
        },
    },
    {
        value: "loose",
        label: "Try harder to answer",
        help: "Reads more of your files and accepts looser matches. May answer less accurately.",
        settings: { similarity_threshold: 0.6, max_context_chunks: 6 },
    },
];

/** The option matching the stored numbers exactly, or "custom" when they were tuned by hand. */
export function matchStrictness(agentConfig) {
    const match = STRICTNESS_OPTIONS.find(
        ({ settings }) =>
            Number(agentConfig?.similarity_threshold) === settings.similarity_threshold &&
            Number(agentConfig?.max_context_chunks) === settings.max_context_chunks
    );
    return match ? match.value : "custom";
}

/**
 * Turns what a person types ("shop.com/contact") into the exact origins the gateway accepts
 * ("https://shop.com"). Local test addresses get http. Anything unparseable is passed through so
 * the gateway can explain what is wrong with it.
 */
export function tidyWebsiteAddresses(text) {
    return parseOriginsInput(text)
        .map((entry) => {
            const local = /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(entry);
            const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(entry) ? entry : `${local ? "http" : "https"}://${entry}`;
            try {
                const url = new URL(withScheme);
                return url.hostname.includes("*") ? entry : url.origin;
            } catch {
                return entry;
            }
        })
        .join("\n");
}

/** Returns { version, system_prompt } for display, or null for older gateways that omit the policy. */
export function readAssistantPolicy(doc) {
    const policy = doc?.assistant_policy;
    if (typeof policy?.version !== "string" || typeof policy?.system_prompt !== "string") {
        return null;
    }
    return { version: policy.version, system_prompt: policy.system_prompt };
}

/**
 * The agent_config a business starts with, rebuilt from its stored name, industry and contact email.
 * core_policy "" means the shipped default policy. Identity, contact details and origins are not
 * part of it, so "Set to defaults" never touches them.
 */
export function defaultAgentConfig(form) {
    return {
        system_prompt: buildDefaultBusinessInstructions({
            businessName: form.name,
            industry: form.industry,
            contactEmail: form.contact_email,
        }),
        core_policy: "",
        agent_tone: DEFAULT_AGENT_TONE,
        ...DEFAULT_AGENT_NUMBERS,
    };
}

/**
 * Core policy override for the save payload. form.agent_config.core_policy is "" when the shipped
 * default applies. Text identical to the default counts as "no override", and the field is only
 * sent when it changed, so ordinary saves never touch it. null tells the gateway to reset.
 */
export function corePolicyPayload(form, savedSnapshot) {
    const normalize = (value) => (typeof value === "string" ? value.trim() : "");
    const defaultText = normalize(form.assistant_policy?.system_prompt);
    const current = normalize(form.agent_config.core_policy);
    const effective = current === defaultText ? "" : current;
    if (effective === normalize(savedSnapshot.agent_config?.core_policy)) return {};
    return { core_policy: effective || null };
}

// Explicitly select editable fields: server-owned policy and identity are never written back.
// Also re-validates contact fields and throws, so a save cannot bypass the form's native validation.
export function profilePayload(form, savedSnapshot) {
    const errors = validateContactFields(form);
    if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
    const widgetConfig = widgetConfigPayload(form.allowed_origins, savedSnapshot.allowed_origins);
    return {
        name: form.name,
        industry: form.industry,
        contact_email: form.contact_email.trim(),
        contact_phone: normalizeContactPhone(form.contact_phone, form.contact_phone_extension || ""),
        team_name: form.team_name,
        record_conversations: form.record_conversations === true,
        ...(widgetConfig ? { widget_config: widgetConfig } : {}),
        agent_config: {
            system_prompt: form.agent_config.system_prompt,
            ...corePolicyPayload(form, savedSnapshot),
            agent_tone: form.agent_config.agent_tone,
            temperature: Number(form.agent_config.temperature),
            max_context_chunks: Number(form.agent_config.max_context_chunks),
            similarity_threshold: Number(form.agent_config.similarity_threshold),
        },
    };
}
