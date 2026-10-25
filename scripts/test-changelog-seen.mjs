// Checks "new since your last visit" on the changelog. Run: node scripts/test-changelog-seen.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/changelog-seen.js", import.meta.url), "utf8"))();
const { mark } = globalThis.window.ChangelogSeen;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
const e = at => ({ at, title: at });
const sorted = s => [...s].sort();

const night1 = [e("2026-10-24T19:33:34Z"), e("2026-10-24T19:33:34Z"), e("2026-10-25T08:00:00Z")];
const night2 = [...night1, e("2026-10-25T21:00:00Z"), e("2026-10-25T21:30:00Z")];

let store = mem(), session = mem();
is(sorted(mark(night1, store, session)), [], "a first visit calls nothing new");
is(store.m.get("changelog-seen"), "2026-10-25T08:00:00Z", "and records the newest entry");

session = mem();                                    // a new visit, after two more runs
is(sorted(mark(night2, store, session)), ["2026-10-25T21:00:00Z", "2026-10-25T21:30:00Z"], "the overnight entries are new");
is(sorted(mark(night2, store, session)), ["2026-10-25T21:00:00Z", "2026-10-25T21:30:00Z"],
   "reloading in the same visit keeps the badges");
is(sorted(mark(night2, store, mem())), [], "the next visit with nothing added shows nothing new");

// Entries that share a timestamp (the backfilled ones do) are never new once their stamp is seen.
store = mem(); store.setItem("changelog-seen", "2026-10-24T19:33:34Z");
is(sorted(mark(night1, store, mem())), ["2026-10-25T08:00:00Z"], "a shared stamp already seen is not new");

// Damaged or hostile storage: say nothing rather than call everything new.
store = mem(); store.setItem("changelog-seen", "<script>");
is(sorted(mark(night2, store, mem())), [], "an unreadable seen value is treated as no visit");
session = mem(); session.setItem("changelog-new", "{broken");
is(sorted(mark(night2, mem(), session)), [], "a damaged session value is ignored");
const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } };
is(sorted(mark(night2, blocked, blocked)), [], "blocked storage marks nothing and does not throw");
is(sorted(mark([], mem(), mem())), [], "no entries");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("changelog new-since-visit OK — first visit, overnight entries, reload, shared stamps, bad storage");
