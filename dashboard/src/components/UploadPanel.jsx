"use client";

/** Floating progress list for background uploads, shown on every page while the queue has entries. */

import React, { useState } from "react";
import { useTenant } from "@/context/TenantContext";
import { useUploads } from "@/context/UploadContext";
import { describeUploadStage } from "@/lib/uploadStream.mjs";
import { plainUploadStage, resolveView } from "@/lib/view.mjs";

function itemText(item, simple) {
    if (item.status === "queued") return "Waiting";
    if (item.status === "failed") return item.error;
    if (item.status === "done") {
        return simple || item.chunks === null ? "Added" : `Added (${item.chunks} chunks)`;
    }
    return simple ? plainUploadStage(item.stage) : describeUploadStage(item.stage, item.name);
}

function headline({ total, done, failed, active }) {
    if (active) return `Adding files: ${done + failed} of ${total} finished`;
    if (failed) return `${failed} ${failed === 1 ? "file" : "files"} couldn't be added`;
    return `${done} ${done === 1 ? "file" : "files"} added`;
}

const COLORS = { queued: "text-zinc-500", uploading: "text-zinc-300", done: "text-emerald-400", failed: "text-red-400" };
const LINK = "text-xs text-zinc-200 underline cursor-pointer";

/** No props; reads the queue from useUploads. */
export default function UploadPanel() {
    const { activeTenant } = useTenant();
    const { items, summary, retry, remove, clearDone } = useUploads();
    const [open, setOpen] = useState(true);
    const simple = resolveView(activeTenant) === "simple";

    if (items.length === 0) return null;

    return (
        // Sits above the bottom edge so it does not cover the settings pages' Save bar.
        <section
            aria-label="File uploads"
            className="fixed bottom-24 left-4 right-4 sm:left-auto sm:right-5 sm:w-96 z-30 rounded border border-zinc-700 bg-zinc-900 text-zinc-100 shadow-lg"
        >
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left cursor-pointer"
            >
                <span role="status" className={`text-sm ${summary.failed && !summary.active ? "text-red-300" : ""}`}>
                    {headline(summary)}
                </span>
                <span className="text-xs text-zinc-400">{open ? "Hide" : "Show"}</span>
            </button>

            {open && (
                <>
                    <ul className="max-h-60 overflow-y-auto divide-y divide-zinc-800 border-t border-zinc-800">
                        {items.map((item) => (
                            <li key={item.id} className="flex items-start justify-between gap-3 px-3 py-2">
                                <div className="min-w-0">
                                    <p className="text-xs text-zinc-100 break-words">{item.name}</p>
                                    <p className={`text-xs mt-0.5 break-words ${COLORS[item.status]}`}>
                                        {itemText(item, simple)}
                                    </p>
                                </div>
                                <div className="flex shrink-0 gap-3">
                                    {item.status === "failed" && item.retryable && (
                                        <button type="button" onClick={() => retry(item.id)} className={LINK}>
                                            Retry
                                        </button>
                                    )}
                                    {item.status !== "uploading" && (
                                        <button
                                            type="button"
                                            onClick={() => remove(item.id)}
                                            aria-label={`Remove ${item.name} from this list`}
                                            className={LINK}
                                        >
                                            {item.status === "queued" ? "Cancel" : "Dismiss"}
                                        </button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 px-3 py-2">
                        <p className="text-xs text-zinc-500">
                            {summary.active ? "You can keep working. Don't close or reload this tab." : ""}
                        </p>
                        <div className="flex gap-3">
                            {summary.retryable > 1 && (
                                <button type="button" onClick={() => retry()} className={LINK}>
                                    Retry all
                                </button>
                            )}
                            {summary.done > 0 && (
                                <button type="button" onClick={clearDone} className={LINK}>
                                    Clear finished
                                </button>
                            )}
                        </div>
                    </div>
                </>
            )}
        </section>
    );
}
