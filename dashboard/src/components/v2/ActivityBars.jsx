"use client";

/**
 * Conversations per day as plain CSS bars (one series, so no legend and no chart library). Hovering,
 * focusing or tapping a day shows its count; the same numbers are available as a table below.
 */

import React, { useState } from "react";

/**
 * Props: days = [{ key, label, count }] oldest first, from conversationsPerDay(); showTable = false
 * when the page already has a fuller table.
 */
export default function ActivityBars({ days, showTable = true }) {
    const [activeKey, setActiveKey] = useState("");
    const max = Math.max(1, ...days.map((day) => day.count));
    const active = days.find((day) => day.key === activeKey);
    const total = days.reduce((sum, day) => sum + day.count, 0);
    const plural = (count) => `${count} ${count === 1 ? "conversation" : "conversations"}`;

    return (
        <div className="space-y-2">
            <p className="font-mono text-xs text-zinc-300" aria-live="polite">
                {active ? `${active.label}: ${plural(active.count)}` : `${plural(total)} in total`}
            </p>
            <div className="flex items-start gap-2">
                <div className="flex h-36 flex-col justify-between font-mono text-[10px] text-zinc-500 text-right">
                    <span>{max}</span>
                    <span>0</span>
                </div>
                <div
                    className="flex h-36 min-w-0 flex-1 items-end gap-0.5 border-t border-b border-t-zinc-800/60 border-b-zinc-700"
                    onMouseLeave={() => setActiveKey("")}
                >
                    {days.map((day) => (
                        <button
                            key={day.key}
                            type="button"
                            aria-label={`${day.label}: ${plural(day.count)}`}
                            onMouseEnter={() => setActiveKey(day.key)}
                            onFocus={() => setActiveKey(day.key)}
                            onBlur={() => setActiveKey("")}
                            onClick={() => setActiveKey(day.key)}
                            className="flex h-full min-w-0 flex-1 items-end justify-center rounded-sm hover:bg-zinc-800/50 focus-visible:bg-zinc-800/50 cursor-default"
                        >
                            <span
                                className="block w-full max-w-6 rounded-t bg-[#3987e5]"
                                style={{ height: `${(day.count / max) * 100}%` }}
                            />
                        </button>
                    ))}
                </div>
            </div>
            <div className="flex justify-between pl-5 font-mono text-[10px] text-zinc-500">
                <span>{days[0]?.label}</span>
                <span>{days[days.length - 1]?.label}</span>
            </div>
            <details className="text-xs text-zinc-400" hidden={!showTable}>
                <summary className="cursor-pointer">Show as a table</summary>
                <table className="mt-2 w-full max-w-xs font-mono">
                    <thead>
                        <tr className="text-left text-zinc-500">
                            <th className="font-normal">Day</th>
                            <th className="font-normal text-right">Conversations</th>
                        </tr>
                    </thead>
                    <tbody>
                        {days.map((day) => (
                            <tr key={day.key}>
                                <td>{day.label}</td>
                                <td className="text-right">{day.count}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </details>
        </div>
    );
}
