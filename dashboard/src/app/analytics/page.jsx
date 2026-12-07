"use client";

/**
 * Analytics route ("/analytics"), detailed view only: figures and tables for tuning the assistant.
 * Everything is calculated in the browser (lib/analytics.mjs) from the documents, tickets and
 * recorded conversations the gateway already returns, so it covers only recorded chats (at most the
 * newest 1000 turns). A simple-view business that opens the address gets its home page instead.
 */

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useTenant } from "@/context/TenantContext";
import { fetchTenantConversations, fetchTenantDocuments, fetchTenantTickets } from "@/lib/api";
import {
    chatStats,
    conversationsPerDay,
    dailyBreakdown,
    documentUsage,
    performanceStats,
    scoreBands,
    ticketBreakdown,
} from "@/lib/analytics.mjs";
import { formatConfidence, formatLatency } from "@/lib/conversations.mjs";
import MetricCard from "@/components/MetricCard";
import DataTable from "@/components/DataTable";
import ViewSwitch from "@/components/ViewSwitch";
import SimpleHome from "@/components/simple/SimpleHome";
import DashboardCard, { EmptyState } from "@/components/v2/DashboardCard";
import ActivityBars from "@/components/v2/ActivityBars";

const RANGES = [7, 14, 30];

export default function AnalyticsRoute() {
    return <ViewSwitch simple={<SimpleHome />} detailed={<AnalyticsPage />} />;
}

async function loadAnalytics(tenantId) {
    const results = await Promise.allSettled([
        fetchTenantDocuments(tenantId),
        fetchTenantTickets(tenantId),
        fetchTenantConversations(tenantId),
    ]);
    const [documents, tickets, history] = results.map((r) => (r.status === "fulfilled" ? r.value : null));
    const failure = results.find((r) => r.status === "rejected");
    return { tenantId, documents, tickets, history, error: failure?.reason?.message || "" };
}

function AnalyticsPage() {
    const { activeTenant, activeTenantId } = useTenant();
    const [result, setResult] = useState(null);
    const [days, setDays] = useState(14);

    const refresh = useCallback(async () => {
        if (activeTenantId) setResult(await loadAnalytics(activeTenantId));
    }, [activeTenantId]);

    useEffect(() => {
        if (!activeTenantId) return undefined;
        let cancelled = false;
        loadAnalytics(activeTenantId).then((next) => {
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
                        <h1 className="text-lg font-semibold">Analytics</h1>
                        <p className="text-xs text-zinc-400 mt-1">
                            Retrieval, speed and hand-off figures for{" "}
                            <span className="text-zinc-200">{activeTenant?.name || activeTenantId}</span>, from
                            recorded conversations.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        {RANGES.map((range) => (
                            <button
                                key={range}
                                type="button"
                                aria-pressed={days === range}
                                onClick={() => setDays(range)}
                                className={`rounded border px-3 py-2 sm:py-1.5 font-mono text-xs cursor-pointer ${
                                    days === range
                                        ? "bg-zinc-100 text-zinc-900 border-zinc-100"
                                        : "bg-zinc-900 text-zinc-300 border-zinc-800"
                                }`}
                            >
                                {range} days
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={refresh}
                            disabled={!data}
                            className="rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2 sm:py-1.5 font-mono text-xs text-zinc-200 disabled:opacity-50 cursor-pointer"
                        >
                            Refresh
                        </button>
                    </div>
                </div>
            </header>

            <main className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
                {data ? <Body data={data} days={days} /> : <p className="text-sm text-zinc-400">Loading analytics...</p>}
            </main>
        </div>
    );
}

function Body({ data, days }) {
    const { documents, tickets, history, error } = data;
    const conversations = history?.conversations || [];
    const options = { days };
    const stats = chatStats(conversations, options);
    const performance = performanceStats(conversations, options);
    const daily = dailyBreakdown(conversations, options);
    const usage = documentUsage(conversations, documents, options);
    const percent = (value) => (value === null ? "—" : `${Math.round(value * 100)}%`);
    const score = (value) => (value === null ? "—" : value.toFixed(2));
    const noChats = stats.questions === 0;
    const chatEmpty = !history
        ? { message: "Conversations could not be loaded. Select Refresh to try again." }
        : history.recording_enabled !== true && conversations.length === 0
          ? { message: "Conversation recording is off.", href: "/profile", action: "Turn it on in Profile & Config" }
          : { message: `No recorded questions in the last ${days} days.` };

    return (
        <>
            {error && (
                <p className="rounded border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-200 break-words">
                    Some information could not be loaded: {error}
                </p>
            )}
            {history && history.recording_enabled !== true && conversations.length > 0 && (
                <p className="rounded border border-amber-900 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                    Recording is now off. These figures cover only what was recorded earlier.
                </p>
            )}
            {history?.truncated && (
                <p className="rounded border border-amber-900 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                    Only the most recent turns are loaded, so older days may be undercounted.
                </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <MetricCard label="Questions" value={history ? stats.questions : "—"} subtext={`${stats.conversations} conversations started`} />
                <MetricCard label="Escalation rate" value={percent(stats.handoffRate)} subtext={`${stats.handedOff} handed to a person`} />
                <MetricCard label="Mean confidence" value={formatConfidence(performance.meanConfidence)} subtext="as reported by the model" />
                <MetricCard label="Median latency" value={formatLatency(stats.medianLatencyMs)} subtext="per question" />
                <MetricCard label="95th percentile latency" value={formatLatency(performance.p95LatencyMs)} subtext="slowest 5% take longer" />
                <MetricCard label="Nothing retrieved" value={history ? performance.noRetrieval : "—"} subtext="questions with no document match" />
            </div>

            <DashboardCard title="Conversations per day" note={`Last ${days} days, your local time`}>
                {noChats ? (
                    <EmptyState {...chatEmpty} />
                ) : (
                    <ActivityBars days={conversationsPerDay(conversations, options)} showTable={false} />
                )}
            </DashboardCard>

            <DashboardCard title="Day by day" note="Newest first. Days without questions are left out.">
                {noChats ? (
                    <EmptyState {...chatEmpty} />
                ) : (
                    <DataTable
                        caption="Figures per day"
                        columns={["Day", "Conversations", "Questions", "Escalated", "Rate", "Median latency", "Confidence"]}
                        rows={daily
                            .filter((day) => day.questions > 0)
                            .reverse()
                            .map((day) => ({
                                key: day.key,
                                cells: [
                                    day.key,
                                    day.conversations,
                                    day.questions,
                                    day.handedOff,
                                    percent(day.handoffRate),
                                    formatLatency(day.medianLatencyMs),
                                    formatConfidence(day.meanConfidence),
                                ],
                            }))}
                    />
                )}
            </DashboardCard>

            <DashboardCard
                title="Documents"
                note="Questions that retrieved or cited each document. A document never retrieved may be worded unlike how customers ask."
            >
                {usage.length === 0 ? (
                    <EmptyState message="No documents indexed yet." href="/" action="Upload one on Overview" />
                ) : (
                    <DataTable
                        caption="Usage per document"
                        columns={["Document", "Chunks", "Retrieved", "Cited", "Escalated", "Mean top score"]}
                        rows={usage.map((doc) => ({
                            key: doc.name,
                            cells: [doc.name, doc.chunks ?? (documents ? "not indexed" : "—"), doc.retrieved, doc.cited, doc.handedOff, score(doc.meanScore)],
                        }))}
                    />
                )}
            </DashboardCard>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <DashboardCard title="Retrieval score against escalation" note="Questions grouped by their best match score">
                    {noChats ? (
                        <EmptyState {...chatEmpty} />
                    ) : (
                        <DataTable
                            caption="Escalation by best retrieval score"
                            columns={["Best score", "Questions", "Escalated", "Rate"]}
                            rows={scoreBands(conversations, options).map((band) => ({
                                key: band.label,
                                cells: [band.label, band.questions, band.handedOff, percent(band.handoffRate)],
                            }))}
                        />
                    )}
                </DashboardCard>
                <DashboardCard title="Tickets" note="All tickets, not limited to the date range">
                    {!tickets ? (
                        <EmptyState message="Tickets could not be loaded." />
                    ) : (
                        <DataTable
                            caption="Tickets by status and reason"
                            columns={["Status", "Total", "Not in documents", "Needs a person", "Other"]}
                            rows={ticketBreakdown(tickets).map((row) => ({
                                key: row.status,
                                cells: [row.label, row.total, row.notInDocs, row.needsPerson, row.other],
                            }))}
                        />
                    )}
                    <Link href="/tickets" className="inline-block text-xs text-zinc-300 underline">
                        Open the Ticket Queue
                    </Link>
                </DashboardCard>
            </div>
        </>
    );
}
