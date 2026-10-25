// Checks the Azure Functions timer (NCRONTAB) explainer. Run: node scripts/test-cron-tools.mjs
//
// Every rule tested here was read from the NCrontab source, not a tutorial. The ones that
// differ from classic cron matter most, because those are what people get wrong.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/cron-tools.js", import.meta.url), "utf8"))();
const { parse, next } = globalThis.window.CronTools;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const rejects = (expr, pattern, label) => {
  try { parse(expr); failed++; console.error(`FAIL ${label}: "${expr}" was accepted`); }
  catch (e) { if (!pattern.test(e.message)) { failed++; console.error(`FAIL ${label}: message "${e.message}"`); } }
};
const iso = ms => new Date(ms).toISOString().replace(".000", "");
const runs = (expr, from, n = 3) => next(parse(expr), Date.parse(from), n).map(iso);

// --- parsing -------------------------------------------------------------------------
is(parse("0 */5 * * * *").fields.minute, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55], "*/5 minutes");
is(parse("0 5/10 * * * *").fields.minute, [5, 15, 25, 35, 45, 55], "a start with a step runs to the end");
is(parse("0 0 1-10/3 * * *").fields.hour, [1, 4, 7, 10], "a range with a step");
is(parse("0 0 0 1,15 * *").fields.day, [1, 15], "a list");
is(parse("0 0 9 * * Mon-Fri").fields.dow, [1, 2, 3, 4, 5], "weekday names");
is(parse("0 0 0 1 Ju *").fields.month, [6], "'Ju' is June: first prefix match in list order");
is(parse("0 0 0 1 jul *").fields.month, [7], "names are case-insensitive");
is(parse("0 0 0 * * W").fields.dow, [3], "a lone W in the weekday field is Wednesday, not a special token");

rejects("*/5 * * * *", /six fields.*"0 \*\/5 \* \* \* \*"/, "five fields gets the seconds-first hint");
rejects("00:05:00", /TimeSpan/, "a TimeSpan is explained, not misread");
rejects("0 0 12 * * ?", /no \? or #/, "? is not NCRONTAB");
rejects("0 0 0 ? * 2#1", /no \? or #/, "# is not NCRONTAB");
rejects("0 0 0 * * 7", /Use 0 for Sunday/, "7 is not Sunday in NCRONTAB");
rejects("0 0 0 L * *", /not a valid value/, "Quartz's L fails as an ordinary value");
rejects("60 * * * * *", /out of range/, "seconds stop at 59");
rejects("0 0 0 * * 5-1", /backwards/, "a backwards range");
rejects("0 0 0 0 * *", /out of range/, "day of month starts at 1");
rejects("", /Enter a schedule/, "empty");

// --- next runs (UTC) ---------------------------------------------------------------
is(runs("0 */5 * * * *", "2026-10-25T08:02:30Z"),
   ["2026-10-25T08:05:00Z", "2026-10-25T08:10:00Z", "2026-10-25T08:15:00Z"], "every five minutes");
is(runs("0 */5 * * * *", "2026-10-25T08:05:00Z", 1), ["2026-10-25T08:10:00Z"], "strictly after, never the current instant");

// The difference from classic cron: both day fields restricted means BOTH must match.
// Classic cron would fire on Friday 2 January 2026; NCRONTAB waits for Friday the 13th.
is(runs("0 0 0 13 * 5", "2026-01-01T00:00:00Z", 2), ["2026-02-13T00:00:00Z", "2026-03-13T00:00:00Z"],
   "day-of-month AND day-of-week: Friday the 13th, not every Friday");

is(runs("0 0 0 29 2 *", "2026-01-01T00:00:00Z", 1), ["2028-02-29T00:00:00Z"], "29 February waits for a leap year");
is(runs("0 0 0 31 2 *", "2026-01-01T00:00:00Z"), [], "31 February never runs");
is(runs("0 0 0 31 * *", "2026-04-01T00:00:00Z", 1), ["2026-05-31T00:00:00Z"], "the 31st skips 30-day months");
is(runs("0 0 0 1 1 *", "2026-10-25T08:00:00Z", 1), ["2027-01-01T00:00:00Z"], "across a year boundary");
is(runs("0 0 0 * * 0", "2026-10-25T08:00:00Z", 1), ["2026-11-01T00:00:00Z"],
   "Sunday is 0; today's midnight has passed, so next Sunday");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("timer schedules OK — NCRONTAB six fields, AND day matching, 0-6 weekdays, prefix names, calendar edges");
