// Checks search across the site. Run: node scripts/test-site-search.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["item-links.js", "patches.js", "patch-tuesday.js", "events.js", "site-search.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const load = f => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));

const story = (title, extra = {}) => ({ category: "security", title, summary: "s", source: "Src", url: `https://example.com/${encodeURIComponent(title)}`, published: "2026-10-20", ...extra });
const docs = SiteSearch.index({
  tools: [{ title: "JWT decoder", url: "jwt-tools.html", summary: "Inspect claims", keywords: "token bearer" },
          { title: "Bad", url: "javascript:alert(1)" }],
  news: [story("Patch CVE-2026-1111 in Node", { exploited: ["CVE-2026-1111"] }), story("Angular 21 ships", { category: "angular" })],
  archive: [story("Patch CVE-2026-1111 in Node"), story("Old token leak", { published: "2026-10-01" }), story("Newer token bug", { published: "2026-10-10" })],
  releases: [{ name: ".NET 8", track: "LTS", version: "8.0", eol: "2026-11-10", stack: "dotnet", note: "Move to .NET 10" }],
  hardening: [{ id: "https-metadata", title: "Require HTTPS metadata", area: "ASP.NET Core", why: "JWT bearer tokens", source: "Learn" }],
  tips: [{ date: "2026-10-26", title: "First tip", body: "token", source: "x" }, { date: "2026-10-28", title: "Second tip", body: "token", source: "x" }],
  events: [{ name: ".NET Conf", start: "2026-11-10", end: "2026-11-12", where: "Online", about: "Launch", source: "MS" },
           { name: "Old .NET summit", start: "2026-10-01", end: "2026-10-02", where: "Online", about: "Over", source: "MS" }],
  models: [{ model: "o3-mini", version: "2025-01-31", retires: "2026-11-19" }, { model: "gone", version: "1", retires: "2026-10-01" }],
  now: Date.parse("2026-10-30T12:00:00Z"),
  changelog: [{ at: "2026-10-25T01:00:00Z", title: "JWT decoder", summary: "token tool", model: "m", link: "jwt-tools.html" },
              { at: "2026-10-26T01:00:00Z", title: "Fix", summary: "token", model: "m", link: "javascript:x" }]
});
const find = q => SiteSearch.search(docs, q).map(([label, rows]) => [label, rows.map(r => r.title)]);

// Every word must match, case-insensitively, across title and text; groups come in a fixed order.
assert.deepEqual(find("TOKEN"), [
  ["Tools", ["JWT decoder"]], ["Hardening checklist", ["Require HTTPS metadata"]],
  ["Tips", ["Second tip", "First tip"]], ["Archive", ["Newer token bug", "Old token leak"]], ["Changelog", ["Fix", "JWT decoder"]]]);
assert.deepEqual(find("jwt token"), [["Tools", ["JWT decoder"]], ["Hardening checklist", ["Require HTTPS metadata"]], ["Changelog", ["JWT decoder"]]]);
// A story on the front page and in the archive is listed once, as news; its CVE goes to the patch list.
assert.deepEqual(find("cve-2026-1111"), [["News", ["Patch CVE-2026-1111 in Node"]], ["Patch list", ["CVE-2026-1111"]]]);
const cve = SiteSearch.search(docs, "CVE-2026-1111")[1][1][0];
assert.equal(cve.url, "patches.html?q=CVE-2026-1111");
assert.match(cve.meta, /^Exploited · /);
// Radar, events and links: every result points at an https page or a page on this site.
assert.deepEqual(find(".net"), [["Release radar", [".NET 8"]], ["Hardening checklist", ["Require HTTPS metadata"]], ["Coming up", [".NET Conf", "Patch Tuesday"]]],
  "the checklist item matches through its area, ASP.NET Core; a finished event is left out, as on the Coming up page; Patch Tuesday is in, as there");
assert.deepEqual(find("o3-mini"), [["Coming up", ["Azure OpenAI retires o3-mini"]]], "a model retirement is found as on the Coming up page");
assert.equal(docs.find(d => d.title === "Azure OpenAI retires o3-mini").url, ItemLinks.href("event", { start: "2026-11-19", name: "Azure OpenAI retires o3-mini" }), "links to its card on the Coming up page");
assert.ok(!docs.some(d => /retires gone/.test(d.title)), "a past retirement is not listed");
assert.ok(docs.every(d => /^https:\/\//.test(d.url) || /^[a-z0-9-]+\.html([?#]|$)/.test(d.url)), "no javascript: or other links");
assert.equal(docs.find(d => d.title === "Fix").url, "changelog.html", "an unsafe changelog link falls back to the changelog page");
assert.ok(!docs.some(d => d.title === "Bad"));
// Title matches come first within a group.
assert.deepEqual(SiteSearch.search(SiteSearch.index({ news: [story("Other", { summary: "about angular" }), story("Angular news")] }), "angular")[0][1].map(r => r.title), ["Angular news", "Other"]);
// Literal text: punctuation and markup are just characters.
assert.deepEqual(find("<img>"), []);
assert.deepEqual(find("(."), []);
assert.deepEqual(find("   "), []);
// Missing sources are fine.
assert.deepEqual(SiteSearch.search(SiteSearch.index({}), "x"), []);

// Reference pages: their own group, after tools; a section links to its anchor; anything but a page on this site is dropped.
const withPages = SiteSearch.index({ tools: [{ title: "SDK resolver", url: "sdk-tools.html", summary: "global.json BinaryFormatter-free" }],
  pages: [{ title: "BinaryFormatter always throws", text: "Serialization .NET 9", meta: "Moving off .NET 8 and 9 · .NET 9", url: "dotnet-upgrade.html#binaryformatter" },
          { title: "Bad", text: "BinaryFormatter", url: "javascript:alert(1)" }, { title: "", text: "BinaryFormatter", url: "about.html" }] });
assert.deepEqual(SiteSearch.search(withPages, "binaryformatter").map(([label, rows]) => [label, rows.map(r => r.url)]),
  [["Tools", ["sdk-tools.html"]], ["Pages", ["dotnet-upgrade.html#binaryformatter"]]]);

// search.html reads those pages by structure: every upgrade change and every About section needs an id and a heading,
// or its result would have nowhere to land. This keeps the pages and the loader in step.
const html = f => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");
const changes = [...html("dotnet-upgrade.html").matchAll(/<div class="change"( id="([a-z0-9-]+)")?>\s*<h3>/g)];
assert.equal(changes.length, 17, "the upgrade guide's 17 changes");
assert.ok(changes.every(m => m[2]), "every change has an id");
const h2 = [...html("about.html").matchAll(/<h2( id="[a-z0-9-]+")?>/g)];
assert.ok(h2.length >= 7 && h2.every(m => m[1]), "every About section has an id");
assert.ok(html("search.html").includes('page("dotnet-upgrade.html"') && html("search.html").includes('page("about.html"'));

// Against the real files: every content file the page reads is indexed, and a known entry is found.
const real = SiteSearch.index({ news: load("news.json").stories, archive: load("archive.json").stories, tips: load("tips.json").tips,
  hardening: load("hardening.json").items, events: load("events.json").events, releases: load("releases.json").runtimes, changelog: load("changelog.json").entries });
for (const kind of ["news", "archive", "radar", "hardening", "tip", "event", "change"]) assert.ok(real.some(d => d.kind === kind), kind);
assert.ok(SiteSearch.search(real, "hidden characters").some(([label]) => label === "Changelog"));

// The page and the OpenSearch description agree on where a search goes.
const xml = readFileSync(new URL("../public/opensearch.xml", import.meta.url), "utf8");
assert.match(xml, /template="https:\/\/mb\.taveslabs\.com\/search\.html\?q=\{searchTerms\}"/);
assert.ok(readFileSync(new URL("../public/search.html", import.meta.url), "utf8").includes('new URLSearchParams(location.search).get("q")'));

console.log("site search OK — every word, any case, fixed group order, de-duplicated stories, CVEs to the patch list, safe links only, newest first, real files indexed.");
