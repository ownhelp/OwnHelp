/** Card frame and empty state shared by the "/v2" dashboard sections. */

import React from "react";
import Link from "next/link";

/** Props: title, note (optional line under the title), children. */
export default function DashboardCard({ title, note, children }) {
    return (
        <section className="min-w-0 rounded border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5 space-y-3">
            <div>
                <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
                {note && <p className="text-xs text-zinc-500 mt-0.5">{note}</p>}
            </div>
            {children}
        </section>
    );
}

/** Props: message, and optionally one next action as href + action. */
export function EmptyState({ message, href, action }) {
    return (
        <div className="rounded border border-dashed border-zinc-800 px-3 py-4 text-center space-y-2">
            <p className="text-sm text-zinc-400">{message}</p>
            {href && (
                <Link href={href} className="inline-block text-xs text-zinc-100 underline">
                    {action}
                </Link>
            )}
        </div>
    );
}
