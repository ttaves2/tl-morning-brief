// Checks the archive's week grouping. Run: node scripts/test-archive.mjs
//
// Weeks start on Monday, in UTC. The cases that matter are the boundaries: Sunday belongs
// to the week that started six days earlier, and a week can start in one year and end in
// the next.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/archive-weeks.js", import.meta.url), "utf8"))();
const { weekOf, group } = globalThis.window.ArchiveWeeks;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

is(weekOf("2026-10-19"), "2026-10-19", "Monday is its own week");
is(weekOf("2026-10-22"), "2026-10-19", "Thursday");
is(weekOf("2026-10-25"), "2026-10-19", "Sunday belongs to the week before, not the next");
is(weekOf("2026-09-30"), "2026-09-28", "Wednesday, previous month");
is(weekOf("2027-01-01"), "2026-12-28", "a week that starts in one year and ends in the next");
is(weekOf("2026-01-04"), "2025-12-29", "a Sunday whose week began the previous year");

const s = (published, title) => ({ published, title });
const grouped = group([
  s("2026-09-30", "outage"), s("2026-10-22", "litellm"),
  s("2026-10-20", "early in week"), s("2026-10-25", "sunday"),
]);
is(grouped.map(([w]) => w), ["2026-10-19", "2026-09-28"], "newest week first");
is(grouped[0][1].map(x => x.title), ["sunday", "litellm", "early in week"], "newest story first within a week");
is(group([]), [], "empty archive");
is(group(undefined), [], "missing archive");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("archive weeks OK — Monday start, Sunday and year boundaries, ordering");
