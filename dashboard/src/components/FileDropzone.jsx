"use client";

/**
 * Drag-and-drop / file-picker for .md and .json knowledge documents. Chosen files join the
 * background queue (context/UploadContext), where stages and errors are shown.
 */

import React, { useRef, useState } from "react";

/**
 * Props: tenantId; onAddFiles(files, { overwrite, target }); targetDocId (when set, one file replaces
 * that document and overwrite is forced on); onClearTargetDocId (clears that target).
 */
export default function FileDropzone({
    tenantId,
    onAddFiles,
    targetDocId = "",
    onClearTargetDocId,
}) {
    const fileInputRef = useRef(null);
    const [dragActive, setDragActive] = useState(false);
    const [overwrite, setOverwrite] = useState(true);
    const [message, setMessage] = useState("");

    const addFiles = (fileList) => {
        const files = Array.from(fileList || []);
        if (files.length === 0 || !tenantId) return;
        if (targetDocId && files.length > 1) {
            setMessage(`Choose a single file to replace '${targetDocId}'.`);
            return;
        }
        setMessage("");
        onAddFiles(files, { overwrite: targetDocId ? true : overwrite, target: targetDocId });
        if (targetDocId) onClearTargetDocId?.();
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!dragActive) setDragActive(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);
        addFiles(e.dataTransfer?.files);
    };

    const handleFileSelect = (e) => {
        addFiles(e.target.files);
        e.target.value = "";
    };

    return (
        <section className="rounded border border-zinc-800 bg-zinc-950">
            <div className="border-b border-zinc-800 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 bg-zinc-900/40">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-sm font-semibold text-zinc-100">
                        Document Ingestion Pipeline
                    </h2>
                    <span className="rounded bg-zinc-900 border border-zinc-800 px-2 py-0.5 font-mono text-xs text-zinc-400">
                        .md / .json
                    </span>
                    {targetDocId && (
                        <span className="inline-flex max-w-full items-center gap-2 break-all rounded bg-zinc-800 border border-zinc-700 px-2 py-0.5 font-mono text-xs text-zinc-100">
                            target doc_id: {targetDocId}
                            {onClearTargetDocId && (
                                <button
                                    type="button"
                                    onClick={onClearTargetDocId}
                                    className="text-zinc-400 hover:text-zinc-100 ml-1 cursor-pointer"
                                    title="Clear target doc_id"
                                >
                                    ×
                                </button>
                            )}
                        </span>
                    )}
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={targetDocId ? true : overwrite}
                        disabled={Boolean(targetDocId)}
                        onChange={(e) => setOverwrite(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-zinc-700 bg-zinc-900 accent-zinc-200 cursor-pointer"
                    />
                    <span>Overwrite if document already exists</span>
                </label>
            </div>

            <div className="p-4 sm:p-5">
                <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`rounded border border-dashed px-4 sm:px-6 py-6 sm:py-7 text-center transition-colors ${
                        dragActive
                            ? "border-zinc-400 bg-zinc-900/80"
                            : "border-zinc-800 hover:border-zinc-700 bg-zinc-900/25"
                    }`}
                >
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".md,.json"
                        multiple={!targetDocId}
                        onChange={handleFileSelect}
                        disabled={!tenantId}
                        className="hidden"
                    />

                    <p className="text-sm text-zinc-200 font-medium">
                        {targetDocId
                            ? `Drop replacement file for '${targetDocId}' or browse from disk`
                            : "Drop Markdown (.md) or JSON (.json) documents here"}
                    </p>
                    <p className="hidden sm:block break-words font-mono text-xs text-zinc-500 mt-1">
                        POST /api/documents/upload → scripts.ingest_uploaded_document → {tenantId || "tenant"}.doc_vectors
                    </p>

                    <div className="mt-4 flex items-center justify-center gap-3">
                        <button
                            type="button"
                            disabled={!tenantId}
                            onClick={() => fileInputRef.current?.click()}
                            className="w-full sm:w-auto rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3.5 py-2.5 sm:py-1.5 text-xs font-medium text-zinc-100 disabled:opacity-50 cursor-pointer transition-colors"
                        >
                            Browse Files
                        </button>
                    </div>
                </div>

                {message && (
                    <p role="alert" className="mt-3 font-mono text-xs text-red-400 break-words">
                        {message}
                    </p>
                )}
            </div>
        </section>
    );
}
