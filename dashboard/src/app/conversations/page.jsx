"use client";

/**
 * Conversation history route ("/conversations"): lets an administrator read the chat turns the
 * gateway recorded for the active business. Recording is opt-in (Profile & Config), so a new
 * business sees an explanation of how to turn it on instead of an empty table. All conversations
 * come from one request per tenant (GET /api/tenants/:id/conversations); the filter and search run
 * in the browser. "Export JSON" saves what is loaded, in the same shape as
 * scripts/export_conversations.py.
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useTenant } from "@/context/TenantContext";
import { deleteTenantConversation, fetchTenantConversations } from "@/lib/api";
import {
    buildExportJson,
    filterConversations,
    historyViewState,
} from "@/lib/conversations.mjs";
import MetricCard from "@/components/MetricCard";
import ConversationList from "@/components/ConversationList";
import ConversationDetailModal from "@/components/ConversationDetailModal";
import ViewSwitch from "@/components/ViewSwitch";
import SimpleConversations from "@/components/simple/SimpleConversations";

const FILTERS = [
    { key: "all", label: "All" },
    { key: "answered", label: "Answered" },
    { key: "escalated", label: "Escalated" },
];

/** "/conversations" shows plain transcripts or the detailed history, by the business's chosen view. */
export default function ConversationsRoute() {
    return <ViewSwitch simple={<SimpleConversations />} detailed={<ConversationsPage />} />;
}

/** Detailed view, no props; reads the active business from TenantContext. */
function ConversationsPage() {
    const { activeTenant, activeTenantId, loading: tenantsLoading } = useTenant();

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [filter, setFilter] = useState("all");
    const [search, setSearch] = useState("");
    const [selectedId, setSelectedId] = useState("");

    const load = useCallback(async (tenantId) => {
        if (!tenantId) return;
        setLoading(true);
        setError(null);
        try {
            setData(await fetchTenantConversations(tenantId));
        } catch (err) {
            setError(err.message || "Failed to load conversations from the gateway.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!activeTenantId) return undefined;
        let cancelled = false;
        (async () => {
            // Deferring one microtask keeps the setState calls out of the effect's synchronous body.
            await Promise.resolve();
            if (cancelled) return;
            setFilter("all");
            setSearch("");
            setSelectedId("");
            setData(null);
            setLoading(true);
            setError(null);
            try {
                const result = await fetchTenantConversations(activeTenantId);
                if (!cancelled) {
                    setData(result);
                    // "?conversation=<id>" (linked from the simple home) opens that conversation. An unknown id opens nothing.
                    setSelectedId(new URLSearchParams(window.location.search).get("conversation") || "");
                }
            } catch (err) {
                if (!cancelled) setError(err.message || "Failed to load conversations from the gateway.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [activeTenantId]);

    const conversations = useMemo(() => (data ? data.conversations : []), [data]);
    const visible = useMemo(
        () => filterConversations(conversations, { filter, search }),
        [conversations, filter, search]
    );
    const summary = data ? data.summary : null;
    const viewState = data
        ? historyViewState({ recordingEnabled: data.recording_enabled, totalTurns: summary.turns })
        : null;
    const selected = conversations.find((c) => c.conversation_id === selectedId) || null;

    const handleExport = () => {
        const blob = new Blob([buildExportJson({ summary, conversations })], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `conversations_${activeTenantId}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const percent = (value) => (typeof value === "number" ? `${Math.round(value * 100)}%` : "—");

    return (
        <div className="min-h-full bg-zinc-950 text-zinc-100">
            <header className="bg-zinc-950 border-b border-zinc-800 px-4 sm:px-6 py-4">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <h1 className="text-lg font-semibold text-zinc-100 break-words">
                                {tenantsLoading ? "Loading Conversations..." : "Conversation History"}
                            </h1>
                            {activeTenantId && (
                                <span className="rounded bg-zinc-900 border border-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
                                    {activeTenantId}
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                            What visitors asked the assistant on the website of{" "}
                            <span className="text-zinc-200 font-medium">
                                {activeTenant?.name || activeTenantId || "the active business"}
                            </span>
                            , and how it answered.
                        </p>
                    </div>
                    <div className="grid grid-cols-2 sm:flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => load(activeTenantId)}
                            disabled={loading || !activeTenantId}
                            className="rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2.5 sm:py-1.5 font-mono text-xs text-zinc-200 disabled:opacity-50 cursor-pointer"
                        >
                            Refresh
                        </button>
                        <button
                            type="button"
                            onClick={handleExport}
                            disabled={viewState !== "has_data"}
                            className="rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2.5 sm:py-1.5 text-xs font-medium text-zinc-200 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                        >
                            Export JSON
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 sm:space-y-6">
                {error && (
                    <div className="rounded border border-red-900 bg-red-950/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-red-200">
                        <div className="text-xs">
                            <p className="font-semibold">Failed to load conversations</p>
                            <p className="font-mono text-red-300 mt-0.5 break-words">{error}</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => load(activeTenantId)}
                            className="shrink-0 rounded border border-red-800 bg-red-900 px-3 py-2 sm:py-1 text-xs font-medium text-white hover:bg-red-800 cursor-pointer"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {viewState === "recording_off" && (
                    <section className="rounded border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6 space-y-3">
                        <h2 className="text-sm font-semibold text-zinc-100">Conversation recording is off</h2>
                        <p className="text-sm text-zinc-300">
                            By default the assistant keeps nothing from visitor chats, except conversations it hands to
                            a person, which appear in the ticket queue. Turn recording on to review every question and
                            answer here.
                        </p>
                        <ol className="list-decimal pl-5 text-sm text-zinc-300 space-y-1">
                            <li>Open <Link href="/profile" className="underline text-zinc-100">Profile &amp; Config</Link>.</li>
                            <li>In <strong>Conversation Recording</strong>, switch on &quot;Record conversations with the assistant&quot;.</li>
                            <li>Select <strong>Save Configuration</strong>.</li>
                        </ol>
                        <p className="text-xs text-zinc-400">
                            Visitors are told: the chat widget shows &quot;This conversation is recorded to improve the
                            assistant.&quot; and only recorded messages are stored. Visitors&apos; e-mail addresses and
                            phone numbers are replaced before saving. Chats from before you switched it on are not
                            available.
                        </p>
                    </section>
                )}

                {viewState === "waiting" && (
                    <section className="rounded border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6 space-y-2">
                        <h2 className="text-sm font-semibold text-zinc-100">Recording is on. No conversations yet.</h2>
                        <p className="text-sm text-zinc-300">
                            Open the chat widget on your website and ask a question. The conversation appears here after
                            you select Refresh.
                        </p>
                    </section>
                )}

                {viewState === "has_data" && (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                            <MetricCard
                                label="Conversations"
                                value={summary.conversations}
                                badge={`${summary.turns} turns`}
                                subtext="recorded in conversation_logs"
                            />
                            <MetricCard
                                label="Handed to a person"
                                value={percent(summary.escalation_rate)}
                                badge={`${summary.escalated} of ${summary.turns} turns`}
                                subtext="assistant escalated the question"
                            />
                            <MetricCard
                                label="Median response time"
                                value={summary.median_latency_ms === null ? "—" : `${(summary.median_latency_ms / 1000).toFixed(1)} s`}
                                badge={`${summary.turns_with_no_retrieved_documents} without documents`}
                                subtext="turns where retrieval found nothing"
                            />
                        </div>

                        {data.truncated && (
                            <p className="rounded border border-amber-900 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                                Showing the most recent turns only. Older ones are kept; export them with
                                scripts/export_conversations.py.
                            </p>
                        )}

                        <div className="rounded border border-zinc-800 bg-zinc-900/40 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="grid grid-cols-3 sm:flex items-center gap-1.5">
                                {FILTERS.map((item) => {
                                    const active = filter === item.key;
                                    return (
                                        <button
                                            key={item.key}
                                            type="button"
                                            onClick={() => setFilter(item.key)}
                                            className={`rounded px-3 py-2.5 sm:py-1.5 text-xs font-medium cursor-pointer border ${
                                                active
                                                    ? "bg-zinc-100 text-zinc-900 border-zinc-100"
                                                    : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                                            }`}
                                        >
                                            {item.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="flex items-center gap-2">
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search questions and answers..."
                                    aria-label="Search conversations"
                                    className="w-full sm:w-72 bg-zinc-900 border border-zinc-800 rounded px-3 py-2.5 sm:py-1.5 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
                                />
                                {search && (
                                    <button
                                        type="button"
                                        onClick={() => setSearch("")}
                                        className="shrink-0 rounded border border-zinc-800 bg-zinc-900 px-3 py-2.5 sm:px-2 sm:py-1.5 font-mono text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer"
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>
                    </>
                )}

                {(viewState === "has_data" || (loading && !data)) && (
                    <ConversationList
                        conversations={visible}
                        loading={loading && !data}
                        selectedId={selectedId}
                        onSelect={(conversation) => setSelectedId(conversation.conversation_id)}
                    />
                )}
            </main>

            <ConversationDetailModal
                conversation={selected}
                onClose={() => setSelectedId("")}
                onDelete={async (conversationId) => {
                    await deleteTenantConversation(activeTenantId, conversationId);
                    setSelectedId("");
                    await load(activeTenantId);
                }}
            />
        </div>
    );
}
