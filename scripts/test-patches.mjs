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

// --- snapshots survive pruning, but never trust cached URLs or shape ------------------
const memory = new Map();
const storage = {getItem:k => memory.get(k) || null, setItem:(k,v) => memory.set(k,v)};
const original = {category:'security', title:'Example CVE-2026-99999', summary:'A test-only fixture.',
  source:'Fixture', url:'https://example.com/patch', published:'2026-10-20'};
let cache = open(storage);
is(cache.sync([original]).saved, true, 'initial visit retains snapshots');
cache = open(storage);
let retained = cache.sync([]);
is(collect(retained.stories).map(r=>r.id), ['CVE-2026-99999'], 'open work survives removal from both feeds');
is(retained.stories[0].localSnapshot, true, 'retained-only stories are identified');
is(cache.set('CVE-2026-99999', 'patched'), true, 'retained CVEs can be resolved');
is(open(storage).get('CVE-2026-99999'), 'patched', 'old mark format remains readable');
is(cache.sync([{...original, summary:'Corrected current summary.'}]).stories[0].summary,
  'Corrected current summary.', 'current feed overrides stale snapshot of the same URL');
is(cache.sync([original]).stories[0].localSnapshot, undefined, 'live stories lose the snapshot label');
is(cache.sync([{...original,title:'Correction: issue withdrawn',summary:'No CVE applies.'}]).stories.length,
  0, 'current correction removing a CVE supersedes its cached version');

const hostile = [original, {...original,url:'javascript:alert(1)'}, {...original,published:'2026-02-30'},
  {...original,category:'invented'}, {...original,title:'x'.repeat(1001)}, {url:'https://example.com'}];
memory.set('patch-stories', JSON.stringify({version:1,stories:hostile}));
retained = open(storage).sync([]);
is(retained.stories.length, 1, 'bad cache records are rejected');
is(retained.damaged, true, 'discarded cache records are reported');
is(retained.stories[0].url, original.url, 'only safe HTTPS links survive');
const failing = open({getItem:storage.getItem, setItem:()=>{throw Error('quota');}});
retained = failing.sync([{...original,url:'https://example.com/new'}]);
is(retained.saved, false, 'failed snapshot write is reported');
is(retained.stories.length, 2, 'failed persistence still shows old and current stories');

const many = Array.from({length:501}, (_,i) => ({...original,title:`Fixture CVE-2026-${10000+i}`,url:`https://example.com/${i}`}));
retained = open(storage).sync(many);
is(retained.saved, false, 'capacity never silently discards unresolved work');
is(open(storage).sync([]).stories[0].url, original.url, 'failed capacity update preserves previous snapshots');
memory.set('patch-state', JSON.stringify(Object.fromEntries(many.map((_,i)=>[`CVE-2026-${10000+i}`,'patched']))));
is(open(storage).sync(many).saved, true, 'resolved history can make room at capacity');
is(JSON.parse(memory.get('patch-stories')).stories.length, 500, 'retained cache stays bounded');
is(JSON.parse(memory.get('patch-stories')).stories.some(s=>s.url === original.url), true,
  'unresolved story is retained when resolved history is trimmed');
for (const corrupt of ['{broken', '{"version":9,"stories":[]}', 'null']) {
  const recover = open({getItem:k=>k === 'patch-stories' ? corrupt : null, setItem(){}}).sync([original]);
  is(recover.damaged, true, 'corrupt snapshot envelope is reported');
  is(recover.stories.length, 1, 'corrupt snapshots cannot hide current work');
}

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("patch list OK — CVE grouping, status migration, snapshots after pruning, corrections, unsafe storage and capacity");
