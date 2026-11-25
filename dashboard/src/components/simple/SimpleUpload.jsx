"use client";

/**
 * Plain-wording upload box for the simple view. Same gateway upload as the detailed FileDropzone; a
 * file with the same name as an existing document replaces it.
 */

import React, { useRef, useState } from "react";
import { uploadTenantDocument } from "@/lib/api";
import { plainUploadStage } from "@/lib/view.mjs";
import DashboardCard from "@/components/v2/DashboardCard";

/** Props: tenantId; onUploaded (called after a file is stored, to refresh the figures). */
export default function SimpleUpload({ tenantId, onUploaded }) {
    const inputRef = useRef(null);
    const [status, setStatus] = useState({ tone: "idle", text: "" });
    const [dragActive, setDragActive] = useState(false);
    const busy = status.tone === "busy";

    const upload = async (file) => {
        if (!file || !tenantId || busy) return;
        if (!/\.(md|json)$/i.test(file.name)) {
            setStatus({ tone: "error", text: "That file type isn't supported. Use a .md or .json file." });
            return;
        }
        setStatus({ tone: "busy", text: plainUploadStage("uploading") });
        try {
            await uploadTenantDocument({
                file,
                tenantId,
                overwrite: true,
                onStage: (stage) => setStatus({ tone: "busy", text: plainUploadStage(stage) }),
            });
            setStatus({ tone: "done", text: `Done. Your assistant can now use ${file.name}.` });
            onUploaded?.();
        } catch (err) {
            setStatus({ tone: "error", text: `That didn't work: ${err.message || "please try again."}` });
        }
    };

    const colors = { busy: "text-zinc-300", done: "text-emerald-400", error: "text-red-400" };

    return (
        <DashboardCard title="Add information for your assistant" note="Policies, product details, common questions">
            <div
                onDragOver={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(event) => {
                    event.preventDefault();
                    setDragActive(false);
                    upload(event.dataTransfer?.files?.[0]);
                }}
                className={`rounded border border-dashed px-4 py-6 text-center space-y-3 ${
                    dragActive ? "border-zinc-400 bg-zinc-900/80" : "border-zinc-800"
                }`}
            >
                <p className="text-sm text-zinc-200">Drag a file here, or choose one</p>
                <input
                    ref={inputRef}
                    type="file"
                    accept=".md,.json"
                    className="hidden"
                    onChange={(event) => {
                        upload(event.target.files?.[0]);
                        event.target.value = "";
                    }}
                />
                <button
                    type="button"
                    disabled={busy || !tenantId}
                    onClick={() => inputRef.current?.click()}
                    className="rounded bg-zinc-100 hover:bg-white px-4 py-2.5 sm:py-2 text-sm font-medium text-zinc-900 disabled:opacity-50 cursor-pointer"
                >
                    {busy ? "Working..." : "Choose a file"}
                </button>
                <p className="text-xs text-zinc-500">
                    Text files ending in .md or .json. A file with the same name replaces the old one.
                </p>
            </div>
            {status.text && (
                <p role="status" className={`text-sm break-words ${colors[status.tone] || "text-zinc-300"}`}>
                    {status.text}
                </p>
            )}
        </DashboardCard>
    );
}
