/**
 * Turns a ticket (ticket_logs) into what a non-technical owner needs: where it stands, why it came
 * to them, the conversation as plain text and which files the assistant looked at. Scores, chunk
 * text, the model's rationale and the generated ticket_summary are deliberately left out; they stay
 * in the detailed view. Pure functions. Used by components/simple/SimpleTickets*.jsx.
 */

export const TICKET_TABS = [
    { key: "todo", label: "To do" },
    { key: "done", label: "Done" },
    { key: "all", label: "All" },
];

export function ticketState(status) {
    if (status === "resolved") return { label: "Done", group: "done" };
    if (status === "flagged") return { label: "Saved for later", group: "todo" };
    return { label: "Needs a reply", group: "todo" };
}

/** "SHIPPING_AND_BREAKAGE.md" becomes "Shipping and breakage". */
export function friendlyFileName(name) {
    const words = String(name || "")
        .replace(/\.(md|json)$/i, "")
        .replace(/[_-]+/g, " ")
        .trim();
    if (!words) return "Untitled file";
    // Only re-case names that are all capitals or all lower case; "iPhone guide" is left alone.
    const uniform = words === words.toUpperCase() || words === words.toLowerCase();
    if (!uniform) return words;
    const text = words.toLowerCase().replace(/\bfaq\b/g, "FAQ");
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Removes formatting marks and document citations such as "[CARE_GUIDE#Washing]" from a message.
 * Other bracketed text, like "[email]", is kept.
 */
export function plainText(text) {
    return String(text || "")
        .replace(/[ \t]*\[(?:[^\][]*#[^\][]*|[^\][]*\.(?:md|json)|[A-Z0-9]+(?:_[A-Z0-9]+)+)\]/g, "")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/^#{1,6}[ \t]+/gm, "")
        .trim();
}

export function reasonText(ticket) {
    if (ticket?.escalation_reason === "not_in_docs") {
        return "Your files don't seem to cover this question.";
    }
    return "Your assistant thought a person should handle this.";
}

/** The conversation as [{ fromCustomer, text }], falling back to the single question and answer. */
export function ticketTurns(ticket) {
    const messages = Array.isArray(ticket?.messages) ? ticket.messages : [];
    const turns = messages.length
        ? messages.map((m) => ({ fromCustomer: m.role === "customer" || m.role === "user", text: m.content }))
        : [
              { fromCustomer: true, text: ticket?.question },
              { fromCustomer: false, text: ticket?.answer },
          ];
    return turns.map((turn) => ({ ...turn, text: plainText(turn.text) })).filter((turn) => turn.text);
}

/** Names of the files the assistant looked at, once each. */
export function sourceNames(ticket) {
    const chunks = Array.isArray(ticket?.retrieved_chunks) ? ticket.retrieved_chunks : [];
    return [...new Set(chunks.filter((c) => c?.doc_id).map((c) => friendlyFileName(c.doc_id)))];
}

export function filterTickets(tickets, { tab = "todo", search = "" } = {}) {
    const needle = String(search || "").trim().toLowerCase();
    return (tickets || []).filter((ticket) => {
        if (tab !== "all" && ticketState(ticket.status).group !== tab) return false;
        if (!needle) return true;
        const haystack = [
            ticket.question,
            ticket.customer_contact?.name,
            ticket.customer_contact?.email,
            ...ticketTurns(ticket).map((turn) => turn.text),
        ];
        return haystack.some((value) => String(value || "").toLowerCase().includes(needle));
    });
}

/** A prefilled reply, or "" when the visitor left no email address. */
export function replyLink(ticket, businessName) {
    const email = String(ticket?.customer_contact?.email || "").trim();
    if (!email) return "";
    const business = String(businessName || "").trim() || "our team";
    const name = String(ticket.customer_contact?.name || "").trim() || "there";
    const subject = `Your question to ${business}`;
    const body = `Hi ${name},\n\nThanks for your question:\n"${plainText(ticket.question)}"\n\n\n\n${business}`;
    return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
