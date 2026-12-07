"use client";

/**
 * "Settings": the simple view of "/profile". Plain wording over the same business record, loaded and
 * saved with the same functions as the detailed form (lib/profile.mjs). One strictness choice stands
 * in for the retrieval sliders. Temperature, the core policy and the team name are not shown and are
 * saved back unchanged.
 */

import React, { useEffect, useState } from "react";
import { useTenant } from "@/context/TenantContext";
import { useAuth } from "@/context/AuthContext";
import { fetchTenantConfig, updateTenantConfig } from "@/lib/api";
import { TONE_PRESETS } from "@/lib/agentDefaults.mjs";
import { validateContactFields } from "@/lib/contactValidation.mjs";
import {
    STRICTNESS_OPTIONS,
    matchStrictness,
    normalizeDocToForm,
    profilePayload,
    tidyWebsiteAddresses,
} from "@/lib/profile.mjs";
import BusinessPhoneInput from "@/components/BusinessPhoneInput";
import DangerZone from "@/components/DangerZone";
import { Switch } from "@/components/ui/switch";
import DashboardCard from "@/components/v2/DashboardCard";

const INPUT =
    "w-full rounded border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 focus:border-zinc-600 focus:outline-none";

async function loadSettings(tenantId) {
    try {
        const form = normalizeDocToForm(await fetchTenantConfig(tenantId));
        return { tenantId, form, saved: form, error: "" };
    } catch (err) {
        return { tenantId, form: null, saved: null, error: err.message || "Please try again." };
    }
}

/** Page component, no props; edits the active business from TenantContext. */
export default function SimpleSettings() {
    const { activeTenantId, updateTenantInList } = useTenant();
    const { appMode, clearSessionState } = useAuth();
    const [state, setState] = useState(null);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState({ tone: "", text: "" });

    useEffect(() => {
        if (!activeTenantId) return undefined;
        let cancelled = false;
        loadSettings(activeTenantId).then((next) => {
            if (!cancelled) setState(next);
        });
        return () => {
            cancelled = true;
        };
    }, [activeTenantId]);

    // Never show (or save) one business's settings under another while the next one is loading.
    const data = state && state.tenantId === activeTenantId ? state : null;
    const form = data?.form;
    const saved = data?.saved;
    const changed = Boolean(form) && JSON.stringify(form) !== JSON.stringify(saved);

    useEffect(() => {
        if (!changed) return undefined;
        const warnBeforeLeaving = (event) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warnBeforeLeaving);
        return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
    }, [changed]);

    const set = (changes) => {
        setMessage({ tone: "", text: "" });
        setState((prev) => ({ ...prev, form: { ...prev.form, ...changes } }));
    };
    const setAgent = (changes) => set({ agent_config: { ...form.agent_config, ...changes } });

    const save = async (event) => {
        event.preventDefault();
        const errors = Object.values(validateContactFields(form));
        if (errors.length) {
            setMessage({ tone: "error", text: errors[0] });
            return;
        }
        setSaving(true);
        try {
            // Only tidy the addresses when they were edited, so an untouched list is never re-sent.
            const toSave =
                form.allowed_origins === saved.allowed_origins
                    ? form
                    : { ...form, allowed_origins: tidyWebsiteAddresses(form.allowed_origins) };
            const doc = await updateTenantConfig(activeTenantId, profilePayload(toSave, saved));
            const next = normalizeDocToForm(doc);
            setState({ tenantId: activeTenantId, form: next, saved: next, error: "" });
            updateTenantInList(doc);
            setMessage({ tone: "done", text: "Saved." });
        } catch (err) {
            setMessage({ tone: "error", text: `That didn't save: ${err.message || "please try again."}` });
        } finally {
            setSaving(false);
        }
    };

    const strictness = form ? matchStrictness(form.agent_config) : "";
    const tone = form?.agent_config.agent_tone;
    const tones = tone && !TONE_PRESETS.includes(tone) ? [...TONE_PRESETS, tone] : TONE_PRESETS;
    const contactErrors = form ? validateContactFields(form) : {};

    return (
        <div className="min-h-full bg-zinc-950 text-zinc-100">
            <header className="border-b border-zinc-800 px-4 sm:px-6 py-4">
                <div className="max-w-3xl mx-auto">
                    <h1 className="text-lg font-semibold">Settings</h1>
                    <p className="text-sm text-zinc-400 mt-1">Your business and how your assistant behaves.</p>
                </div>
            </header>

            <main className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-6">
                {!data ? (
                    <p className="text-sm text-zinc-400">Loading...</p>
                ) : data.error ? (
                    <p className="rounded border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200 break-words">
                        We couldn&apos;t load your settings. {data.error}
                    </p>
                ) : (
                    <form onSubmit={save} className="space-y-5">
                        <DashboardCard title="Your business">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <Field label="Business name" id="s-name">
                                    <input id="s-name" required className={INPUT} value={form.name}
                                        onChange={(e) => set({ name: e.target.value })} />
                                </Field>
                                <Field label="What kind of business?" id="s-industry">
                                    <input id="s-industry" className={INPUT} value={form.industry}
                                        onChange={(e) => set({ industry: e.target.value })} />
                                </Field>
                                <Field label="Email customers can reach you at" id="s-email" error={contactErrors.contact_email}>
                                    <input id="s-email" type="email" required className={INPUT} value={form.contact_email}
                                        onChange={(e) => set({ contact_email: e.target.value })} />
                                </Field>
                                <Field label="Phone (optional)" id="s-phone" error={contactErrors.contact_phone}>
                                    <BusinessPhoneInput
                                        id="s-phone"
                                        value={form.contact_phone || undefined}
                                        onChange={(value) =>
                                            set({
                                                contact_phone: value || "",
                                                ...(value ? {} : { contact_phone_extension: "" }),
                                            })
                                        }
                                        placeholder="Phone number"
                                        autoComplete="tel"
                                        maxLength={50}
                                    />
                                </Field>
                                <Field label="Phone extension (optional)" id="s-ext" error={contactErrors.contact_phone_extension}>
                                    <input id="s-ext" inputMode="numeric" maxLength={10} className={INPUT}
                                        value={form.contact_phone_extension}
                                        onChange={(e) => set({ contact_phone_extension: e.target.value })} />
                                </Field>
                            </div>
                        </DashboardCard>

                        <DashboardCard title="Your website" note="The chat box only works on the addresses listed here">
                            <textarea
                                rows={3}
                                aria-label="Website addresses, one per line"
                                className={INPUT}
                                value={form.allowed_origins}
                                onChange={(e) => set({ allowed_origins: e.target.value })}
                                placeholder="https://www.yourshop.com"
                                spellCheck={false}
                            />
                            <p className="text-xs text-zinc-500">
                                One per line. Add both versions if your site works with and without &quot;www&quot;.
                            </p>
                        </DashboardCard>

                        <DashboardCard title="How your assistant sounds">
                            <div className="flex flex-wrap gap-2">
                                {tones.map((option) => (
                                    <button
                                        key={option}
                                        type="button"
                                        aria-pressed={tone === option}
                                        onClick={() => setAgent({ agent_tone: option })}
                                        className={`rounded border px-3 py-2 sm:py-1.5 text-sm cursor-pointer ${
                                            tone === option
                                                ? "bg-zinc-100 text-zinc-900 border-zinc-100"
                                                : "bg-zinc-900 text-zinc-300 border-zinc-800"
                                        }`}
                                    >
                                        {option}
                                    </button>
                                ))}
                            </div>
                            <Field label="Instructions for your assistant" id="s-instructions">
                                <textarea id="s-instructions" rows={4} className={INPUT}
                                    value={form.agent_config.system_prompt}
                                    onChange={(e) => setAgent({ system_prompt: e.target.value })} />
                            </Field>
                        </DashboardCard>

                        <DashboardCard title="When should your assistant answer?">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                {STRICTNESS_OPTIONS.map((option) => (
                                    <button
                                        key={option.value}
                                        type="button"
                                        aria-pressed={strictness === option.value}
                                        onClick={() => setAgent(option.settings)}
                                        className={`rounded border p-3 text-left cursor-pointer ${
                                            strictness === option.value
                                                ? "border-zinc-300 bg-zinc-800"
                                                : "border-zinc-800 bg-zinc-900 hover:border-zinc-700"
                                        }`}
                                    >
                                        <span className="block text-sm font-medium text-zinc-100">{option.label}</span>
                                        <span className="block text-xs text-zinc-400 mt-1">{option.help}</span>
                                    </button>
                                ))}
                            </div>
                            {strictness === "custom" && (
                                <p className="text-xs text-amber-200">
                                    Custom: this was fine-tuned in the Detailed view. It stays as it is unless you pick
                                    one of these.
                                </p>
                            )}
                        </DashboardCard>

                        <DashboardCard title="Save conversations">
                            <div className="flex items-start gap-3">
                                <Switch
                                    id="s-record"
                                    checked={form.record_conversations}
                                    onCheckedChange={(value) => set({ record_conversations: value })}
                                    className="mt-1"
                                />
                                <label htmlFor="s-record" className="text-sm text-zinc-200 cursor-pointer">
                                    Keep a copy of chats so you can read them
                                    <span className="block text-xs text-zinc-400 mt-1">
                                        Visitors are told in the chat box. Questions and answers are kept until you
                                        delete them; email addresses and phone numbers in questions are hidden first.
                                    </span>
                                </label>
                            </div>
                        </DashboardCard>

                        <div
                            className={`sticky bottom-0 z-30 flex flex-wrap items-center justify-between gap-3 rounded border bg-zinc-950 px-4 py-3 ${
                                changed ? "border-amber-700" : "border-zinc-800"
                            }`}
                        >
                            <p
                                role="status"
                                className={`text-sm break-words ${
                                    message.tone === "error"
                                        ? "text-red-300"
                                        : changed
                                          ? "text-amber-300"
                                          : message.tone === "done"
                                            ? "text-emerald-400"
                                            : "text-zinc-500"
                                }`}
                            >
                                {message.text || (changed ? "You have unsaved changes." : "Everything is saved.")}
                            </p>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    disabled={!changed || saving}
                                    onClick={() => {
                                        set(saved);
                                    }}
                                    className="rounded border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-200 disabled:opacity-40 cursor-pointer"
                                >
                                    Undo changes
                                </button>
                                <button
                                    type="submit"
                                    disabled={!changed || saving}
                                    className="rounded bg-zinc-100 hover:bg-white px-4 py-2 text-sm font-medium text-zinc-900 disabled:opacity-40 cursor-pointer"
                                >
                                    {saving ? "Saving..." : "Save"}
                                </button>
                            </div>
                        </div>
                    </form>
                )}

                {/* Outside the form on purpose: its buttons must never submit the settings. */}
                {form && (
                    <DangerZone
                        plain
                        tenantId={activeTenantId}
                        businessName={saved.name}
                        appMode={appMode}
                        onDeleted={clearSessionState}
                    />
                )}
            </main>
        </div>
    );
}

function Field({ label, id, error, children }) {
    return (
        <div className="min-w-0">
            <label htmlFor={id} className="block text-sm text-zinc-300 mb-1.5">
                {label}
            </label>
            {children}
            {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
        </div>
    );
}
