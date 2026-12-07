"use client";

/**
 * A delete button with its own confirmation box, used for documents, conversations and tickets in
 * both views. Nothing is removed until the second, explicit press; a failure is shown in the box and
 * leaves everything as it was. On phones the box sits at the bottom with full-width buttons.
 */

import React, { useState } from "react";

/**
 * Props: label (button text); name (optional, for screen readers); title and message (the
 * confirmation box); onDelete (async; throws to report a failure, and removes the item from the
 * page on success); className (the trigger button's style).
 */
export default function DeleteButton({ label = "Delete", name, title, message, onDelete, className = "" }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const close = () => {
        if (busy) return;
        setOpen(false);
        setError("");
    };

    const confirm = async () => {
        setBusy(true);
        setError("");
        try {
            await onDelete();
            setOpen(false);
        } catch (err) {
            setError(err.message || "Please try again.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <button
                type="button"
                aria-label={name ? `${label} ${name}` : undefined}
                onClick={(event) => {
                    event.stopPropagation();
                    setOpen(true);
                }}
                className={`rounded border border-red-900 bg-zinc-900 hover:bg-red-950 text-red-300 cursor-pointer ${
                    className || "px-3 py-2 sm:py-1.5 text-xs"
                }`}
            >
                {label}
            </button>
            {open && (
                // Clicks stay in the box, so a surrounding row or drawer does not react to them.
                <div
                    role="alertdialog"
                    aria-modal="true"
                    aria-label={title}
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") {
                            event.stopPropagation();
                            close();
                        }
                    }}
                    className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/75 sm:p-4 font-sans text-left whitespace-normal"
                >
                    <div className="w-full sm:max-w-sm rounded-t-lg sm:rounded-lg border border-zinc-700 bg-zinc-950 p-5 space-y-3">
                        <h2 className="text-base font-semibold text-zinc-100 break-words">{title}</h2>
                        <p className="text-sm text-zinc-300 break-words">{message}</p>
                        {error && (
                            <p role="alert" className="text-sm text-red-300 break-words">
                                That didn&apos;t work: {error}
                            </p>
                        )}
                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                            <button
                                type="button"
                                autoFocus
                                onClick={close}
                                disabled={busy}
                                className="rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-4 py-2.5 sm:py-2 text-sm text-zinc-100 disabled:opacity-50 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={confirm}
                                disabled={busy}
                                className="rounded bg-red-700 hover:bg-red-600 px-4 py-2.5 sm:py-2 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
                            >
                                {busy ? "Deleting..." : "Yes, delete"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
