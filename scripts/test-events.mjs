// Checks the "Coming up" list. Run: node scripts/test-events.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
for (const f of ["patch-tuesday.js", "events.js"])
  new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
globalThis.PatchTuesday = window.PatchTuesday;
const { agenda, until, dates } = window.Events;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

// Noon UTC, so the reader's local date is the same day in every time zone from UTC-11 to UTC+11.
const at = s => Date.parse(`${s}T12:00:00Z`);
const conf = { name: ".NET Conf", start: "2026-11-10", end: "2026-11-12", category: "dotnet" };
const ignite = { name: "Ignite", start: "2026-11-17", end: "2026-11-20", category: "azure" };
const gone = { name: "Universe", start: "2026-10-28", end: "2026-10-29", category: "ai" };

// Soonest first, with the computed Patch Tuesday in its place; an event that is over drops out
// only once its LAST day has passed.
is(agenda([ignite, conf, gone], at("2026-10-29")).map(e => e.name),
   ["Universe", ".NET Conf", "Patch Tuesday", "Ignite"], "sorted, last day still listed");
is(agenda([ignite, conf, gone], at("2026-10-30")).map(e => e.name),
   [".NET Conf", "Patch Tuesday", "Ignite"], "dropped the day after it ends");
is(agenda([conf], at("2026-11-13")).map(e => e.name), ["Patch Tuesday"], "after the event, only Patch Tuesday");
is(agenda(null, at("2026-10-29")).map(e => [e.name, e.start]), [["Patch Tuesday", "2026-11-10"]],
   "no events file still gives the next Patch Tuesday");
is(agenda([], at("2026-11-10")).map(e => e.start), ["2026-11-10"],
   "on Patch Tuesday at noon UTC (before 10:00 Pacific) it is still that day's");

// The radar's rows that end that day are named on the Patch Tuesday row.
const runtimes = [{ name: ".NET 8", eol: "2026-11-10" }, { name: ".NET 9", eol: "2026-11-10" }, { name: "Node 22", eol: "2027-04-30" }];
is(agenda([], at("2026-10-29"), runtimes)[0].about.endsWith("last day of support for .NET 8 and .NET 9."), true,
   "names what loses support on Patch Tuesday");
is(agenda([], at("2026-10-29"))[0].about.includes("last day"), false, "no radar, no claim");
is(agenda([conf], at("2026-10-29")).includes(conf), true, "rows from the file are passed through, not copied");

// How soon.
is(until(conf, at("2026-10-29")), "in 12 days", "days until");
is(until(conf, at("2026-11-09")), "tomorrow", "tomorrow");
is(until(conf, at("2026-11-11")), "on now", "multi-day event in progress");
is(until({ start: "2026-11-10", end: "2026-11-10" }, at("2026-11-10")), "today", "one-day event today");

// Dates: both ends of a range, one date for a one-day event. Locale-independent checks.
const range = dates(conf);
is(range.includes("10") && range.includes("12"), true, `range shows both days (${range})`);
is(/\b12\b/.test(dates({ start: "2026-11-10", end: "2026-11-10" })), false, "one-day event shows one date");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("events OK — soonest first, Patch Tuesday computed, over only after the last day");
