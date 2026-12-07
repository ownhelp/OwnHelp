"use client";

/**
 * Side panel for one ticket in the simple view: who asked, why it came to the owner, the
 * conversation, which files the assistant looked at, private notes and the done / later actions.
 * The parent renders it with key={ticket_id}, so the notes draft starts fresh for each ticket.
 */

import React, { useEffect, useState } from "react";
import { formatLocalDateTime } from "@/lib/dateTime.mjs";
import DeleteButton from "@/components/DeleteButton";
import { reasonText, replyLink, sourceNames, ticketState, ticketTurns } from "@/lib/simpleTickets.mjs";

/** Props: ticket; businessName; saving; error; onClose; onSave ({ status, admin_notes }); onDelete (async). */
export default function SimpleTicketDrawer({ ticket, businessName, saving, error, onClose, onSave, onDelete }) {
    const [notes, setNotes] = useState(ticket.admin_notes || "");
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    const state = ticketState(ticket.status);
    const email = String(ticket.customer_contact?.email || "").trim();
    const name = String(ticket.customer_contact?.name || "").trim();
    const files = sourceNames(ticket);
    const mailto = replyLink(ticket, businessName);
    const done = state.group === "done";

    const copyEmail = async () => {
        try {
            await navigator.clipboard.writeText(email);
            setCopied(true);
        } catch {
            // The address is on screen, so a blocked clipboard needs no message.
        }
    };

    const secondary =
        "rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-4 py-2.5 sm:py-2 text-sm text-zinc-100 disabled:opacity-50 cursor-pointer";
    const primary =
        "rounded bg-zinc-100 hover:bg-white px-4 py-2.5 sm:py-2 text-sm font-medium text-zinc-900 disabled:opacity-50 cursor-pointer";

    return (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Customer question">
            <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="absolute inset-0 bg-black/70 cursor-default"
            />
            <aside className="relative flex h-dvh w-full sm:max-w-xl flex-col bg-zinc-950 sm:border-l border-zinc-800">
                <header className="flex items-start justify-between gap-3 border-b border-zinc-800 px-4 sm:px-6 py-4">
                    <div>
                        <h2 className="text-base font-semibold text-zinc-100">{state.label}</h2>
                        <p className="text-xs text-zinc-500 mt-0.5">Asked {formatLocalDateTime(ticket.created_at)}</p>
                    </div>
                    <button type="button" onClick={onClose} className={secondary}>
                        Close
                    </button>
                </header>

                <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 space-y-6">
                    <section className="rounded border border-zinc-800 bg-zinc-900/40 p-4 space-y-3">
                        <p className="text-sm text-zinc-200">{reasonText(ticket)}</p>
                        {email ? (
                            <>
                                <p className="text-sm text-zinc-100 break-words">
                                    {name || "The customer"} asked to hear back at{" "}
                                    <span className="font-medium">{email}</span>
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    <a href={mailto} className={primary}>
                                        Reply by email
                                    </a>
                                    <button type="button" onClick={copyEmail} className={secondary}>
                                        {copied ? "Copied" : "Copy address"}
                                    </button>
                                </div>
                            </>
                        ) : (
                            <p className="text-sm text-zinc-400">
                                They didn&apos;t leave an email address, so there is no way to reply to them.
                            </p>
                        )}
                    </section>

                    <section className="space-y-3">
                        <h3 className="text-sm font-semibold text-zinc-100">What was said</h3>
                        {ticketTurns(ticket).map((turn, index) => (
                            <div key={index} className={turn.fromCustomer ? "pr-8" : "pl-8"}>
                                <p className="text-xs text-zinc-500 mb-1">
                                    {turn.fromCustomer ? "Customer" : "Your assistant"}
                                </p>
                                <p
                                    className={`rounded-lg px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                                        turn.fromCustomer ? "bg-zinc-800 text-zinc-100" : "border border-zinc-800 text-zinc-200"
                                    }`}
                                >
                                    {turn.text}
                                </p>
                            </div>
                        ))}
                    </section>

                    {files.length > 0 && (
                        <section className="space-y-1">
                            <h3 className="text-sm font-semibold text-zinc-100">Files your assistant checked</h3>
                            <p className="text-sm text-zinc-300">{files.join(", ")}</p>
                        </section>
                    )}

                    <section className="space-y-1.5">
                        <label htmlFor="simple-ticket-notes" className="block text-sm font-semibold text-zinc-100">
                            Your notes
                        </label>
                        <textarea
                            id="simple-ticket-notes"
                            rows={3}
                            value={notes}
                            onChange={(event) => setNotes(event.target.value)}
                            placeholder="Only you can see these, for example: emailed them on Tuesday"
                            className="w-full rounded border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-100 focus:border-zinc-600 focus:outline-none"
                        />
                        <button
                            type="button"
                            disabled={saving || notes === (ticket.admin_notes || "")}
                            onClick={() => onSave({ admin_notes: notes })}
                            className={secondary}
                        >
                            Save notes
                        </button>
                    </section>

                    <DeleteButton
                        label="Delete this question"
                        title="Delete this question?"
                        message="The question, what was said and your notes are removed for good. A saved copy under Conversations is kept."
                        onDelete={onDelete}
                        className="px-4 py-2.5 sm:py-2 text-sm"
                    />
                </div>

                <footer className="border-t border-zinc-800 px-4 sm:px-6 py-3 space-y-2">
                    {error && (
                        <p role="alert" className="text-sm text-red-300 break-words">
                            That didn&apos;t save: {error}
                        </p>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                        {done || ticket.status === "flagged" ? (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={() => onSave({ status: "pending_review", admin_notes: notes })}
                                className={secondary}
                            >
                                {done ? "Move back to To do" : "Remove from later"}
                            </button>
                        ) : (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={() => onSave({ status: "flagged", admin_notes: notes })}
                                className={secondary}
                            >
                                Save for later
                            </button>
                        )}
                        {!done && (
                            <button
                                type="button"
                                disabled={saving}
                                onClick={() => onSave({ status: "resolved", admin_notes: notes })}
                                className={primary}
                            >
                                {saving ? "Saving..." : "Mark as done"}
                            </button>
                        )}
                    </div>
                </footer>
            </aside>
        </div>
    );
}
