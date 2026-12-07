"use client";

/**
 * "Needs your reply": the simple view of "/tickets". A list of customer questions the assistant
 * passed on, in plain words, opening SimpleTicketDrawer. Same gateway calls as the detailed queue.
 */

import React, { useCallback, useEffect, useState } from "react";
import { useTenant } from "@/context/TenantContext";
import { deleteTicket, fetchTenantTickets, updateTicketStatus } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/dateTime.mjs";
import { TICKET_TABS, filterTickets, plainText, ticketState } from "@/lib/simpleTickets.mjs";
import SimpleTicketDrawer from "@/components/simple/SimpleTicketDrawer";

async function loadTickets(tenantId) {
    try {
        return { tenantId, tickets: await fetchTenantTickets(tenantId, { status: "all" }), error: "" };
    } catch (err) {
        return { tenantId, tickets: [], error: err.message || "Please try again." };
    }
}

/** Page component, no props; reads the active business from TenantContext. */
export default function SimpleTickets() {
    const { activeTenant, activeTenantId } = useTenant();
    const [result, setResult] = useState(null);
    const [tab, setTab] = useState("todo");
    const [search, setSearch] = useState("");
    const [selectedId, setSelectedId] = useState("");
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");

    useEffect(() => {
        if (!activeTenantId) return undefined;
        let cancelled = false;
        loadTickets(activeTenantId).then((next) => {
            if (!cancelled) setResult(next);
        });
        return () => {
            cancelled = true;
        };
    }, [activeTenantId]);

    const refresh = async () => setResult(await loadTickets(activeTenantId));

    const close = useCallback(() => {
        setSelectedId("");
        setSaveError("");
    }, []);

    // Never show one business's questions under another while the next one is loading.
    const data = result && result.tenantId === activeTenantId ? result : null;
    const tickets = data?.tickets || [];
    const visible = filterTickets(tickets, { tab, search });
    const selected = tickets.find((t) => t.ticket_id === selectedId) || null;

    const save = async (changes) => {
        setSaving(true);
        setSaveError("");
        try {
            const updated = await updateTicketStatus(selectedId, changes);
            setResult((prev) => ({
                ...prev,
                tickets: prev.tickets.map((t) => (t.ticket_id === updated.ticket_id ? updated : t)),
            }));
        } catch (err) {
            setSaveError(err.message || "Please try again.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="min-h-full bg-zinc-950 text-zinc-100">
            <header className="border-b border-zinc-800 px-4 sm:px-6 py-4">
                <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
                    <div>
                        <h1 className="text-lg font-semibold">Needs your reply</h1>
                        <p className="text-sm text-zinc-400 mt-1">Questions your assistant passed on to you.</p>
                    </div>
                    <button
                        type="button"
                        onClick={refresh}
                        disabled={!data}
                        className="shrink-0 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2.5 sm:py-1.5 text-xs text-zinc-200 disabled:opacity-50 cursor-pointer"
                    >
                        Refresh
                    </button>
                </div>
            </header>

            <main className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex gap-1.5">
                        {TICKET_TABS.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                aria-pressed={tab === item.key}
                                onClick={() => setTab(item.key)}
                                className={`rounded border px-3 py-2 sm:py-1.5 text-sm cursor-pointer ${
                                    tab === item.key
                                        ? "bg-zinc-100 text-zinc-900 border-zinc-100"
                                        : "bg-zinc-900 text-zinc-300 border-zinc-800"
                                }`}
                            >
                                {item.label} ({filterTickets(tickets, { tab: item.key }).length})
                            </button>
                        ))}
                    </div>
                    <input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search"
                        aria-label="Search questions"
                        className="w-full sm:w-64 rounded border border-zinc-800 bg-zinc-900 px-3 py-2 sm:py-1.5 text-sm text-zinc-100 focus:border-zinc-600 focus:outline-none"
                    />
                </div>

                {!data ? (
                    <p className="text-sm text-zinc-400">Loading...</p>
                ) : data.error ? (
                    <p className="rounded border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200 break-words">
                        We couldn&apos;t load your questions. {data.error}
                    </p>
                ) : visible.length === 0 ? (
                    <p className="rounded border border-dashed border-zinc-800 px-4 py-8 text-center text-sm text-zinc-400">
                        {search
                            ? "Nothing matches your search."
                            : tab === "todo"
                              ? "You're all caught up."
                              : "Nothing here yet."}
                    </p>
                ) : (
                    <ul className="space-y-3">
                        {visible.map((ticket) => {
                            const state = ticketState(ticket.status);
                            const email = ticket.customer_contact?.email;
                            return (
                                <li key={ticket.ticket_id}>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedId(ticket.ticket_id)}
                                        className="w-full rounded-lg border border-zinc-800 bg-zinc-900/40 hover:bg-zinc-900 p-4 text-left space-y-2 cursor-pointer"
                                    >
                                        <p className="text-sm text-zinc-100 line-clamp-2 break-words">
                                            {plainText(ticket.question)}
                                        </p>
                                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                                            <span className={state.group === "done" ? "text-emerald-400" : "text-amber-300"}>
                                                {state.label}
                                            </span>
                                            <span>{formatLocalDateTime(ticket.created_at)}</span>
                                            <span className="break-all">{email ? `Reply to ${email}` : "No email left"}</span>
                                        </p>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </main>

            {selected && (
                <SimpleTicketDrawer
                    key={selected.ticket_id}
                    ticket={selected}
                    businessName={activeTenant?.name}
                    saving={saving}
                    error={saveError}
                    onClose={close}
                    onSave={save}
                    onDelete={async () => {
                        const ticketId = selected.ticket_id;
                        await deleteTicket(ticketId);
                        close();
                        setResult((prev) => ({
                            ...prev,
                            tickets: prev.tickets.filter((t) => t.ticket_id !== ticketId),
                        }));
                    }}
                />
            )}
        </div>
    );
}
