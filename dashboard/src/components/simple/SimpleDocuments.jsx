"use client";

/**
 * "Your files": the simple view's list of what the assistant can read, with add, view, replace and
 * delete.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTenant } from "@/context/TenantContext";
import { useUploads } from "@/context/UploadContext";
import { deleteTenantDocument, fetchTenantDocuments } from "@/lib/api";
import DeleteButton from "@/components/DeleteButton";
import { fileRows } from "@/lib/simpleDocuments.mjs";
import DashboardCard, { EmptyState } from "@/components/v2/DashboardCard";
import SimpleUpload from "@/components/simple/SimpleUpload";
import SimpleDocumentViewer from "@/components/simple/SimpleDocumentViewer";

async function loadFiles(tenantId) {
    try {
        return { tenantId, files: fileRows(await fetchTenantDocuments(tenantId)), failed: false };
    } catch {
        return { tenantId, files: null, failed: true };
    }
}

/** Page component, no props; reads the active business from TenantContext. */
export default function SimpleDocuments() {
    const { activeTenantId } = useTenant();
    // Keyed so an open file, a pending replacement or a message never carries over to another business.
    return activeTenantId ? <Files key={activeTenantId} tenantId={activeTenantId} /> : null;
}

function Files({ tenantId }) {
    const { uploadsDone } = useUploads();
    const [data, setData] = useState(null);
    const [viewing, setViewing] = useState(null);
    const [replacing, setReplacing] = useState(null);
    const uploadRef = useRef(null);

    const refresh = useCallback(async () => {
        setData(await loadFiles(tenantId));
    }, [tenantId]);

    useEffect(() => {
        let cancelled = false;
        loadFiles(tenantId).then((next) => {
            if (!cancelled) setData(next);
        });
        return () => {
            cancelled = true;
        };
    }, [tenantId, uploadsDone]);

    const closeViewer = useCallback(() => setViewing(null), []);

    const startReplace = (file) => {
        setViewing(null);
        setReplacing(file);
        uploadRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    const remove = async (file) => {
        await deleteTenantDocument(tenantId, file.docId);
        setReplacing((current) => (current?.docId === file.docId ? null : current));
        await refresh();
    };

    const button =
        "rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3 py-2 sm:py-1.5 text-xs text-zinc-100 cursor-pointer";

    return (
        <div className="min-h-full bg-zinc-950 text-zinc-100">
            <header className="border-b border-zinc-800 px-4 sm:px-6 py-4">
                <div className="max-w-3xl mx-auto">
                    <h1 className="text-lg font-semibold">Your files</h1>
                    <p className="text-sm text-zinc-400 mt-1">What your assistant reads to answer questions.</p>
                </div>
            </header>

            <main className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
                <div ref={uploadRef}>
                    <SimpleUpload
                        tenantId={tenantId}
                        replacing={replacing}
                        onCancelReplace={() => setReplacing(null)}
                        onReplaceQueued={() => setReplacing(null)}
                    />
                </div>

                <DashboardCard title="Files your assistant can use">
                    {!data ? (
                        <p className="text-sm text-zinc-400">Loading...</p>
                    ) : data.failed ? (
                        <div className="space-y-2">
                            <p className="text-sm text-red-400">We couldn&apos;t load your files.</p>
                            <button type="button" onClick={refresh} className={button}>
                                Try again
                            </button>
                        </div>
                    ) : data.files.length === 0 ? (
                        <EmptyState message="No files yet. Add one above." />
                    ) : (
                        <ul className="divide-y divide-zinc-800">
                            {data.files.map((file) => (
                                <li
                                    key={file.docId}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-3"
                                >
                                    <div className="min-w-0">
                                        <p className="text-sm text-zinc-100 break-words">{file.name}</p>
                                        {file.updated && (
                                            <p className="text-xs text-zinc-500 mt-0.5">Added {file.updated}</p>
                                        )}
                                    </div>
                                    <div className="flex shrink-0 gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setViewing(file)}
                                            aria-label={`View ${file.name}`}
                                            className={button}
                                        >
                                            View
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => startReplace(file)}
                                            aria-label={`Replace ${file.name}`}
                                            className={button}
                                        >
                                            Replace
                                        </button>
                                        <DeleteButton
                                            name={file.name}
                                            title={`Delete "${file.name}"?`}
                                            message="Your assistant will stop using this file. To get it back, add the file again."
                                            onDelete={() => remove(file)}
                                        />
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </DashboardCard>
            </main>

            {viewing && (
                <SimpleDocumentViewer
                    key={viewing.docId}
                    tenantId={tenantId}
                    file={viewing}
                    onClose={closeViewer}
                    onReplace={startReplace}
                />
            )}
        </div>
    );
}
