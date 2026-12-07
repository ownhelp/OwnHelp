/** The "what customers ask" lists on the simple home: most-cited documents and handed-off questions. */

import React from "react";
import Link from "next/link";
import { formatLocalDateTime } from "@/lib/dateTime.mjs";
import { friendlyFileName } from "@/lib/simpleTickets.mjs";

/** Props: documents = [{ name, count }] from topCitedDocuments(). */
export function TopDocuments({ documents }) {
    return (
        <ol className="divide-y divide-zinc-800">
            {documents.map((document) => (
                <li key={document.name} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate text-sm text-zinc-200" title={document.name}>
                        {friendlyFileName(document.name)}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-zinc-400">
                        {document.count} {document.count === 1 ? "answer" : "answers"}
                    </span>
                </li>
            ))}
        </ol>
    );
}

/** Props: questions = [{ conversationId, question, askedAt }] from handedOffQuestions(). */
export function UnansweredQuestions({ questions }) {
    return (
        <ul className="divide-y divide-zinc-800">
            {questions.map((item, index) => (
                <li key={`${item.conversationId}-${item.askedAt}-${index}`}>
                    <Link
                        href={`/conversations?conversation=${encodeURIComponent(item.conversationId)}`}
                        className="block py-2.5 hover:bg-zinc-900/60"
                    >
                        <p className="text-sm text-zinc-100 line-clamp-2 break-words">{item.question}</p>
                        <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
                            {formatLocalDateTime(item.askedAt)} · view conversation
                        </p>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
