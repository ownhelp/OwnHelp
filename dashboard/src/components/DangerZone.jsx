"use client";

/**
 * "Danger zone" card for the profile page: permanently deletes the signed-in business. The admin
 * must type the exact business identifier before the button enables (the gateway checks it again).
 * Hidden outside standard mode and for preset tenants. On success the local session is cleared, so
 * the shell sends the user back to the sign-in screen. Rendered outside the profile <form>, so its
 * buttons can never submit the profile.
 */

import React, { useState } from "react";
import { deleteTenant } from "@/lib/api";
import {
    canOfferTenantDelete,
    deleteConfirmationMatches,
    describeDeleteFailure,
} from "@/lib/tenantDelete.mjs";

/** `plain` uses the simple view's wording; the confirmation step is the same. */
export default function DangerZone({ tenantId, businessName, appMode, presetTenantIds = [], onDeleted, plain = false }) {
    const [open, setOpen] = useState(false);
    const [typed, setTyped] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    if (!canOfferTenantDelete({ appMode, tenantId, presetTenantIds })) return null;

    const confirmed = deleteConfirmationMatches(typed, tenantId);

    const close = () => {
        setOpen(false);
        setTyped("");
        setError("");
    };

    async function handleDelete(event) {
        event.preventDefault();
        if (!confirmed || busy) return;
        setBusy(true);
        setError("");
        try {
            await deleteTenant(tenantId, typed);
            onDeleted();
        } catch (err) {
            setError(describeDeleteFailure(err));
            setBusy(false);
        }
    }

    return (
        <section className="mt-8 rounded border border-red-900/70 bg-zinc-950" aria-labelledby="danger-zone-title">
            <div className="border-b border-red-900/70 px-4 sm:px-5 py-3.5 bg-red-950/20">
                <h2 id="danger-zone-title" className="text-sm font-semibold text-red-300">
                    {plain ? "Delete your account" : "Danger Zone"}
                </h2>
            </div>
            <div className="p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-sm text-zinc-300">
                        <p className="font-medium text-zinc-100">Delete this business</p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                            Permanently removes {businessName || tenantId}, its{" "}
                            {plain ? "files, customer questions, saved conversations and every sign-in" : "documents and embeddings, support tickets, recorded conversations and every administrator account"}.
                            This cannot be undone.
                        </p>
                    </div>
                    {!open && (
                        <button
                            type="button"
                            onClick={() => setOpen(true)}
                            className="shrink-0 rounded border border-red-800 bg-zinc-900 px-3 py-2.5 sm:py-1.5 text-xs font-medium text-red-300 hover:bg-red-950/40 cursor-pointer"
                        >
                            Delete this business
                        </button>
                    )}
                </div>

                {open && (
                    <form onSubmit={handleDelete} className="mt-4 space-y-3 border-t border-zinc-800 pt-4">
                        <label htmlFor="delete-confirm" className="block text-xs text-zinc-300">
                            Type <code className="font-mono text-zinc-100">{tenantId}</code> to confirm.
                        </label>
                        <input
                            id="delete-confirm"
                            type="text"
                            value={typed}
                            onChange={(event) => setTyped(event.target.value)}
                            autoComplete="off"
                            autoCapitalize="off"
                            spellCheck={false}
                            disabled={busy}
                            className="w-full rounded border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 focus:outline-none focus:border-red-700"
                        />
                        {error && (
                            <p role="alert" className="text-xs text-red-300">
                                {error}
                            </p>
                        )}
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={close}
                                disabled={busy}
                                className="rounded border border-zinc-800 bg-zinc-900 px-3 py-2.5 sm:py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={!confirmed || busy}
                                className="rounded bg-red-700 hover:bg-red-600 px-4 py-2.5 sm:py-1.5 text-xs font-medium text-white disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                            >
                                {busy ? "Deleting..." : "Permanently delete this business"}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </section>
    );
}
