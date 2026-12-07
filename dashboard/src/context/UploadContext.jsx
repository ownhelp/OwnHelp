"use client";

/**
 * Background document uploads. The queue lives above the pages, so it keeps running while the user
 * navigates. Files are sent one at a time because each one starts its own embedding process on the
 * gateway. The queue is only in memory: a reload or tab close drops files not yet sent, so the
 * browser asks first. Rules are in lib/uploadQueue.mjs; progress is shown by UploadPanel.
 */

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useTenant } from "@/context/TenantContext";
import { uploadTenantDocument } from "@/lib/api";
import {
    addFiles,
    clearFinished,
    nextQueued,
    queueSummary,
    removeItem,
    retryItems,
    updateItem,
    uploadErrorMessage,
} from "@/lib/uploadQueue.mjs";

const UploadContext = createContext(null);

/**
 * Provides { items, summary, uploadsDone, enqueue, retry, remove, clearDone }. uploadsDone counts
 * stored files, so a page can reload its list when it changes. Must sit inside TenantProvider.
 */
export function UploadProvider({ children }) {
    const { activeTenantId } = useTenant();
    const [items, setItems] = useState([]);
    const [uploadsDone, setUploadsDone] = useState(0);
    // The ref is the queue itself, so the upload loop always reads current entries; state mirrors it.
    const queueRef = useRef([]);
    const runningRef = useRef(false);
    const idRef = useRef(0);

    const commit = useCallback((change) => {
        queueRef.current = change(queueRef.current);
        setItems(queueRef.current);
    }, []);

    const run = useCallback(async () => {
        if (runningRef.current) return;
        runningRef.current = true;
        let item = nextQueued(queueRef.current);
        while (item) {
            const { id } = item;
            commit((list) => updateItem(list, id, { status: "uploading", stage: "uploading" }));
            try {
                const result = await uploadTenantDocument({
                    file: item.file,
                    tenantId: item.tenantId,
                    overwrite: item.overwrite,
                    docId: item.target,
                    onStage: (stage) => commit((list) => updateItem(list, id, { stage })),
                });
                commit((list) =>
                    updateItem(list, id, { status: "done", chunks: result?.chunks_created ?? null })
                );
                setUploadsDone((count) => count + 1);
            } catch (err) {
                // One bad file never stops the ones behind it.
                commit((list) => updateItem(list, id, { status: "failed", error: uploadErrorMessage(err) }));
            }
            item = nextQueued(queueRef.current);
        }
        runningRef.current = false;
    }, [commit]);

    const enqueue = useCallback(
        (files, { tenantId, target = "", overwrite = true }) => {
            commit((list) =>
                addFiles(list, files, { tenantId, target, overwrite, makeId: () => (idRef.current += 1) })
            );
            run();
        },
        [commit, run]
    );

    const retry = useCallback(
        (id = null) => {
            commit((list) => retryItems(list, id));
            run();
        },
        [commit, run]
    );

    const remove = useCallback((id) => commit((list) => removeItem(list, id)), [commit]);
    const clearDone = useCallback(() => commit(clearFinished), [commit]);

    // Signing out or switching business drops the other business's entries: this session may no
    // longer upload for it.
    useEffect(() => {
        let cancelled = false;
        Promise.resolve().then(() => {
            if (!cancelled) commit((list) => list.filter((item) => item.tenantId === activeTenantId));
        });
        return () => {
            cancelled = true;
        };
    }, [activeTenantId, commit]);

    const summary = queueSummary(items);
    const busy = summary.active > 0;

    useEffect(() => {
        if (!busy) return undefined;
        const warn = (event) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [busy]);

    return (
        <UploadContext.Provider value={{ items, summary, uploadsDone, enqueue, retry, remove, clearDone }}>
            {children}
        </UploadContext.Provider>
    );
}

export function useUploads() {
    const context = useContext(UploadContext);
    if (!context) {
        throw new Error("useUploads must be used within an UploadProvider");
    }
    return context;
}
