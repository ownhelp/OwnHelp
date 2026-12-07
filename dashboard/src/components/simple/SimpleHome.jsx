"use client";

/**
 * Home page of the simple view: is the assistant set up, what are customers asking, and a box to
 * add information. It loads documents, tickets and recorded conversations with the existing gateway
 * calls and derives everything in the browser (lib/analytics.mjs). Each request may fail on its own;
 * the other cards still show. Chat figures exist only with conversation recording turned on.
 */

import React, { useState, useEffect, useCallback } from "react";
import { useTenant } from "@/context/TenantContext";
import { useUploads } from "@/context/UploadContext";
import { fetchTenantConversations, fetchTenantDocuments, fetchTenantTickets } from "@/lib/api";
import {
    WINDOW_DAYS,
    chatStats,
    conversationsPerDay,
    documentTotals,
    handedOffQuestions,
    setupSteps,
    ticketCounts,
    topCitedDocuments,
} from "@/lib/analytics.mjs";
import MetricCard from "@/components/MetricCard";
import DashboardCard, { EmptyState } from "@/components/v2/DashboardCard";
import SetupChecklist from "@/components/v2/SetupChecklist";
import ActivityBars from "@/components/v2/ActivityBars";
import { TopDocuments, UnansweredQuestions } from "@/components/v2/CustomerQuestions";
import SimpleUpload from "@/components/simple/SimpleUpload";

async function loadHome(tenantId) {
    const results = await Promise.allSettled([
        fetchTenantDocuments(tenantId),
        fetchTenantTickets(tenantId),
        fetchTenantConversations(tenantId),
    ]);
    const [documents, tickets, history] = results.map((r) => (r.status === "fulfilled" ? r.value : null));
    const failed = results.some((r) => r.status === "rejected");
    return { tenantId, documents, tickets, history, failed };
}

/** Page component, no props; reads the active business from TenantContext. */
export default function SimpleHome() {
    const { activeTenant, activeTenantId } = useTenant();
    const { uploadsDone } = useUploads();
    const [result, setResult] = useState(null);
    const [refreshing, setRefreshing] = useState(false);

    const refresh = useCallback(async () => {
        if (!activeTenantId) return;
        setRefreshing(true);
        try {
            setResult(await loadHome(activeTenantId));
        } finally {
            setRefreshing(false);
        }
    }, [activeTenantId]);

    useEffect(() => {
        if (!activeTenantId) return undefined;
        let cancelled = false;
        loadHome(activeTenantId).then((next) => {
            if (!cancelled) setResult(next);
        });
        return () => {
            cancelled = true;
        };
    }, [activeTenantId, uploadsDone]);

    // Never show one business's figures under another while the next one is loading.
    const data = result && result.tenantId === activeTenantId ? result : null;

    return (
        <div className="min-h-full bg-zinc-950 text-zinc-100">
            <header className="border-b border-zinc-800 px-4 sm:px-6 py-4">
                <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-lg font-semibold break-words">
                            {activeTenant?.name || "Your assistant"}
                        </h1>
                        <p className="text-sm text-zinc-400 mt-1">How your assistant is doing.</p>
                    </div>
                    <button
                        type="button"
                        onClick={refresh}
                        disabled={refreshing || !data}
                        className="shrink-0 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2.5 sm:py-1.5 text-xs text-zinc-200 disabled:opacity-50 cursor-pointer"
                    >
                        {refreshing ? "Refreshing..." : "Refresh"}
                    </button>
                </div>
            </header>

            <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 sm:space-y-6">
                {data ? (
                    <HomeBody data={data} tenant={activeTenant} />
                ) : (
                    <p className="text-sm text-zinc-400">Loading...</p>
                )}
            </main>
        </div>
    );
}

function HomeBody({ data, tenant }) {
    const { documents, tickets, history, failed } = data;
    const conversations = history?.conversations || [];
    const stats = chatStats(conversations);
    const totals = documentTotals(documents);
    const counts = ticketCounts(tickets);
    const topDocuments = topCitedDocuments(conversations);
    const unanswered = handedOffQuestions(conversations);
    const hasHistory = conversations.length > 0;
    const recordingOff = history ? history.recording_enabled !== true : false;
    const percent = (value) => (value === null ? "—" : `${Math.round(value * 100)}%`);

    // One shared reason why there is nothing to chart yet, with the single next action.
    const chatEmpty = !history
        ? { message: "We couldn't load your conversations. Select Refresh to try again." }
        : !hasHistory && recordingOff
          ? {
                message: "Saving conversations is off, so there is nothing to show here yet.",
                href: "/profile",
                action: "Turn it on in Settings",
            }
          : !hasHistory
            ? { message: "No conversations yet. Try asking a question in the chat box on your website." }
            : null;

    return (
        <>
            {failed && (
                <p className="rounded border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-200">
                    Some information couldn&apos;t be loaded. Select Refresh to try again.
                </p>
            )}

            <SetupChecklist steps={setupSteps({ documents, tenant, history })} />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <MetricCard
                    label="Files"
                    value={documents ? totals.documents : "—"}
                    subtext="see Your files"
                />
                <MetricCard
                    label="Conversations"
                    value={history ? stats.conversations : "—"}
                    subtext={`in the last ${WINDOW_DAYS} days`}
                />
                <MetricCard
                    label="Questions needing you"
                    value={percent(stats.handoffRate)}
                    subtext={`of questions, last ${WINDOW_DAYS} days`}
                />
                <MetricCard
                    label="Waiting for your reply"
                    value={tickets ? counts.pending : "—"}
                    subtext="see Needs your reply"
                />
            </div>

            <SimpleUpload tenantId={tenant?.tenant_id} />

            {hasHistory && recordingOff && (
                <p className="rounded border border-amber-900 bg-amber-950/30 px-3 py-2 text-sm text-amber-200">
                    Saving conversations is now off. These figures cover only what was saved earlier.
                </p>
            )}

            <DashboardCard title="Conversations per day" note={`Last ${WINDOW_DAYS} days`}>
                {chatEmpty ? <EmptyState {...chatEmpty} /> : <ActivityBars days={conversationsPerDay(conversations)} />}
            </DashboardCard>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
                <DashboardCard
                    title="Questions your assistant couldn't answer"
                    note="Adding this information to a file helps next time"
                >
                    {chatEmpty ? (
                        <EmptyState {...chatEmpty} />
                    ) : unanswered.length === 0 ? (
                        <EmptyState message="None so far." />
                    ) : (
                        <UnansweredQuestions questions={unanswered} />
                    )}
                </DashboardCard>
                <DashboardCard title="Most used files" note={`Used in answers, last ${WINDOW_DAYS} days`}>
                    {chatEmpty ? (
                        <EmptyState {...chatEmpty} />
                    ) : topDocuments.length === 0 ? (
                        <EmptyState message="No files were used in this period." />
                    ) : (
                        <TopDocuments documents={topDocuments} />
                    )}
                </DashboardCard>
            </div>
        </>
    );
}
