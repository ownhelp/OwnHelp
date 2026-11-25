"use client";

/**
 * List of recorded conversations for the history page. One button row per conversation (first
 * question, time, turn count and whether the assistant handed off); a list rather than a wide
 * table so it reads the same on a phone. Props: conversations, loading, selectedId, onSelect.
 */

import React from "react";
import { formatLocalDateTime } from "@/lib/dateTime.mjs";
import { conversationTitle } from "@/lib/conversations.mjs";

export default function ConversationList({
    conversations = [],
    loading = false,
    selectedId = "",
    onSelect,
}) {
    return (
        <section className="rounded border border-zinc-800 bg-zinc-950">
            <div className="border-b border-zinc-800 px-4 sm:px-5 py-3 flex items-center gap-2.5 bg-zinc-900/40">
                <h2 className="text-sm font-semibold text-zinc-100">Recorded Conversations</h2>
                <span className="rounded bg-zinc-900 border border-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-300">
                    {conversations.length}
                </span>
            </div>

            {loading ? (
                <div className="p-8 text-center font-mono text-xs text-zinc-400">
                    Loading recorded conversations...
                </div>
            ) : conversations.length === 0 ? (
                <div className="p-8 text-center">
                    <p className="text-sm font-medium text-zinc-300">
                        No conversations match the current filter.
                    </p>
                    <p className="font-mono text-xs text-zinc-500 mt-1">
                        Adjust the filter or search box above.
                    </p>
                </div>
            ) : (
                <ul className="divide-y divide-zinc-800">
                    {conversations.map((conversation) => {
                        const selected = conversation.conversation_id === selectedId;
                        return (
                            <li key={conversation.conversation_id}>
                                <button
                                    type="button"
                                    onClick={() => onSelect(conversation)}
                                    aria-current={selected ? "true" : undefined}
                                    className={`w-full text-left px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 cursor-pointer hover:bg-zinc-900/60 ${
                                        selected ? "bg-zinc-900" : ""
                                    }`}
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm text-zinc-100 truncate">
                                            {conversationTitle(conversation)}
                                        </p>
                                        <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
                                            {conversation.conversation_id} ·{" "}
                                            {formatLocalDateTime(conversation.started_at)}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                                        <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-zinc-300">
                                            {conversation.turn_count} {conversation.turn_count === 1 ? "turn" : "turns"}
                                        </span>
                                        {conversation.escalated ? (
                                            <span className="rounded border border-amber-800/80 bg-amber-950/40 px-2 py-0.5 text-amber-300">
                                                escalated
                                            </span>
                                        ) : (
                                            <span className="rounded border border-emerald-800/80 bg-zinc-900 px-2 py-0.5 text-emerald-300">
                                                answered
                                            </span>
                                        )}
                                    </div>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
