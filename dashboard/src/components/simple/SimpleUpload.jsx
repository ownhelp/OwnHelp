"use client";

/**
 * Plain-wording upload box for the simple view. Chosen files join the background queue
 * (context/UploadContext), where progress and errors are shown. A file with the same name as an
 * existing document replaces it.
 */

import React, { useRef, useState } from "react";
import { useUploads } from "@/context/UploadContext";
import DashboardCard from "@/components/v2/DashboardCard";

/**
 * Props: tenantId; replacing ({ docId, name }, optional: the next file takes this one's place
 * whatever it is called); onCancelReplace; onReplaceQueued (called once the replacement is queued).
 */
export default function SimpleUpload({ tenantId, replacing = null, onCancelReplace, onReplaceQueued }) {
    const { enqueue } = useUploads();
    const inputRef = useRef(null);
    const [message, setMessage] = useState("");
    const [dragActive, setDragActive] = useState(false);

    const add = (fileList) => {
        const files = Array.from(fileList || []);
        if (files.length === 0 || !tenantId) return;
        if (replacing && files.length > 1) {
            setMessage("Choose just one file to replace this one.");
            return;
        }
        setMessage("");
        enqueue(files, { tenantId, target: replacing?.docId || "" });
        if (replacing) onReplaceQueued?.();
    };

    return (
        <DashboardCard title="Add information for your assistant" note="Policies, product details, common questions">
            {replacing && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-900 bg-amber-950/30 px-3 py-2">
                    <p className="text-sm text-amber-200 break-words">
                        The next file you choose will replace &quot;{replacing.name}&quot;.
                    </p>
                    <button
                        type="button"
                        onClick={onCancelReplace}
                        className="text-xs text-zinc-200 underline cursor-pointer"
                    >
                        Cancel
                    </button>
                </div>
            )}
            <div
                onDragOver={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(event) => {
                    event.preventDefault();
                    setDragActive(false);
                    add(event.dataTransfer?.files);
                }}
                className={`rounded border border-dashed px-4 py-6 text-center space-y-3 ${
                    dragActive ? "border-zinc-400 bg-zinc-900/80" : "border-zinc-800"
                }`}
            >
                <p className="text-sm text-zinc-200">
                    {replacing ? "Drag a file here, or choose one" : "Drag files here, or choose them"}
                </p>
                <input
                    ref={inputRef}
                    type="file"
                    accept=".md,.json"
                    multiple={!replacing}
                    className="hidden"
                    onChange={(event) => {
                        add(event.target.files);
                        event.target.value = "";
                    }}
                />
                <button
                    type="button"
                    disabled={!tenantId}
                    onClick={() => inputRef.current?.click()}
                    className="rounded bg-zinc-100 hover:bg-white px-4 py-2.5 sm:py-2 text-sm font-medium text-zinc-900 disabled:opacity-50 cursor-pointer"
                >
                    {replacing ? "Choose a file" : "Choose files"}
                </button>
                <p className="text-xs text-zinc-500">
                    Text files ending in .md or .json. A file with the same name replaces the old one.
                </p>
            </div>
            {message && (
                <p role="alert" className="text-sm text-red-400">
                    {message}
                </p>
            )}
        </DashboardCard>
    );
}
