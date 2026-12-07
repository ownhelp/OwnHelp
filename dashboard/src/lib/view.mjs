/**
 * Rules for the two dashboard layouts: "detailed" (technical, the original) and "simple" (plain
 * wording). The choice is stored on the business as `dashboard_view`; a business without it sees
 * "detailed", so existing accounts do not change. Pure functions, no React or network.
 * Used by: Sidebar, ViewSwitch, signup and the simple pages.
 */

export const VIEW_OPTIONS = [
    { value: "simple", label: "Simple", help: "Plain wording and only the settings most businesses need." },
    { value: "detailed", label: "Detailed", help: "Shows document chunks, model settings and technical status." },
];

export function resolveView(tenant) {
    return tenant?.dashboard_view === "simple" ? "simple" : "detailed";
}

const NAV = {
    detailed: [
        { name: "Overview", href: "/", icon: "home" },
        { name: "Ticket Queue", href: "/tickets", icon: "tickets" },
        { name: "Conversations", href: "/conversations", icon: "conversations" },
        { name: "Analytics", href: "/analytics", icon: "analytics" },
        { name: "Profile & Config", href: "/profile", icon: "settings" },
    ],
    simple: [
        { name: "Home", href: "/", icon: "home" },
        { name: "Your files", href: "/documents", icon: "files" },
        { name: "Needs your reply", href: "/tickets", icon: "tickets" },
        { name: "Conversations", href: "/conversations", icon: "conversations" },
        { name: "Settings", href: "/profile", icon: "settings" },
    ],
};

export function navItems(view) {
    return NAV[view] || NAV.detailed;
}

/**
 * One plain sentence for the simple sidebar, from the same /api/health payload the detailed view
 * shows field by field. `indexStatus` is describeVectorIndex(health) from lib/health.mjs.
 */
export function assistantStatus({ health, indexStatus, unreachable }) {
    if (unreachable) return { label: "Can't reach your assistant", tone: "error" };
    if (!health || !indexStatus) return { label: "Checking your assistant...", tone: "pending" };
    if (indexStatus.tone === "error" || indexStatus.tone === "unknown") {
        return { label: "Assistant needs attention", tone: "error" };
    }
    if (!indexStatus.ready || health.ollama_ready === false) {
        return { label: "Assistant is starting...", tone: "pending" };
    }
    return { label: "Assistant ready", tone: "ok" };
}

/** Upload progress without the technical stage names. */
export function plainUploadStage(stage) {
    if (stage === "uploading") return "Sending your file...";
    return "Your assistant is reading it. This can take a minute...";
}
