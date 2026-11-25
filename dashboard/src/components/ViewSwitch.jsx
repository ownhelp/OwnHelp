"use client";

/**
 * Renders the simple or detailed version of a page for the active business. Waits for the business
 * record first, so a simple-view user never sees the technical page flash by.
 */

import React from "react";
import { useTenant } from "@/context/TenantContext";
import { resolveView } from "@/lib/view.mjs";

/** Props: simple, detailed (elements). */
export default function ViewSwitch({ simple, detailed }) {
    const { activeTenant, loading } = useTenant();
    if (!activeTenant && loading) {
        return <p className="p-6 text-sm text-zinc-400">Loading...</p>;
    }
    return resolveView(activeTenant) === "simple" ? simple : detailed;
}
