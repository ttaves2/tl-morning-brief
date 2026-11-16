// Checks the end-of-support date maths. Run: node scripts/test-deadlines.mjs
//
// This decides what the news page tells you is urgent, so the boundaries matter more
// than the happy path: an off-by-one here either nags about something settled or stays
// silent about something that ends tomorrow.
import { readFileSync } from "node:fs";

globalThis.window = {};
globalThis.fetch = () => Promise.reject(new Error("not used in tests"));
new Function(readFileSync(new URL("../public/deadlines.js", import.meta.url), "utf8"))();
const D = globalThis.window.Deadlines;

const NOW = Date.parse("2026-10-25T12:00:00Z");
let failed = 0;
const is = (got, want, label) => {
  if (got !== want) { failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};

is(D.daysLeft("2026-10-25", NOW), 0, "today is 0");
is(D.daysLeft("2026-10-25", Date.parse("2026-10-25T00:00:00Z")), 0, "today starts at UTC midnight");
is(D.daysLeft("2026-11-10", NOW), 16, "16 days out");
is(D.daysLeft("2026-09-30", NOW), -25, "25 days past");

// A reader in UTC-11 and one in UTC+13 must be told the same thing.
is(D.daysLeft("2026-11-10", Date.parse("2026-10-25T23:30:00Z")), 16, "late-evening UTC");
is(D.daysLeft("2026-11-10", Date.parse("2026-10-25T00:30:00Z")), 16, "early-morning UTC");

const rows = [
  { name: "ends tomorrow",   eol: "2026-10-26" },
  { name: "ends in 16d",     eol: "2026-11-10" },
  { name: "just expired",    eol: "2026-09-30" },
  { name: "edge: 30d",       eol: "2026-11-24" },
  { name: "edge: 31d",       eol: "2026-11-25" },
  { name: "long gone",       eol: "2026-03-15" },
  { name: "years away",      eol: "2028-11-14" },
];
const got = D.pressing(rows, { now: NOW }).map(r => r.name);

// Most urgent first, which means already-expired before merely-soon.
is(got.join(" | "), "just expired | ends tomorrow | ends in 16d | edge: 30d", "selection and order");
is(got.includes("edge: 31d"), false, "31 days out is not yet urgent");
is(got.includes("long gone"), false, "expired 7 months ago is history, not a deadline");
is(got.includes("years away"), false, "2028 is not urgent");
is(D.pressing([], { now: NOW }).length, 0, "empty input");
is(D.pressing(undefined, { now: NOW }).length, 0, "missing input");

is(D.short(16), "16d", "short: days");
is(D.short(0), "today", "short: today");
is(D.short(-3), "overdue", "short: past");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("deadline maths OK — boundaries, timezone safety, ordering");
