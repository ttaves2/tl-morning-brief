// Checks the patch list: CVE extraction, grouping, and stored status. Run: node scripts/test-patches.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/patches.js", import.meta.url), "utf8"))();
const { collect, search, open, recordUrl } = globalThis.window.Patches;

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
// --- exploited first ---------------------------------------------------------------------
const hot = collect([
  story("2026-10-24", "New and quiet", "CVE-2026-50001 has no known exploitation."),
  { ...story("2026-10-10", "Older but attacked", "CVE-2026-40001 and CVE-2026-40002."), exploited: ["CVE-2026-40002"] },
  { ...story("2026-10-12", "Typo in the field", "CVE-2026-30001."), exploited: ["CVE-2026-39999", 7, null] },
  story("2026-10-20", "Second story, same CVE", "CVE-2026-40002 again, no field here."),
]);
is(hot.map(r => [r.id, r.exploited]), [["CVE-2026-40002", true], ["CVE-2026-50001", false],
   ["CVE-2026-30001", false], ["CVE-2026-40001", false]],
   "exploited sorts first; the rest stay newest first; a sibling CVE in the same story is not flagged; an id the story does not name flags nothing");
is(collect([{ ...story("2026-10-10", "Not an array", "CVE-2026-20001."), exploited: "CVE-2026-20001" }])[0].exploited,
   false, "a string instead of an array flags nothing");

is(collect([]), [], "no stories");
is(collect(undefined), [], "missing stories");

// --- CISA KEV (kev.json) ---------------------------------------------------------------
const kev = { entries: [
  { cve: "CVE-2026-50001", added: "2026-10-30", due: "2026-11-13", ransomware: false },
  { cve: "CVE-2026-30001", added: "2026-10-29", due: "2026-11-01", ransomware: true },
  { cve: "CVE-2026-40001", added: "2026-10-29", due: "2026-02-30" },          // not a real date: ignored
  { cve: "not-a-cve", added: "2026-10-29", due: "2026-11-01" }, null] };
const listed = collect([
  story("2026-10-24", "New and quiet", "CVE-2026-50001 has no known exploitation."),
  { ...story("2026-10-10", "Older but attacked", "CVE-2026-40001 and CVE-2026-40002."), exploited: ["CVE-2026-40002"] },
  story("2026-10-12", "Written before CISA listed it", "CVE-2026-30001."),
], kev);
is(listed.map(r => [r.id, r.exploited, r.kev && r.kev.due]), [["CVE-2026-30001", true, "2026-11-01"], ["CVE-2026-50001", true, "2026-11-13"],
   ["CVE-2026-40002", true, null], ["CVE-2026-40001", false, null]],
   "a KEV listing marks a CVE exploited without any story saying so; soonest due date first, then unlisted exploited; a malformed entry counts for nothing");
const { kevText } = globalThis.window.Patches;
const at = Date.parse("2026-10-31T23:30:00Z");
is(kevText(listed[0].kev, at), "CISA KEV since 2026-10-29 · federal due date 2026-11-01, tomorrow · known ransomware use", "UTC calendar days");
is(kevText(listed[1].kev, at), "CISA KEV since 2026-10-30 · federal due date 2026-11-13, in 13 days", "no ransomware note when unknown");
is(kevText({ added: "2026-10-13", due: "2026-10-16" }, at), "CISA KEV since 2026-10-13 · federal due date 2026-10-16, 15 days ago", "a passed date");
is(kevText({ added: "2026-10-13", due: "2026-10-31" }, at), "CISA KEV since 2026-10-13 · federal due date 2026-10-31, today", "today");
is(kevText(null), "", "no entry, no text");
is(collect([story("2026-10-24", "x", "CVE-2026-50001.")], { entries: "nope" })[0].exploited, false, "a damaged kev.json flags nothing");

// Exact IDs must not pull in a sibling CVE mentioned in the same story.
is(search(rows, '  cve-2026-109618  ').map(r=>r.id), ['CVE-2026-109618'], 'complete CVE selects only its row');
is(search(rows, 'CVE-2026-99999'), [], 'absent complete CVE');
is(search(rows, 'php2shell').length, 2, 'title finds both CVEs from one story');
is(search(rows, '22.23.4').map(r=>r.id), ['CVE-2026-111497'], 'summary version search');
is(search(rows, 'WAF').map(r=>r.id), ['CVE-2026-111497'], 'secondary story is searched too');
is(search(rows, '111497').map(r=>r.id), ['CVE-2026-111497'], 'partial identifier');
is(search(rows, '   '), rows, 'empty search restores all rows in order');
is(search(rows, '.*'), [], 'search is literal, not a regular expression');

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
is(search(collect(retained.stories), 'fixture').map(r=>r.id), ['CVE-2026-99999'], 'retained snapshot source is searchable');
is(cache.set('CVE-2026-99999', 'patched'), true, 'retained CVEs can be resolved');
is(open(storage).get('CVE-2026-99999'), 'patched', 'old mark format remains readable');
is(cache.sync([{...original, summary:'Corrected current summary.'}]).stories[0].summary,
  'Corrected current summary.', 'current feed overrides stale snapshot of the same URL');
is(cache.sync([original]).stories[0].localSnapshot, undefined, 'live stories lose the snapshot label');
{
  // The flag must survive the story leaving both feeds, or open exploited work would drop down the list.
  const mem = new Map(), st = {getItem:k => mem.get(k) || null, setItem:(k,v) => mem.set(k,v)};
  open(st).sync([{...original, exploited:['CVE-2026-99999', 'CVE-2026-11111']}]);
  const kept = open(st).sync([]).stories[0];
  is([kept.localSnapshot, kept.exploited], [true, ['CVE-2026-99999']], 'exploited survives as a snapshot, minus ids the story does not name');
  is(collect([kept])[0].exploited, true, 'and still sorts and badges from the snapshot');
}
is(cache.sync([{...original,title:'Correction: issue withdrawn',summary:'No CVE applies.'}]).stories.length,
  0, 'current correction removing a CVE supersedes its cached version');

// KEV-only exploitation survives archive pruning, reloads and moving to another browser.
{
  const mem = () => { const m = new Map(); return {getItem:k => m.get(k) || null, setItem:(k,v) => m.set(k,v)}; };
  const st = mem();
  const entry = {cve:'CVE-2026-99999', added:'2026-10-20', due:'2026-11-01', ransomware:true};
  const catalog = {entries:[entry]};
  open(st).sync([original], catalog);
  const pruned = open(st);
  const row = collect(pruned.sync([], {entries:[]}).stories, {entries:[]})[0];
  is([row.exploited, row.kev.due, row.kev.ransomware, row.kev.saved], [true, entry.due, true, true],
    'KEV-only exploitation, due date and ransomware survive pruning and reload');
  is(kevText(row.kev, at).includes('saved KEV data; check CISA for updates'), true, 'cached catalog data is labelled');
  const phone = open(mem());
  is(phone.importJSON(pruned.exportJSON()).ok, true, 'backup accepts saved KEV metadata');
  is(collect(phone.sync([], {entries:[]}).stories)[0].kev, row.kev, 'KEV metadata travels in a backup');
  for (const badLoad of [null, {entries:'broken'}, {entries:[{...entry, due:'2026-02-30'}]}]) {
    const fallback = collect(open(st).sync([original], badLoad).stories, badLoad)[0];
    is([fallback.exploited, fallback.kev.due], [true, entry.due], 'failed or malformed catalog cannot erase saved listing');
  }
  const corrected = {...entry, due:'2026-11-13', ransomware:false};
  const fresh = collect(open(st).sync([original], {entries:[corrected]}).stories, {entries:[corrected]})[0];
  is([fresh.kev.due, fresh.kev.ransomware, fresh.kev.saved], [corrected.due, false, undefined], 'fresh listing replaces saved fields and label');
  // Same CVE in an old retained story must also lose its saved listing after a current correction.
  open(st).sync([{...original, url:'https://example.com/second'}], catalog);
  const removed = collect(open(st).sync([original], {entries:[]}).stories, {entries:[]})[0];
  is([removed.exploited, removed.kev], [false, null], 'current catalog removal clears every saved copy of this CVE');
  is(collect(open(st).sync([], {entries:[]}).stories)[0].exploited, false, 'removal survives another reload and pruning');
  const correctedStory = open(mem());
  correctedStory.sync([original], catalog);
  is(correctedStory.sync([{...original,title:'Withdrawn',summary:'No CVE applies.'}], catalog).stories, [], 'story correction removes KEV with its CVE');
  const backedUp = JSON.parse(pruned.exportJSON());
  const before = phone.exportJSON();
  for (const invalid of [null, {}, [{...entry,cve:'CVE-2026-11111'}], [{...entry,due:'2026-02-30'}],
    [{...entry,due:'2026-10-01'}], [{...entry,ransomware:'true'}], [entry,entry]]) {
    const broken = {...backedUp,stories:[{...original,kev:invalid}]};
    is(phone.importJSON(JSON.stringify(broken)).ok, false, 'malformed/unrelated KEV metadata rejects the whole backup');
  }
  is(phone.exportJSON(), before, 'rejected metadata leaves marks and snapshots unchanged');
  const legacy = open(mem());
  is(legacy.importJSON(JSON.stringify({...backedUp,stories:[original]})).ok, true, 'older backups without KEV still import');
  const blockedWrite = {getItem:st.getItem,setItem(){throw Error('quota');}};
  const attempted = open(blockedWrite).sync([original], catalog);
  is(attempted.saved, false, 'failed KEV snapshot write is reported');
  is(collect(attempted.stories, catalog)[0].exploited, true, 'current KEV still displays if storage fails');
}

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

// --- export / import: moving patch work between browsers ------------------------------
{
  const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
  const fixture = (id, url, published = "2026-10-20") =>
    ({ category: "security", title: `Fixture ${id}`, summary: "x", source: "Fixture", url, published });
  const backupOf = obj => JSON.stringify({ format: "morning-brief-patches", version: 1, marks: {}, stories: [], ...obj });

  // Desktop marks one CVE patched; the phone has its own marks and has never seen these stories.
  const desk = mem(), phone = mem();
  const d = open(desk);
  d.sync([fixture("CVE-2026-70001", "https://example.com/a"), fixture("CVE-2026-70002", "https://example.com/b")]);
  d.set("CVE-2026-70001", "patched");
  const backup = d.exportJSON();
  is(JSON.parse(backup).format, "morning-brief-patches", "export is a labelled, versioned file");

  const ph = open(phone);
  ph.set("CVE-2026-70001", "na");          // an older, conflicting opinion
  ph.set("CVE-2026-70003", "na");          // a mark the backup does not mention
  const result = ph.importJSON(backup);
  is([result.ok, result.marks, result.stories], [true, 1, 2], "imports a real backup and reports what it brought");
  is(open(phone).get("CVE-2026-70001"), "patched", "the imported mark wins for the same CVE");
  is(open(phone).get("CVE-2026-70003"), "na", "local marks the backup does not mention are kept");
  is(collect(open(phone).sync([]).stories).map(r => r.id).sort(), ["CVE-2026-70001", "CVE-2026-70002"],
     "stories the phone never saw arrive with the backup");

  // All or nothing: one bad entry rejects the file and changes nothing.
  const snapBefore = phone.m.get("patch-stories"), marksBefore = phone.m.get("patch-state");
  for (const [text, label] of [
    ["not json", "not JSON"],
    [backupOf({ format: "other" }), "wrong format"],
    [backupOf({ version: 2 }), "unknown version"],
    [backupOf({ marks: [] }), "marks as an array"],
    [backupOf({ marks: { "CVE-2026-1": "patched" } }), "a malformed CVE id"],
    [backupOf({ marks: { "CVE-2026-70009": "pwned" } }), "an unknown status"],
    [backupOf({ stories: [fixture("CVE-2026-70010", "javascript:alert(1)")] }), "a javascript: link"],
    [backupOf({ stories: [fixture("CVE-2026-70011", "https://example.com/ok"),
                          { ...fixture("CVE-2026-70012", "https://example.com/x"), published: "2026-02-30" }] }),
     "one impossible date among good stories"],
    [backupOf({ stories: [{ ...fixture("x", "https://example.com/n"), title: "no id", summary: "none" }] }), "a story with no CVE"],
    [backupOf({ stories: Array.from({ length: 501 }, (_, i) => fixture(`CVE-2026-${80000 + i}`, `https://example.com/h${i}`)) }),
     "more than 500 stories"],
  ]) is(open(phone).importJSON(text).ok, false, `rejects ${label}`);
  is(phone.m.get("patch-stories") === snapBefore && phone.m.get("patch-state") === marksBefore, true,
     "a rejected backup changes nothing");

  // Two keys, two writes: if the second fails, the first is put back.
  const flaky = mem();
  open(flaky).sync([fixture("CVE-2026-70020", "https://example.com/z")]);
  const flakyBefore = JSON.parse(flaky.m.get("patch-stories"));
  const halfway = { getItem: flaky.getItem, setItem: (k, v) => { if (k === "patch-state") throw Error("quota"); flaky.m.set(k, v); } };
  is(open(halfway).importJSON(backup).ok, false, "a failed second write fails the import");
  is(JSON.parse(flaky.m.get("patch-stories")), flakyBefore, "the first write is put back, so nothing is half-imported");
  is(open(flaky).get("CVE-2026-70001"), "open", "and no marks were applied");
  is(open(blocked).importJSON(backup).ok, false, "blocked storage cannot import");
}

// The official record link: only a validated id becomes a URL, so nothing stored can inject one.
is(recordUrl("CVE-2026-111497"), "https://www.cve.org/CVERecord?id=CVE-2026-111497", "record link for a real id");
is(recordUrl("CVE-2026-1"), null, "too-short id gets no link");
is(recordUrl("CVE-2026-1234&x=javascript:"), null, "anything after the id gets no link");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("patch list OK — CVE grouping, status migration, snapshots after pruning, corrections, unsafe storage, capacity, backup and restore");
