// Checks the Patch Tuesday dates on the patch list. Run: node scripts/test-patch-tuesday.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/patch-tuesday.js", import.meta.url), "utf8"))();
const { secondTuesday, releaseAt, around, daysUntil, endingOn } = globalThis.window.PatchTuesday;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const iso = ms => new Date(ms).toISOString().replace(".000", "");

// An independent oracle: walk the month and count Tuesdays. Ten years of months, so every
// weekday the 1st can fall on is covered, including leap Februaries.
for (let y = 2026; y < 2036; y++) for (let m = 0; m < 12; m++) {
  let tuesdays = 0, day = 0;
  while (tuesdays < 2) { day++; if (new Date(Date.UTC(y, m, day)).getUTCDay() === 2) tuesdays++; }
  is(secondTuesday(y, m), day, `second Tuesday of ${y}-${m + 1}`);
}

// Known dates, checked by hand against a calendar (25 Oct 2026 is a Sunday).
is(iso(releaseAt(2026, 9)), "2026-10-13T17:00:00Z", "October 2026: PDT, so 17:00 UTC");
is(iso(releaseAt(2026, 10)), "2026-11-10T18:00:00Z", "November 2026: PST, so 18:00 UTC");
is(iso(releaseAt(2026, 8)), "2026-09-08T17:00:00Z", "a month that starts on a Tuesday: the 8th");
// March goes either way: DST starts on the second Sunday, which can fall before or after the
// second Tuesday. (My first expectation here assumed March was always PDT; it is not.)
is(iso(releaseAt(2026, 2)), "2026-03-10T17:00:00Z", "March 2026: DST started on the 8th, so PDT");
is(iso(releaseAt(2027, 2)), "2027-03-09T18:00:00Z", "March 2027: DST starts on the 14th, so still PST");

const at = s => around(Date.parse(s));
is(Object.values(at("2026-10-26T01:00:00Z")).map(iso), ["2026-10-13T17:00:00Z", "2026-11-10T18:00:00Z"], "tonight");
is(Object.values(at("2026-10-13T16:59:59Z")).map(iso), ["2026-09-08T17:00:00Z", "2026-10-13T17:00:00Z"],
   "a second before release, it is still next");
is(Object.values(at("2026-10-13T17:00:00Z")).map(iso), ["2026-10-13T17:00:00Z", "2026-11-10T18:00:00Z"],
   "at the release instant it becomes the previous one");
is(Object.values(at("2026-12-20T00:00:00Z")).map(iso), ["2026-12-08T18:00:00Z", "2027-01-12T18:00:00Z"], "across a year end");
is(Object.values(at("2027-01-05T00:00:00Z")).map(iso), ["2026-12-08T18:00:00Z", "2027-01-12T18:00:00Z"], "back across a year start");

// Whole days apart at the same clock time, so the answer holds in any time zone this runs in.
const now = Date.parse("2026-10-26T12:00:00Z");
is(daysUntil(now, now), 0, "today");
is(daysUntil(now + 864e5, now), 1, "tomorrow");
is(daysUntil(now + 15 * 864e5, now), 15, "fifteen days, across the November DST change");

// .NET end-of-life dates fall on Patch Tuesday; endingOn names what gets its last update then.
const radar = [{ name: ".NET 9", eol: "2026-11-10" }, { name: ".NET 8", eol: "2026-11-10" },
               { name: "Node 22", eol: "2027-04-30" }, { name: "Old", eol: "2026-11-09" }];
is(endingOn(radar, releaseAt(2026, 10)).map(r => r.name), [".NET 9", ".NET 8"], "rows ending on 10 November 2026");
is(endingOn(radar, releaseAt(2026, 9)), [], "nothing ends on 13 October");
is(endingOn(undefined, releaseAt(2026, 10)), [], "no radar data");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("Patch Tuesday OK — second Tuesday for ten years, 10:00 Pacific in PST and PDT, next/previous at the edges");
