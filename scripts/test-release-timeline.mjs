// Checks the radar's Timeline layout. Run: node scripts/test-release-timeline.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
for (const f of ["deadlines", "release-timeline"])
  new Function(readFileSync(new URL(`../public/${f}.js`, import.meta.url), "utf8"))();
const { layout } = globalThis.window.ReleaseTimeline;
const { daysLeft } = globalThis.window.Deadlines;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};
const near = (got, want, label) => { if (Math.abs(got - want) > 0.01) { failed++; console.error(`FAIL ${label}: got ${got}, want ${want}`); } };

const NOW = Date.parse("2026-10-26T07:00:00Z");
const rt = (name, eol) => ({ name, eol });
const L = layout([rt("Node 26", "2029-04-30"), rt(".NET 8", "2026-11-10"), rt("Front Door classic", "2027-03-31"),
                  rt("Old SDK", "2026-09-30")], NOW);

is(L.rows.map(r => r.runtime.name), ["Old SDK", ".NET 8", "Front Door classic", "Node 26"], "rows in end-date order");
is(L.ticks.map(t => t.year), [2027, 2028, 2029, 2030], "a tick on each 1 January up to the year after the latest end");
// The axis is today (2026-10-26) to 2030-01-01: 1163 days. Bars are proportional to days left.
const SPAN = (Date.UTC(2030, 0, 1) - Date.UTC(2026, 9, 26)) / 864e5;
near(L.rows[1].pct, 15 / SPAN * 100, ".NET 8: 15 days of the axis");
near(L.ticks[0].pct, 67 / SPAN * 100, "2027 sits 67 days in");
is(L.ticks[L.ticks.length - 1].pct, 100, "the last tick is the right edge");
ok(L.rows.every(r => r.pct < 100), "no bar reaches the edge");
is(L.rows[0].pct, 0, "an ended runtime has no bar");
is(L.rows[0].days, -26, "and a negative day count");
// Same days as the cards and the news banner, which use Deadlines.daysLeft.
is(L.rows.map(r => r.days), L.rows.map(r => daysLeft(r.runtime.eol, NOW)), "day counts agree with Deadlines.daysLeft");

// The time of day and the reader's zone do not move anything: layout is in whole UTC days.
is(JSON.stringify(layout([rt("a", "2027-01-01")], Date.parse("2026-10-26T00:00:01Z"))),
   JSON.stringify(layout([rt("a", "2027-01-01")], Date.parse("2026-10-26T23:59:59Z"))), "same layout all UTC day");

// Edge cases: nothing left in support, and nothing at all.
is(layout([rt("gone", "2026-01-01")], NOW).ticks.map(t => t.year), [2027], "all ended: a one-year axis");
is(layout([], NOW).rows, [], "no runtimes");
const input = [rt("b", "2028-01-01"), rt("a", "2027-01-01")];
layout(input, NOW);
is(input.map(r => r.name), ["b", "a"], "the input is not reordered");

function ok(cond, label) { if (!cond) { failed++; console.error(`FAIL ${label}`); } }
if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("release timeline OK — end-date order, year ticks, proportional bars, ended rows, UTC days");
