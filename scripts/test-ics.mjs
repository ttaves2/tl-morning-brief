// Checks the .ics calendar export. Run: node scripts/test-ics.mjs
//
// A malformed calendar file does not error in front of the reader; their calendar app just
// imports nothing, or imports the wrong day. So the format rules get tested directly.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/ics.js", import.meta.url), "utf8"))();
const { calendar, fold, esc } = globalThis.window.Ics;

let failed = 0;
const ok = (cond, label) => { if (!cond) { failed++; console.error(`FAIL ${label}`); } };
const bytes = s => new TextEncoder().encode(s).length;

const NOW = Date.parse("2026-10-25T08:30:00Z");
const rows = [
  { name: ".NET 9", version: "9.0.21", eol: "2026-11-10", url: "https://endoflife.date/dotnet",
    note: "Upgrade to 10. Same-major jump, mostly a TFM bump." },
  { name: "Year end, edge; case\\here", eol: "2026-12-31", note: "rollover" },
  { name: "Leap", eol: "2028-02-28", note: "leap year", url: "https://example.org/leap", guide: "https://example.org/move" },
  { name: "Long", eol: "2027-01-15",
    note: "Em dashes are three bytes each — ".repeat(8) + "and must never be split across a fold." },
];
const ics = calendar(rows, { now: NOW });

// Line endings: CRLF only. A bare LF anywhere breaks strict parsers.
ok(!/[^\r]\n/.test(ics) && ics.endsWith("\r\n"), "every line ends in CRLF");

// Structure.
ok(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"), "calendar header");
ok(ics.trimEnd().endsWith("END:VCALENDAR"), "calendar footer");
ok((ics.match(/BEGIN:VEVENT/g) || []).length === rows.length, "one event per row");

// All-day events end the day AFTER, across month, year and leap-day boundaries.
const unfolded = ics.replace(/\r\n /g, "");
ok(unfolded.includes("DTSTART;VALUE=DATE:20261110\r\nDTEND;VALUE=DATE:20261111"), "DTEND is the next day");
ok(unfolded.includes("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101"), "year rollover");
ok(unfolded.includes("DTSTART;VALUE=DATE:20280228\r\nDTEND;VALUE=DATE:20280229"), "2028 is a leap year");

// Escaping of text values.
ok(esc("a, b; c\\d\ne") === "a\\, b\\; c\\\\d\\ne", "escapes comma, semicolon, backslash, newline");
ok(esc("A\rB\r\nC\nD") === "A\\nB\\nC\\nD", "every newline form is escaped, including a lone carriage return");
const carriage = calendar([{ name: "Runtime\rSUMMARY:Wrong", eol: "2026-12-31", note: "Line\rnext" }]);
ok(!carriage.replaceAll("\r\n", "").includes("\r"), "content cannot create bare carriage returns in a calendar");
ok(unfolded.includes("SUMMARY:Year end\\, edge\\; case\\\\here end of support"), "summary is escaped");
ok(unfolded.includes("DESCRIPTION:leap year\\nhttps://example.org/leap\\nHow to move off it: https://example.org/move\r\n"), "the migration guide follows the source link");

// Folding: no physical line over 75 octets, and unfolding restores the original exactly.
for (const line of ics.split("\r\n")) ok(bytes(line) <= 75, `line over 75 octets (${bytes(line)}): ${line.slice(0, 40)}`);
const longLine = "DESCRIPTION:" + "—x".repeat(60);
const folded = fold(longLine);
ok(folded.replace(/\r\n /g, "") === longLine, "unfolding restores the original text");
ok(!folded.includes("�") && folded.split("\r\n").every(l => bytes(l) <= 75), "multi-byte characters are never split");
ok(fold("SHORT:value") === "SHORT:value", "short lines are left alone");

// Stable identity, so re-importing updates rather than duplicates.
const again = calendar(rows, { now: NOW + 86400000 });
ok(ics.match(/UID:[^\r]+/g).join() === again.match(/UID:[^\r]+/g).join(), "UIDs are stable across exports");
ok(ics.includes("DTSTAMP:20261025T083000Z"), "DTSTAMP is the injected time, in UTC");
ok(ics.includes("TRIGGER:-P14D"), "two-week reminder");

const empty = calendar([], { now: NOW });
ok(!empty.includes("BEGIN:VEVENT") && empty.includes("END:VCALENDAR"), "an empty export is still a valid calendar");

const event = { name: "Launch, demos; Q&A", start: "2028-02-28", end: "2028-02-29",
  where: "Online\nRoom B", about: "Meet — ".repeat(30), url: "https://example.org/event" };
const eventFile = window.Ics.eventsCalendar([event], { now: NOW });
const eventText = eventFile.replace(/\r\n /g, "");
ok(eventText.includes("DTSTART;VALUE=DATE:20280228\r\nDTEND;VALUE=DATE:20280301"), "multi-day event includes its last day across leap month");
ok(eventText.includes("SUMMARY:Launch\\, demos\\; Q&A"), "event summary is escaped");
ok(eventText.includes("LOCATION:Online\\nRoom B"), "location cannot inject a property");
ok(!eventText.includes("VALARM") && !eventText.includes("end of support"), "conference has neither support wording nor reminder");
ok(eventText.includes("Dates only"), "session times are not invented");
ok(eventFile.split("\r\n").every(line => bytes(line) <= 75), "event UTF-8 folding");
const identity = text => text.replace(/\r\n /g, "").match(/UID:[^\r]+/)[0];
ok(identity(eventFile) === identity(window.Ics.eventsCalendar([{ ...event, name: "Renamed" }], { now: NOW + 864e5 })), "event UID survives title edits and export time");
ok(identity(eventFile) !== identity(window.Ics.eventsCalendar([{ ...event, start: "2029-02-28", end: "2029-03-01" }])), "next occurrence has a different UID");
const patch = window.Ics.eventsCalendar([{ name: "Patch Tuesday", start: "2026-12-31", end: "2026-12-31", url: "patches.html" }]);
ok(patch.includes("URL:https://mb.taveslabs.com/patches.html"), "relative patch link becomes absolute");
ok(patch.includes("DTEND;VALUE=DATE:20270101"), "single-day event crosses year boundary");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("calendar export OK — CRLF, escaping, byte-safe folding, exclusive all-day end dates");
