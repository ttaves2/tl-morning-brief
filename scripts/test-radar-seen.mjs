// Checks the radar's "changed since your last visit". Run: node scripts/test-radar-seen.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/radar-seen.js", import.meta.url), "utf8"))();
const { changes } = globalThis.window.RadarSeen;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
const list = map => [...map];

const day1 = [{ name: ".NET 10", version: "10.0.13", eol: "2028-11-14" },
              { name: "Angular 20", version: "20.x", eol: "2026-11-28" }];
const day2 = [{ name: ".NET 10", version: "10.0.14", eol: "2028-11-14" },
              { name: "Angular 20", version: "20.x", eol: "2026-11-21" },
              { name: "Node 26", version: "26.12.1", eol: "2029-04-30" }];

let local = store(), tab = store();
is(list(changes(day1, "d1", local, tab)), [], "first visit shows nothing, not everything");
tab = store();                                            // a new visit
is(list(changes(day1, "d1", local, tab)), [], "same data next visit: nothing changed");
tab = store();
const seen = changes(day2, "d2", local, tab);
is(list(seen), [[".NET 10", { version: "10.0.13" }], ["Angular 20", { eol: "2026-11-28" }], ["Node 26", { added: true }]],
   "a new patch, a moved date and a new row are each reported with what they were");
is(list(changes(day2, "d2", local, tab)), list(seen), "a reload in the same visit keeps the badges");
tab = store();
is(list(changes(day2, "d2", local, tab)), [], "the next visit has seen them");
{
  // A morning run deploys while the tab is open: the held result belongs to the old data.
  const l = store(), t = store();
  changes(day1, "d1", l, store());
  is(list(changes(day1, "d1", l, t)), [], "visit starts on day 1 data");
  is(list(changes(day2, "d2", l, t)).length, 3, "new data in the same tab is compared, not answered from the held result");
}

// Damaged or hostile storage is never read as "everything changed".
for (const [label, raw] of [["not JSON", "{oops"], ["an array", "[1]"], ["a string", '"x"']]) {
  const l = store(); l.setItem("radar-seen", raw);
  is(list(changes(day2, "d2", l, store())), [], `damaged seen value (${label}) counts as a first visit`);
}
{
  const l = store();
  l.setItem("radar-seen", JSON.stringify({ ".NET 10": "10.0.13", "Angular 20": ["20.x", 5], "Node 26": ["26.12.1", "2029-04-30"] }));
  is(list(changes(day2, "d2", l, store())), [], "a damaged row says nothing rather than claiming a change or a new row");
}
{
  const t = store();
  t.setItem("radar-changes", JSON.stringify({ updated: "d2", changes: {
    ".NET 10": { version: "<img src=x>" }, "Angular 20": { added: "yes" }, "Node 26": 7, "x": { eol: 3 } } }));
  is(list(changes(day2, "d2", store(), t)), [[".NET 10", { version: "<img src=x>" }]],
     "held values keep only known shapes (the page escapes the text; this only filters shape)");
}
// Blocked storage: no throw, nothing shown.
const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } };
is(list(changes(day2, "d2", blocked, blocked)), [], "blocked storage shows nothing and does not throw");
is(list(changes([{ name: 5 }, null, { name: "ok", version: "1", eol: "2030-01-01" }], "d", store(), store())), [],
   "malformed rows are skipped");

if (failed) { console.error(`${failed} radar-seen check(s) failed`); process.exit(1); }
console.log("radar changes OK — first visit, patch, date move, new row, session hold, damaged and blocked storage");
