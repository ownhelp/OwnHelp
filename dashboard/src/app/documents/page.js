"use client";

/** "/documents": the simple view's file list. The detailed view manages files on "/" instead. */

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTenant } from "@/context/TenantContext";
import ViewSwitch from "@/components/ViewSwitch";
import SimpleDocuments from "@/components/simple/SimpleDocuments";

export default function DocumentsRoute() {
    return <ViewSwitch simple={<SimpleDocuments />} detailed={<GoToOverview />} />;
}

function GoToOverview() {
    const router = useRouter();
    const { activeTenant } = useTenant();

    // Wait for the business record: just after sign-in there is a moment where the view is unknown.
    useEffect(() => {
        if (activeTenant) router.replace("/");
    }, [activeTenant, router]);

    return <p className="p-6 text-sm text-zinc-400">Loading...</p>;
}
