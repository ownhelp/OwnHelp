"use client";

/**
 * Side panel showing the text of one file in plain terms: no IDs, chunk counts or timestamps. The
 * detailed view uses DocumentViewerModal instead.
 */

import React, { useEffect, useState } from "react";
import { fetchTenantDocumentDetail } from "@/lib/api";
import { readableText } from "@/lib/simpleDocuments.mjs";

/** Props: tenantId; file ({ docId, name }); onClose; onReplace (called with the file). */
export default function SimpleDocumentViewer({ tenantId, file, onClose, onReplace }) {
    const [result, setResult] = useState(null);

    useEffect(() => {
        const handleKeyDown = (event) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [onClose]);

    useEffect(() => {
        let cancelled = false;
        fetchTenantDocumentDetail(tenantId, file.docId).then(
            (detail) => {
                if (!cancelled) setResult({ text: readableText(detail.raw_text, detail.format) });
            },
            () => {
                if (!cancelled) setResult({ failed: true });
            }
        );
        return () => {
            cancelled = true;
        };
    }, [tenantId, file.docId]);

    return (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={file.name}
                className="flex h-dvh w-full max-w-2xl flex-col bg-zinc-950 text-zinc-100 sm:border-l border-zinc-800"
                onClick={(event) => event.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3 border-b border-zinc-800 px-4 sm:px-6 py-4">
                    <div className="min-w-0">
                        <h2 className="text-base font-semibold break-words">{file.name}</h2>
                        {file.updated && <p className="text-xs text-zinc-500 mt-1">Added {file.updated}</p>}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="shrink-0 rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-2 text-sm text-zinc-100 cursor-pointer"
                    >
                        Close
                    </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
                    {!result ? (
                        <p className="text-sm text-zinc-400">Loading...</p>
                    ) : result.failed ? (
                        <p className="text-sm text-red-400">We couldn&apos;t open this file. Close it and try again.</p>
                    ) : (
                        <>
                            <p className="text-xs text-zinc-500 mb-3">
                                This is the text your assistant reads. The layout may differ from your original file.
                            </p>
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-200">
                                {result.text}
                            </p>
                        </>
                    )}
                </div>

                <div className="flex justify-end border-t border-zinc-800 px-4 sm:px-6 py-3">
                    <button
                        type="button"
                        onClick={() => onReplace(file)}
                        className="rounded bg-zinc-100 hover:bg-white px-4 py-2 text-sm font-medium text-zinc-900 cursor-pointer"
                    >
                        Replace this file
                    </button>
                </div>
            </div>
        </div>
    );
}
