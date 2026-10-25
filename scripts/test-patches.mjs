// Checks the patch list: CVE extraction, grouping, and stored status. Run: node scripts/test-patches.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/patches.js", import.meta.url), "utf8"))();
const { collect, open } = globalThis.window.Patches;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

// --- extraction and grouping ---------------------------------------------------------
const story = (published, title, summary = "") => ({ published, title, summary });
const rows = collect([
  story("2026-10-20", "PHP2Shell", "CVE-2026-109618 and CVE-2026-109619 are unauthenticated RCEs."),
  story("2026-10-23", "Node Brotli CVE-2026-111497", "Fixed in 22.23.4."),
  story("2026-10-23", "Azure WAF rule", "Mitigates CVE-2026-111497 until you upgrade."),
  story("2026-10-24", "Mentions it twice", "CVE-2026-76519 ... again CVE-2026-76519."),
  story("2026-10-22", "Malformed ids", "CVE-26-1, CVE-2026-12, cve-2026-12345 and XCVE-2026-55555 are not CVEs."),
]);
is(rows.map(r => r.id), ["CVE-2026-76519", "CVE-2026-111497", "CVE-2026-109619", "CVE-2026-109618"],
   "newest first; two from one story; malformed and lower-case ids ignored");
is(rows.find(r => r.id === "CVE-2026-111497").stories.map(s => s.title),
   ["Node Brotli CVE-2026-111497", "Azure WAF rule"], "one CVE groups every story that mentions it");
is(rows.find(r => r.id === "CVE-2026-76519").stories.length, 1, "a CVE named twice in one story counts once");
is(collect([]), [], "no stories");
is(collect(undefined), [], "missing stories");

// --- stored status ----------------------------------------------------------------------
const store = (initial = null) => {
  let v = initial;
  return { getItem: () => v, setItem: (_, x) => { v = x; }, get raw() { return v; } };
};
let s = store();
let p = open(s);
is(p.get("CVE-2026-76519"), "open", "unmarked is open");
is(p.set("CVE-2026-76519", "patched"), true, "mark patched");
is(open(s).get("CVE-2026-76519"), "patched", "status survives a reload");
is(p.set("CVE-2026-76519", "open"), true, "reopen");
is(JSON.parse(s.raw), {}, "reopening removes the mark rather than storing 'open'");
is(p.set("not-a-cve", "patched"), false, "rejects an id that is not a CVE");
is(p.set("CVE-2026-76519", "ignored"), false, "rejects an unknown status");

// Damaged or hostile storage is ignored rather than trusted.
is(open(store("{not json")).get("CVE-2026-1111"), "open", "corrupt JSON");
const mixed = open(store(JSON.stringify({ "CVE-2026-1111": "patched", "CVE-2026-2222": "<img onerror=x>",
                                          "__proto__": "patched", "evil": "na" })));
is([mixed.get("CVE-2026-1111"), mixed.get("CVE-2026-2222")], ["patched", "open"], "only known ids and statuses survive");
is(open(store("[1,2]")).get("CVE-2026-1111"), "open", "an array is not a status map");

// Blocked storage: reading still works, a failed write keeps the previous state.
const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } };
const b = open(blocked);
is(b.get("CVE-2026-1111"), "open", "blocked storage reads as all open");
is(b.set("CVE-2026-1111", "patched"), false, "a failed write reports failure");
is(b.get("CVE-2026-1111"), "open", "and does not pretend it stuck");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("patch list OK — CVE extraction and grouping, persistence, hostile and blocked storage");
