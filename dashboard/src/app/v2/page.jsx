"use client";

/**
 * Beta dashboard route ("/v2"): a friendlier home answering "is my assistant set up, and what are
 * customers asking?". The classic overview stays at "/". It adds no gateway endpoint: it loads
 * documents, tickets and recorded conversations with the existing calls and derives everything in
 * the browser (lib/analytics.mjs). Each request may fail on its own; the other cards still show.
 * Chat figures exist only for a business that turned conversation recording on.
 */

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useTenant } from "@/context/TenantContext";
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
import { formatLatency } from "@/lib/conversations.mjs";
import MetricCard from "@/components/MetricCard";
import DashboardCard, { EmptyState } from "@/components/v2/DashboardCard";
import SetupChecklist from "@/components/v2/SetupChecklist";
import ActivityBars from "@/components/v2/ActivityBars";
import { TopDocuments, UnansweredQuestions } from "@/components/v2/CustomerQuestions";

async function loadDashboard(tenantId) {
    const results = await Promise.allSettled([
        fetchTenantDocuments(tenantId),
        fetchTenantTickets(tenantId),
        fetchTenantConversations(tenantId),
    ]);
    const [documents, tickets, history] = results.map((r) => (r.status === "fulfilled" ? r.value : null));
    const failure = results.find((r) => r.status === "rejected");
    return {
        tenantId,
        documents,
        tickets,
        history,
        error: failure ? failure.reason?.message || "Failed to load from the gateway." : null,
    };
}

/** Page component, no props; reads the active business from TenantContext. */
export default function DashboardV2Page() {
    const { activeTenant, activeTenantId } = useTenant();
    const [result, setResult] = useState(null);
    const [refreshing, setRefreshing] = useState(false);

    const refresh = useCallback(async () => {
        if (!activeTenantId) return;
        setRefreshing(true);
        try {
            setResult(await loadDashboard(activeTenantId));
        } finally {
            setRefreshing(false);
        }
    }, [activeTenantId]);

    useEffect(() => {
        if (!activeTenantId) return undefined;
        let cancelled = false;
        loadDashboard(activeTenantId).then((next) => {
            if (!cancelled) setResult(next);
        });
        return () => {
            cancelled = true;
        };
    }, [activeTenantId]);

    // Never show one business's figures under another while the next one is loading.
    const data = result && result.tenantId === activeTenantId ? result : null;

    return (
        <div className="min-h-full bg-zinc-950 text-zinc-100">
            <header className="border-b border-zinc-800 px-4 sm:px-6 py-4">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-lg font-semibold break-words">
                            {activeTenant?.name || "Your assistant"}
                        </h1>
                        <p className="text-xs text-zinc-400 mt-1">
                            Setup and the last {WINDOW_DAYS} days of customer questions.
                        </p>
                    </div>
                    <div className="grid grid-cols-2 sm:flex items-center gap-2">
                        <Link
                            href="/"
                            className="rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2.5 sm:py-1.5 text-center text-xs text-zinc-200"
                        >
                            Back to classic view
                        </Link>
                        <button
                            type="button"
                            onClick={refresh}
                            disabled={refreshing || !data}
                            className="rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2.5 sm:py-1.5 font-mono text-xs text-zinc-200 disabled:opacity-50 cursor-pointer"
                        >
                            {refreshing ? "Refreshing..." : "Refresh"}
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 sm:space-y-6">
                {data ? (
                    <DashboardBody data={data} tenant={activeTenant} />
                ) : (
                    <p className="text-sm text-zinc-400">Loading your dashboard...</p>
                )}
            </main>
        </div>
    );
}

function DashboardBody({ data, tenant }) {
    const { documents, tickets, history, error } = data;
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
        ? { message: "Conversations could not be loaded. Select Refresh to try again." }
        : !hasHistory && recordingOff
          ? {
                message: "Conversation recording is off, so there is nothing to show here yet.",
                href: "/profile",
                action: "Turn it on in Profile & Config",
            }
          : !hasHistory
            ? {
                  message: "No conversations yet. Ask a question in the widget on your website.",
                  href: "/conversations",
                  action: "Open Conversations",
              }
            : null;

    return (
        <>
            {error && (
                <p className="rounded border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-200 break-words">
                    Some information could not be loaded: {error}
                </p>
            )}

            <SetupChecklist steps={setupSteps({ documents, tenant, history })} />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <MetricCard
                    label="Documents"
                    value={documents ? totals.documents : "—"}
                    badge={documents ? `${totals.chunks} chunks` : undefined}
                    subtext="what the assistant knows"
                />
                <MetricCard
                    label="Conversations"
                    value={history ? stats.conversations : "—"}
                    badge={history ? `${stats.questions} questions` : undefined}
                    subtext={`recorded, last ${WINDOW_DAYS} days`}
                />
                <MetricCard
                    label="Handed to a person"
                    value={percent(stats.handoffRate)}
                    badge={stats.questions ? `${stats.handedOff} of ${stats.questions}` : undefined}
                    subtext={`typical reply ${formatLatency(stats.medianLatencyMs)}`}
                />
                <MetricCard
                    label="Tickets awaiting review"
                    value={tickets ? counts.pending : "—"}
                    badge={tickets && counts.flagged ? `${counts.flagged} flagged` : undefined}
                    subtext="open the Ticket Queue"
                />
            </div>

            {hasHistory && recordingOff && (
                <p className="rounded border border-amber-900 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                    Recording is now off. These figures cover only what was recorded earlier.
                </p>
            )}
            {history?.truncated && (
                <p className="rounded border border-amber-900 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                    Only the most recent turns are loaded, so older days may be undercounted.
                </p>
            )}

            <DashboardCard title="Conversations per day" note={`Last ${WINDOW_DAYS} days, your local time`}>
                {chatEmpty ? <EmptyState {...chatEmpty} /> : <ActivityBars days={conversationsPerDay(conversations)} />}
            </DashboardCard>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
                <DashboardCard title="Questions to fill in" note="Latest questions handed to a person">
                    {chatEmpty ? (
                        <EmptyState {...chatEmpty} />
                    ) : unanswered.length === 0 ? (
                        <EmptyState message="Nothing has been handed to a person." />
                    ) : (
                        <UnansweredQuestions questions={unanswered} />
                    )}
                </DashboardCard>
                <DashboardCard title="Most used documents" note={`Cited in answers, last ${WINDOW_DAYS} days`}>
                    {chatEmpty ? (
                        <EmptyState {...chatEmpty} />
                    ) : topDocuments.length === 0 ? (
                        <EmptyState message="No documents were cited in this period." />
                    ) : (
                        <TopDocuments documents={topDocuments} />
                    )}
                </DashboardCard>
            </div>
        </>
    );
}
