"use client";

/**
 * Right-hand drawer (full width on phones) showing one recorded conversation turn by turn: the
 * visitor's question, the assistant's answer, what it did (answered or escalated), its confidence,
 * and the documents it cited and retrieved. Props: conversation (renders nothing when falsy),
 * onClose, onDelete (async, takes the conversation id). Escape closes it.
 */

import React, { useEffect } from "react";
import DeleteButton from "@/components/DeleteButton";
import { formatLocalDateTime } from "@/lib/dateTime.mjs";
import { formatConfidence, formatLatency } from "@/lib/conversations.mjs";

export default function ConversationDetailModal({ conversation, onClose, onDelete }) {
    useEffect(() => {
        if (!conversation) return undefined;
        const onKey = (event) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [conversation, onClose]);

    if (!conversation) return null;

    return (
        <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Conversation detail">
            <button
                type="button"
                aria-label="Close conversation detail"
                onClick={onClose}
                className="absolute inset-0 bg-black/60 cursor-default"
            />
            <aside className="relative w-full sm:max-w-xl h-full overflow-y-auto bg-zinc-950 border-l border-zinc-800">
                <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-4 sm:px-5 py-3.5">
                    <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-zinc-100">Conversation</h2>
                        <p className="font-mono text-[11px] text-zinc-500 mt-0.5 break-all">
                            {conversation.conversation_id} · started {formatLocalDateTime(conversation.started_at)}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="shrink-0 rounded border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                    >
                        Close
                    </button>
                </header>

                <div className="p-4 sm:p-5 space-y-5">
                    {conversation.turns.map((turn, index) => {
                        const retrieved = Array.isArray(turn.retrieved) ? turn.retrieved : [];
                        const cited = Array.isArray(turn.cited_sources) ? turn.cited_sources : [];
                        return (
                            <article key={`${turn.created_at}-${index}`} className="space-y-2.5">
                                <p className="font-mono text-[11px] text-zinc-500">
                                    Turn {index + 1} · {formatLocalDateTime(turn.created_at, { seconds: true })}
                                </p>
                                <div className="rounded border border-zinc-800 bg-zinc-900/60 px-3 py-2.5">
                                    <p className="font-mono text-[11px] uppercase text-zinc-500 mb-1">Visitor</p>
                                    <p className="text-sm text-zinc-100 whitespace-pre-wrap break-words">{turn.question}</p>
                                </div>
                                <div className="rounded border border-zinc-800 bg-zinc-950 px-3 py-2.5">
                                    <p className="font-mono text-[11px] uppercase text-zinc-500 mb-1">Assistant</p>
                                    <p className="text-sm text-zinc-200 whitespace-pre-wrap break-words">{turn.answer}</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-400">
                                    <span className={turn.action === "escalate" ? "text-amber-300" : "text-emerald-300"}>
                                        {turn.action === "escalate" ? "escalated" : "answered"}
                                    </span>
                                    <span>confidence {formatConfidence(turn.confidence)}</span>
                                    <span>{formatLatency(turn.latency_ms)}</span>
                                </div>
                                {(cited.length > 0 || retrieved.length > 0) && (
                                    <div className="rounded border border-zinc-800 px-3 py-2 text-xs text-zinc-300 space-y-1">
                                        {cited.length > 0 && (
                                            <p>
                                                <span className="text-zinc-500">Cited:</span> {cited.join(", ")}
                                            </p>
                                        )}
                                        {retrieved.length > 0 && (
                                            <p className="font-mono text-[11px] text-zinc-400 break-words">
                                                Retrieved:{" "}
                                                {retrieved
                                                    .map(
                                                        (item) =>
                                                            `${item.doc_id}${item.section ? ` / ${item.section}` : ""}${
                                                                typeof item.score === "number" ? ` (${item.score.toFixed(2)})` : ""
                                                            }`
                                                    )
                                                    .join("; ")}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </article>
                        );
                    })}

                    <DeleteButton
                        label="Delete conversation"
                        title="Delete this conversation?"
                        message="Every recorded turn of it is removed for good. A ticket opened from the same chat is kept."
                        onDelete={() => onDelete(conversation.conversation_id)}
                    />
                </div>
            </aside>
        </div>
    );
}
