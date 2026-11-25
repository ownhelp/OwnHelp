import { test } from "node:test";
import assert from "node:assert/strict";
import {
    filterTickets,
    friendlyFileName,
    plainText,
    replyLink,
    sourceNames,
    ticketTurns,
} from "../src/lib/simpleTickets.mjs";

test("file names read like titles", () => {
    assert.equal(friendlyFileName("SHIPPING_AND_BREAKAGE.md"), "Shipping and breakage");
    assert.equal(friendlyFileName("faq_support_knowledgebase.json"), "FAQ support knowledgebase");
    assert.equal(friendlyFileName("iPhone-guide"), "iPhone guide");
    assert.equal(friendlyFileName(""), "Untitled file");
});

test("citations and formatting marks are removed, other brackets kept", () => {
    assert.equal(
        plainText("**Hand wash only** [CARE_GUIDE#1. Washing] see `care` [SHIPPING.md] [CARE_AND_SAFETY]"),
        "Hand wash only see care"
    );
    assert.equal(plainText("Write to [email] [sic]"), "Write to [email] [sic]");
});

test("conversation uses the transcript, or the question and answer for old tickets", () => {
    assert.deepEqual(
        ticketTurns({ messages: [{ role: "customer", content: "Hi" }, { role: "agent", content: "Hello" }] }),
        [{ fromCustomer: true, text: "Hi" }, { fromCustomer: false, text: "Hello" }]
    );
    assert.deepEqual(ticketTurns({ question: "Q", answer: "" }), [{ fromCustomer: true, text: "Q" }]);
});

test("looked-at files are listed once, without sections or scores", () => {
    assert.deepEqual(
        sourceNames({ retrieved_chunks: [{ doc_id: "CARE", score: 0.9 }, { doc_id: "CARE" }, { doc_id: "FAQ" }] }),
        ["Care", "FAQ"]
    );
    assert.deepEqual(sourceNames({}), []);
});

test("to do covers pending and saved-for-later; search looks at words and contact", () => {
    const tickets = [
        { ticket_id: "1", status: "pending_review", question: "Mugs?" },
        { ticket_id: "2", status: "flagged", question: "Refund", customer_contact: { email: "sam@example.com" } },
        { ticket_id: "3", status: "resolved", question: "Mugs again" },
    ];
    const ids = (options) => filterTickets(tickets, options).map((t) => t.ticket_id);
    assert.deepEqual(ids(), ["1", "2"]);
    assert.deepEqual(ids({ tab: "done" }), ["3"]);
    assert.deepEqual(ids({ tab: "all", search: "mugs" }), ["1", "3"]);
    assert.deepEqual(ids({ search: "sam@" }), ["2"]);
});

test("a reply link exists only when the visitor left an email", () => {
    assert.equal(replyLink({ question: "Q" }, "Studio"), "");
    const link = replyLink({ question: "Q?", customer_contact: { email: "sam@example.com", name: "Sam" } }, "Studio");
    assert.ok(link.startsWith("mailto:sam%40example.com?subject="));
    assert.ok(decodeURIComponent(link).includes("Hi Sam,"));
});
