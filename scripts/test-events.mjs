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

// Azure OpenAI retirements (models.json rows): one row per date inside 30 days, linked to the tool that checks deployments.
const m = (model, version, retires, note = "") => ({ model, version, retires, note });
const models = [m("o1", "2024-12-17", "2026-11-19"), m("o3", "2025-04-16", "2026-11-19"), m("o3-mini", "2025-01-31", "2026-11-19"),
  m("o4-mini", "2025-04-16", "2026-11-19"), m("o3", "2025-04-17", "2026-11-19"), m("gpt-4o", "2024-05-13", "2026-12-17", "Regional Standard retired earlier."),
  m("gpt-4.1", "2025-04-14", "2026-12-18"), m("old", "1", "2026-11-16")];
const ret = window.Events.retirements(models, at("2026-11-17"));
is(ret.map(r => [r.name, r.start, r.end, r.category, r.url]), [
  ["Azure OpenAI retires o1, o3, o3-mini and 1 more", "2026-11-19", "2026-11-19", "ai", "aoai-tools.html"],
  ["Azure OpenAI retires gpt-4o", "2026-12-17", "2026-12-17", "ai", "aoai-tools.html"]], "grouped by day, models named once, 30 days out at most, past dates dropped");
is(ret[0].about.startsWith("Retiring: o1 2024-12-17, o3 2025-04-16, o3-mini 2025-01-31, o4-mini 2025-04-16, o3 2025-04-17."), true, "every version in the details");
is([ret[0].about.includes("notes"), ret[1].about.includes("notes")], [false, true], "Learn's qualifying notes are pointed to");
is(window.Events.retirements(models, at("2026-11-19")).map(r => r.start), ["2026-11-19", "2026-12-17", "2026-12-18"], "listed on the day itself");
is([window.Events.retirements(null).length, window.Events.retirements([{ model: "x" }], at("2026-11-17")).length], [0, 0], "no or malformed data: no rows");
is(agenda([ignite], at("2026-11-17"), undefined, models).map(e => e.name), ["Ignite", "Azure OpenAI retires o1, o3, o3-mini and 1 more", "Patch Tuesday", "Azure OpenAI retires gpt-4o"], "in date order with the rest");
is(agenda([ignite], at("2026-11-17")).map(e => e.name), ["Ignite", "Patch Tuesday"], "without models.json the agenda is unchanged");
// The real file: whatever retires next in it is a row the page can build.
const live = JSON.parse(readFileSync(new URL("../public/models.json", import.meta.url), "utf8"));
is(window.Events.retirements(live.models, at("2026-11-17")).every(r => r.name.startsWith("Azure OpenAI retires ") && r.about.startsWith("Retiring: ")), true, "models.json rows read");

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
console.log("events OK — soonest first, Patch Tuesday computed, model retirements grouped by day, over only after the last day");
