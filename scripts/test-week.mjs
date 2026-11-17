// Checks "This week": what it selects and the note it copies. Run: node scripts/test-week.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;   // as in a browser: events.js reads PatchTuesday as a global
for (const f of ["deadlines.js", "patch-tuesday.js", "events.js", "patches.js", "brief-copy.js", "week.js"])
  new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { Week, BriefCopy } = window;

const now = Date.parse("2026-10-30T09:00:00Z");
const story = (published, extra = {}) => ({ category: "security", title: `Story ${published}`, summary: "s", source: "Src",
  url: `https://example.com/${published}${extra.tag || ""}`, published, ...extra });

// Seven calendar days in UTC, today included: 24 to 30 October.
const news = [story("2026-10-30"), story("2026-10-24", { category: "dotnet" }), story("2026-10-23"),
  story("2026-10-31", { tag: "future" }), story("2026-10-29", { category: "ai" })];
const archive = [story("2026-10-25", { category: "azure" }), { ...story("2026-10-30"), title: "Archived copy" }, story("2026-10-20")];
const w = Week.pick({ news, archive, now });
assert.equal(w.from, "2026-10-24");
assert.equal(w.to, "2026-10-30");
assert.deepEqual(w.stories.map(s => s.published), ["2026-10-30", "2026-10-24", "2026-10-25", "2026-10-29"],
  "in window only, category order (security, .NET, Azure, AI), the front page's copy of a duplicate");
assert.equal(w.stories[0].title, "Story 2026-10-30");

// Exploited CVEs come from patches.js's own rule: only ids the story names.
const cve = story("2026-10-28", { title: "Fix CVE-2026-1111 and CVE-2026-2222", exploited: ["CVE-2026-1111", "CVE-2026-9999"] });
const e = Week.pick({ news: [cve], now });
assert.deepEqual(e.exploited.map(r => r.ids), [["CVE-2026-1111"]]);
// Two exploited CVEs in one story are one line: one thing to patch.
const both = Week.pick({ news: [{ ...cve, exploited: ["CVE-2026-1111", "CVE-2026-2222"] }], now }).exploited;
assert.deepEqual(both.map(r => [r.ids.sort(), r.story.url]), [[["CVE-2026-1111", "CVE-2026-2222"], cve.url]]);
// CISA due dates: a KEV listing marks a CVE exploited, the story's line carries its soonest due date, and lines sort by it.
const kev = { entries: [{ cve: "CVE-2026-2222", added: "2026-10-27", due: "2026-11-17", ransomware: false },
                        { cve: "CVE-2026-1111", added: "2026-10-27", due: "2026-11-10", ransomware: false },
                        { cve: "CVE-2026-3333", added: "2026-10-27", due: "2026-11-03", ransomware: false }] };
const other = story("2026-10-29", { title: "CVE-2026-3333 in another product" }), plain = story("2026-10-30", { title: "CVE-2026-4444 flagged by its vendor", exploited: ["CVE-2026-4444"] });
const dated = Week.pick({ news: [plain, { ...cve, exploited: undefined }, other], kev, now }).exploited;
assert.deepEqual(dated.map(r => [r.ids.sort().join(" "), r.due]), [["CVE-2026-3333", "2026-11-03"], ["CVE-2026-1111 CVE-2026-2222", "2026-11-10"], ["CVE-2026-4444", null]]);
assert.match(window.BriefCopy.weekMarkdown({ from: "a", to: "b", exploited: dated }), /- CVE-2026-3333: CVE-2026-3333 in another product \(CISA due 2026-11-03\)/);
assert.doesNotMatch(window.BriefCopy.weekMarkdown({ exploited: [{ ids: ["CVE-2026-1"], story: { title: "x" }, due: "soon\n# h" }] }), /soon|# h/, "only a plain date reaches the note");

// Deadlines: the next 30 days, not ones already gone. Events: the next 14 days, Patch Tuesday included.
const runtimes = [{ name: "Soon", eol: "2026-11-10" }, { name: "Gone", eol: "2026-10-20" }, { name: "Later", eol: "2027-01-01" }];
const events = [{ name: "Near", start: "2026-11-05", end: "2026-11-06" }, { name: "Far", start: "2026-12-01", end: "2026-12-01" },
                { name: "Over", start: "2026-10-01", end: "2026-10-02" }];
const d = Week.pick({ runtimes, events, now });
assert.deepEqual(d.deadlines.map(r => r.name), ["Soon"]);
assert.deepEqual(d.events.map(r => r.name), ["Near", "Patch Tuesday"], "Patch Tuesday is 10 November 2026");
const models = [{ model: "o3", version: "2025-04-16", retires: "2026-11-12" }, { model: "gpt-4o", version: "1", retires: "2026-11-30" }];
assert.deepEqual(Week.pick({ runtimes, events, models, now }).events.map(r => r.name), ["Near", "Patch Tuesday", "Azure OpenAI retires o3"],
  "Azure OpenAI retirements in the next 14 days are dates too; later ones wait");

// Missing files leave sections empty, not an error.
const none = Week.pick({ now });
assert.deepEqual([none.stories, none.exploited, none.deadlines].map(a => a.length), [0, 0, 0]);

// The note: sections in order, untrusted text escaped, unsafe links dropped.
const note = BriefCopy.weekMarkdown({ ...w, stories: [...w.stories, story("2026-10-26", { category: "ai", title: "[Patch](https://evil.example)", url: "javascript:alert(1)" })],
  exploited: e.exploited, deadlines: d.deadlines, events: d.events }, { labels: { security: "Security", dotnet: ".NET", azure: "Azure", ai: "AI" }, href: "https://mb.taveslabs.com/week" });
const lines = note.split("\n");
assert.equal(lines[0], "# Morning brief: 2026-10-24 to 2026-10-30");
assert.equal(lines[1], "5 stories published in these seven days");
assert.deepEqual(lines.filter(l => l.startsWith("## ")),
  ["## Exploited: patch first", "## Security", "## .NET", "## Azure", "## AI", "## Support ending in the next 30 days", "## Coming up in the next 14 days"]);
assert.ok(note.includes("- CVE-2026-1111: Fix CVE-2026-1111 and CVE-2026-2222\n  https://example.com/2026-10-28\n"));
assert.ok(note.includes("- \\[Patch\\](https://evil.example)\n  Src · 2026-10-26"), "a title cannot become a link, and a javascript: URL is dropped");
assert.ok(!note.includes("javascript:"));
assert.ok(note.includes("- Soon: 2026-11-10") && note.includes("- Near: 2026-11-05 to 2026-11-06") && note.includes("- Patch Tuesday: 2026-11-10\n"));
assert.ok(lines.every((l, i) => !l.startsWith("## ") || i === 0 || lines[i - 1] === ""), "a blank line before every heading");
assert.equal(BriefCopy.weekMarkdown({ from: "a", to: "b" }).trim().split("\n").pop(), "Nothing this week.");

console.log("This week OK — seven UTC days, category order, duplicates, exploited CVEs, deadlines and dates, and the escaped note.");
