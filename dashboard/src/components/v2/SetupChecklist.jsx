/** Setup checklist for the simple home. Hidden once every step is done. */

import React from "react";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import DashboardCard from "@/components/v2/DashboardCard";

/** Props: steps from setupSteps() in lib/analytics.mjs. */
export default function SetupChecklist({ steps }) {
    if (steps.every((step) => step.done === true)) return null;
    const finished = steps.filter((step) => step.done === true).length;

    return (
        <DashboardCard title="Finish setting up" note={`${finished} of ${steps.length} done`}>
            <ul className="divide-y divide-zinc-800">
                {steps.map((step) => (
                    <li key={step.key} className="flex items-start gap-3 py-2.5">
                        {step.done ? (
                            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-400" aria-label="Done" />
                        ) : (
                            <Circle className="h-4 w-4 mt-0.5 shrink-0 text-zinc-600" aria-label="Not done" />
                        )}
                        <div className="min-w-0 flex-1">
                            <p className={step.done ? "text-sm text-zinc-500 line-through" : "text-sm text-zinc-100"}>
                                {step.label}
                            </p>
                            {!step.done && (
                                <p className="text-xs text-zinc-500">
                                    {step.done === null ? "Could not check this right now." : step.help}
                                </p>
                            )}
                        </div>
                        {step.done === false && (
                            <Link
                                href={step.href}
                                className="shrink-0 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 px-3 py-2 sm:py-1 text-xs text-zinc-200"
                            >
                                Open
                            </Link>
                        )}
                    </li>
                ))}
            </ul>
        </DashboardCard>
    );
}
