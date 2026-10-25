// Checks when the news page calls the brief stale. Run: node scripts/test-freshness.mjs
//
// Too eager and it nags every morning the refresh is a little late; too lax and a dead
// pipeline goes unnoticed. The boundary is the thing to test.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/freshness.js", import.meta.url), "utf8"))();
const { age, STALE_AFTER_HOURS } = globalThis.window.Freshness;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

const UPDATED = "2026-10-25T06:00:00Z";
const at = hours => Date.parse(UPDATED) + hours * 36e5;

is(age(UPDATED, at(1)).stale, false, "an hour after the refresh");
is(age(UPDATED, at(25)).stale, false, "next morning, before today's run has happened");
is(age(UPDATED, at(STALE_AFTER_HOURS - 0.01)).stale, false, "just inside the slack");
is(age(UPDATED, at(STALE_AFTER_HOURS)).stale, true, "a missed refresh");
is(age(UPDATED, at(STALE_AFTER_HOURS)).days, 1, "30 hours is one day old");
is(age(UPDATED, at(24 * 3 + 5)).days, 3, "three days old");
is(age(UPDATED, at(-2)).stale, false, "a stamp from the future (clock skew) is not stale");
is(age(UPDATED, at(-2)).days, 0, "and is never a negative age");
is(age("not a date", at(1)), null, "an unreadable stamp says nothing rather than guess");
is(age(undefined, at(1)), null, "a missing stamp says nothing");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log(`freshness OK — stale after ${STALE_AFTER_HOURS}h, skew and unreadable stamps handled`);
