import { test } from "node:test";
import assert from "node:assert/strict";
import {
    STRICTNESS_OPTIONS,
    matchStrictness,
    normalizeDocToForm,
    profilePayload,
    tidyWebsiteAddresses,
} from "../src/lib/profile.mjs";

// A business whose settings were tuned by hand in the detailed view.
const TUNED = {
    tenant_id: "studio",
    name: "Studio",
    industry: "Ceramics",
    contact_email: "help@example.com",
    team_name: "Pat",
    assistant_policy: { version: "1", system_prompt: "Default policy." },
    widget_config: { allowed_origins: ["https://shop.example.com"] },
    agent_config: {
        system_prompt: "Be helpful.",
        core_policy: "Our own policy.",
        agent_tone: "Warm & Professional",
        temperature: 0.55,
        max_context_chunks: 5,
        similarity_threshold: 0.65,
    },
};

test("hand-tuned numbers show as custom; the presets recognise themselves", () => {
    assert.equal(matchStrictness(TUNED.agent_config), "custom");
    assert.equal(matchStrictness(normalizeDocToForm({}).agent_config), "balanced");
    for (const option of STRICTNESS_OPTIONS) {
        assert.equal(matchStrictness(option.settings), option.value);
    }
});

test("saving an unrelated change leaves tuned settings, policy and website as stored", () => {
    const saved = normalizeDocToForm(TUNED);
    const payload = profilePayload({ ...saved, name: "New name" }, saved);
    assert.equal(payload.name, "New name");
    assert.equal(payload.agent_config.temperature, 0.55);
    assert.equal(payload.agent_config.max_context_chunks, 5);
    assert.equal(payload.agent_config.similarity_threshold, 0.65);
    assert.equal("core_policy" in payload.agent_config, false);
    assert.equal("widget_config" in payload, false);
    assert.equal(payload.team_name, "Pat");
});

test("choosing a preset changes only the two retrieval numbers", () => {
    const saved = normalizeDocToForm(TUNED);
    const form = { ...saved, agent_config: { ...saved.agent_config, ...STRICTNESS_OPTIONS[0].settings } };
    const { agent_config: agent } = profilePayload(form, saved);
    assert.deepEqual([agent.similarity_threshold, agent.max_context_chunks, agent.temperature], [0.8, 3, 0.55]);
});

test("typed website addresses become exact origins", () => {
    assert.equal(
        tidyWebsiteAddresses("shop.example.com/contact\nhttps://www.example.com/\nlocalhost:5173"),
        "https://shop.example.com\nhttps://www.example.com\nhttp://localhost:5173"
    );
    assert.equal(tidyWebsiteAddresses("*.example.com"), "*.example.com");
    assert.equal(tidyWebsiteAddresses("  "), "");
});
