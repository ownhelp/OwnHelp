"use client";

/**
 * Client-side route guard and page frame. Unauthenticated visitors are redirected to /login,
 * authenticated ones away from /login and /signup; the guard only decides what to render, the
 * gateway still enforces auth on every API call.
 */

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Sidebar from "@/components/Sidebar";
import UploadPanel from "@/components/UploadPanel";

/** Props: children (the active page). Renders the sidebar layout, or a bare/loading view per auth state. */
export default function AppShell({ children }) {
    const pathname = usePathname();
    const router = useRouter();
    const { authenticated, loading } = useAuth();

    const isPublicAuthRoute =
        pathname === "/login" || pathname === "/signup";

    useEffect(() => {
        if (loading) return;
        if (!authenticated && !isPublicAuthRoute) {
            router.replace("/login");
        } else if (authenticated && isPublicAuthRoute) {
            router.replace("/");
        }
    }, [loading, authenticated, isPublicAuthRoute, router]);

    // Public auth routes (/login, /signup) render their segment directly when not authenticated.
    // An already-signed-in visitor sees a placeholder instead, so the form does not flash while
    // the effect above redirects to "/".
    if (isPublicAuthRoute) {
        if (!loading && authenticated) {
            return (
                <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
                    <div className="rounded border border-zinc-800 bg-zinc-900/40 px-6 py-4 text-center">
                        <p className="font-mono text-xs text-zinc-400">
                            Session verified. Loading workspace...
                        </p>
                    </div>
                </div>
            );
        }
        return <div className="min-h-screen bg-zinc-950">{children}</div>;
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
                <div className="rounded border border-zinc-800 bg-zinc-900/40 px-6 py-4 text-center">
                    <p className="font-mono text-xs text-zinc-300">
                        Loading OwnHelp...
                    </p>
                </div>
            </div>
        );
    }

    if (!authenticated) {
        return (
            <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
                <div className="rounded border border-zinc-800 bg-zinc-900/40 px-6 py-4 text-center">
                    <p className="font-mono text-xs text-zinc-400">
                        Taking you to sign in...
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex flex-col lg:flex-row">
            <Sidebar />
            <div className="flex-1 flex flex-col min-w-0">{children}</div>
            <UploadPanel />
        </div>
    );
}
