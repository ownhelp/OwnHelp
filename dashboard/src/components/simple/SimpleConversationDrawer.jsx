"use client";

/**
 * Side panel (full width on phones) showing one recorded chat as plain bubbles, with a delete
 * button. Escape closes it.
 */

import React, { useEffect } from "react";
import DeleteButton from "@/components/DeleteButton";
import Link from "next/link";
import { formatLocalDateTime } from "@/lib/dateTime.mjs";
import { transcriptTurns } from "@/lib/simpleConversations.mjs";

/** Props: conversation (required), onClose, onDelete (async). */
export default function SimpleConversationDrawer({ conversation, onClose, onDelete }) {
    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    return (
        <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Conversation">
            <button
                type="button"
                aria-label="Close conversation"
                onClick={onClose}
                className="absolute inset-0 bg-black/60 cursor-default"
            />
            <aside className="relative w-full sm:max-w-xl h-full overflow-y-auto bg-zinc-950 border-l border-zinc-800">
                <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-4 sm:px-6 py-4">
                    <div>
                        <h2 className="text-base font-semibold text-zinc-100">Conversation</h2>
                        <p className="text-xs text-zinc-500 mt-0.5">
                            Started {formatLocalDateTime(conversation.started_at)}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                    >
                        Close
                    </button>
                </header>

                <div className="p-4 sm:p-6 space-y-6">
                    {transcriptTurns(conversation).map((turn, index) => (
                        <div key={`${turn.askedAt}-${index}`} className="space-y-3">
                            <Bubble who="Customer" text={turn.question} />
                            <Bubble who="Your assistant" text={turn.answer} assistant />
                            {turn.passedOn && (
                                <p className="ml-8 text-xs text-amber-300">
                                    Your assistant passed this one to you.{" "}
                                    <Link href="/tickets" className="underline">
                                        See Needs your reply
                                    </Link>
                                </p>
                            )}
                        </div>
                    ))}

                    <DeleteButton
                        label="Delete this conversation"
                        title="Delete this conversation?"
                        message="This saved chat is removed for good. If the question is also under Needs your reply, it stays there."
                        onDelete={onDelete}
                        className="px-4 py-2.5 sm:py-2 text-sm"
                    />
                </div>
            </aside>
        </div>
    );
}

function Bubble({ who, text, assistant = false }) {
    return (
        <div className={assistant ? "ml-8" : "mr-8"}>
            <p className="text-xs text-zinc-500 mb-1">{who}</p>
            <p
                className={`rounded-lg px-3.5 py-2.5 text-sm text-zinc-100 whitespace-pre-wrap break-words ${
                    assistant ? "border border-zinc-800" : "bg-zinc-800"
                }`}
            >
                {text}
            </p>
        </div>
    );
}
