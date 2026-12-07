"use client";

/**
 * "Conversations": the simple view of "/conversations". Recorded chats in plain words, opening
 * SimpleConversationDrawer. Same gateway call as the detailed history; the JSON export stays there.
 */

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTenant } from "@/context/TenantContext";
import { deleteTenantConversation, fetchTenantConversations } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/dateTime.mjs";
import { filterConversations, historyViewState } from "@/lib/conversations.mjs";
import { CONVERSATION_TABS, conversationHeading, questionCount } from "@/lib/simpleConversations.mjs";
import SimpleConversationDrawer from "@/components/simple/SimpleConversationDrawer";

async function loadConversations(tenantId) {
    try {
        return { tenantId, history: await fetchTenantConversations(tenantId), error: "" };
    } catch (err) {
        return { tenantId, history: null, error: err.message || "Please try again." };
    }
}

/** Page component, no props; reads the active business from TenantContext. */
export default function SimpleConversations() {
    const { activeTenantId } = useTenant();
    const [result, setResult] = useState(null);
    const [tab, setTab] = useState("all");
    const [search, setSearch] = useState("");
    const [selectedId, setSelectedId] = useState("");

    useEffect(() => {
        if (!activeTenantId) return undefined;
        let cancelled = false;
        loadConversations(activeTenantId).then((next) => {
            if (cancelled) return;
            setResult(next);
            // "?conversation=<id>" (linked from the simple home) opens that conversation.
            setSelectedId(new URLSearchParams(window.location.search).get("conversation") || "");
        });
        return () => {
            cancelled = true;
        };
    }, [activeTenantId]);

    const refresh = async () => setResult(await loadConversations(activeTenantId));
    const close = useCallback(() => setSelectedId(""), []);

    // Never show one business's chats under another while the next one is loading.
    const data = result && result.tenantId === activeTenantId ? result : null;
    const history = data?.history;
    const conversations = history?.conversations || [];
    const viewState = history
        ? historyViewState({ recordingEnabled: history.recording_enabled, totalTurns: history.summary.turns })
        : "";
    const visible = filterConversations(conversations, { filter: tab, search });
    const selected = conversations.find((c) => c.conversation_id === selectedId) || null;

    return (
        <div className="min-h-full bg-zinc-950 text-zinc-100">
            <header className="border-b border-zinc-800 px-4 sm:px-6 py-4">
                <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
                    <div>
                        <h1 className="text-lg font-semibold">Conversations</h1>
                        <p className="text-sm text-zinc-400 mt-1">What customers asked and how your assistant replied.</p>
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
                {!data ? (
                    <p className="text-sm text-zinc-400">Loading...</p>
                ) : data.error ? (
                    <p className="rounded border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200 break-words">
                        We couldn&apos;t load your conversations. {data.error}
                    </p>
                ) : viewState === "recording_off" ? (
                    <section className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-5 space-y-3">
                        <h2 className="text-sm font-semibold">Chats are not being saved</h2>
                        <p className="text-sm text-zinc-300">
                            Turn on &quot;Keep a copy of chats so you can read them&quot; in{" "}
                            <Link href="/profile" className="underline text-zinc-100">
                                Settings
                            </Link>
                            , then press Save. Only chats from then on will appear here.
                        </p>
                        <p className="text-xs text-zinc-500">
                            Visitors are told in the chat box, and their email addresses and phone numbers are hidden
                            before anything is saved.
                        </p>
                    </section>
                ) : viewState === "waiting" ? (
                    <p className="rounded border border-dashed border-zinc-800 px-4 py-8 text-center text-sm text-zinc-400">
                        No chats yet. Ask a question in the chat box on your website, then press Refresh.
                    </p>
                ) : (
                    <>
                        {!history.recording_enabled && (
                            <p className="rounded border border-amber-900 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                                New chats are not being saved. You can turn that back on in{" "}
                                <Link href="/profile" className="underline">
                                    Settings
                                </Link>
                                .
                            </p>
                        )}
                        {history.truncated && (
                            <p className="text-xs text-zinc-500">Only your most recent chats are shown.</p>
                        )}

                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="flex flex-wrap gap-1.5">
                                {CONVERSATION_TABS.map((item) => (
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
                                        {item.label} ({filterConversations(conversations, { filter: item.key }).length})
                                    </button>
                                ))}
                            </div>
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search"
                                aria-label="Search conversations"
                                className="w-full sm:w-64 rounded border border-zinc-800 bg-zinc-900 px-3 py-2 sm:py-1.5 text-sm text-zinc-100 focus:border-zinc-600 focus:outline-none"
                            />
                        </div>

                        {visible.length === 0 ? (
                            <p className="rounded border border-dashed border-zinc-800 px-4 py-8 text-center text-sm text-zinc-400">
                                {search ? "Nothing matches your search." : "Nothing here yet."}
                            </p>
                        ) : (
                            <ul className="space-y-3">
                                {visible.map((conversation) => (
                                    <li key={conversation.conversation_id}>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedId(conversation.conversation_id)}
                                            className="w-full rounded-lg border border-zinc-800 bg-zinc-900/40 hover:bg-zinc-900 p-4 text-left space-y-2 cursor-pointer"
                                        >
                                            <p className="text-sm text-zinc-100 line-clamp-2 break-words">
                                                {conversationHeading(conversation)}
                                            </p>
                                            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                                                <span className={conversation.escalated ? "text-amber-300" : "text-emerald-400"}>
                                                    {conversation.escalated ? "Passed to you" : "Answered"}
                                                </span>
                                                <span>{formatLocalDateTime(conversation.started_at)}</span>
                                                <span>{questionCount(conversation)}</span>
                                            </p>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </main>

            {selected && (
                <SimpleConversationDrawer
                    conversation={selected}
                    onClose={close}
                    onDelete={async () => {
                        await deleteTenantConversation(activeTenantId, selected.conversation_id);
                        close();
                        await refresh();
                    }}
                />
            )}
        </div>
    );
}
