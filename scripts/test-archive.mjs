// Checks the archive's week grouping, filtering, stack matching and page wiring.
// Run: node scripts/test-archive.mjs
//
// Weeks start on Monday, in UTC. The cases that matter are the boundaries: Sunday belongs
// to the week that started six days earlier, and a week can start in one year and end in
// the next.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const store = new Map();
const context = vm.createContext({
  window: {},
  localStorage: {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: k => store.delete(k)
  },
  fetch: async () => ({
    json: async () => ({
      items: [
        { id: "net8", label: ".NET 8", group: ".NET", match: ["net 8", "dotnet 8"] },
        { id: "asb", label: "Service Bus", group: "Azure", match: ["service bus", "sbmp"] }
      ]
    })
  })
});
for (const file of ["stack", "archive-weeks"]) {
  vm.runInContext(readFileSync(new URL(`../public/${file}.js`, import.meta.url), "utf8"), context);
  Object.assign(context, context.window);
}
await context.Stack.load();

const { weekOf, matches, select, group } = context.window.ArchiveWeeks;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};

is(weekOf("2026-10-19"), "2026-10-19", "Monday is its own week");
is(weekOf("2026-10-22"), "2026-10-19", "Thursday");
is(weekOf("2026-10-25"), "2026-10-19", "Sunday belongs to the week before, not the next");
is(weekOf("2026-09-30"), "2026-09-28", "Wednesday, previous month");
is(weekOf("2027-01-01"), "2026-12-28", "a week that starts in one year and ends in the next");
is(weekOf("2026-01-04"), "2025-12-29", "a Sunday whose week began the previous year");

const s = (published, title, extra = {}) => ({
  category: "security",
  title,
  url: `https://example.com/${encodeURIComponent(title)}`,
  source: "Example",
  summary: "Summary text",
  published,
  retired: "2026-10-25",
  ...extra
});
const grouped = group([
  s("2026-09-30", "outage", { category: "azure", summary: "Service Bus connectivity" }),
  s("2026-10-22", "litellm", { retired: "2026-10-25" }),
  s("2026-10-20", "early in week", { retired: "2026-10-21" }),
  s("2026-10-25", "sunday", { category: "dotnet", summary: ".NET 8 servicing", retired: "2026-10-26" }),
]);
is(grouped.map(([w]) => w), ["2026-10-19", "2026-09-28"], "newest week first by published");
is(grouped[0][1].map(x => x.title), ["sunday", "litellm", "early in week"], "newest story first within a week");

// Grouping by retired week puts the Monday 2026-10-26 retirement in its own newer week,
// and tie-breaks equal retired dates (2026-10-25) by published date newest-first.
const byRetired = group([
  s("2026-09-30", "outage", { retired: "2026-10-25" }),
  s("2026-10-22", "litellm", { retired: "2026-10-25" }),
  s("2026-10-25", "sunday", { retired: "2026-10-26" }),
], "retired");
is(byRetired.map(([w]) => w), ["2026-10-26", "2026-10-19"], "grouped by retired week");
is(byRetired[1][1].map(x => x.title), ["litellm", "outage"], "same retired date tie-breaks by published newest-first");

is(group([]), [], "empty archive");
is(group(undefined), [], "missing archive");

// Filtering and explainable stack matching.
const catalogStories = [
  s("2026-09-30", "outage", { category: "azure", summary: "Service Bus and SBMP retirement", retired: "2026-10-25" }),
  s("2026-10-22", "litellm", { category: "security", summary: "PyPI pipeline incident", source: "DEV Community", retired: "2026-10-25" }),
  s("2026-10-20", "dotnet patch", { category: "dotnet", summary: "Fixes for .NET 8 runtime", retired: "2026-10-24" })
];
context.Stack.toggle("asb", true);
is(Array.from(matches(catalogStories[0])), ["Service Bus"], "explainable stack match on archive story");
is(Array.from(matches(catalogStories[1])), [], "non-matching archive story has no badge");
is(select(catalogStories, { cat: "azure" }).map(x => x.title), ["outage"], "category filter");
is(select(catalogStories, { query: "pypi" }).map(x => x.title), ["litellm"], "search matches summary");
is(select(catalogStories, { query: "2026-09-30" }).map(x => x.title), ["outage"], "search matches date");
is(select(catalogStories, { mineOnly: true }).map(x => x.title), ["outage"], "mine filter uses ticked stack");
is(select(catalogStories, { cat: "dotnet", mineOnly: true }), [], "category + mine intersection");
context.Stack.clear();
is(select(catalogStories, { mineOnly: true }), [], "unconfigured stack matches nothing");

// Exercise the real archive.html script in a minimal DOM harness.
const archiveHtml = readFileSync(new URL("../public/archive.html", import.meta.url), "utf8");
const archiveScript = archiveHtml.match(/<script>([\s\S]*?)<\/script>/)[1];

function makeNode(tag, props = {}, text) {
  const attrs = new Map();
  const children = [];
  const listeners = new Map();
  const node = {
    tagName: String(tag).toUpperCase(),
    className: "",
    dataset: {},
    hidden: false,
    disabled: false,
    value: "",
    textContent: text != null ? String(text) : "",
    ...props,
    children,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k) ?? null; },
    append(...items) {
      for (const it of items) {
        if (it) { it.parentNode = node; children.push(it); }
      }
    },
    replaceChildren(...items) {
      children.length = 0;
      node.append(...items);
    },
    addEventListener(type, fn) { listeners.set(type, fn); },
    dispatchClick(target) {
      const fn = listeners.get("click");
      if (fn) fn({ target });
    },
    focus() { node.focused = true; },
    select() { node.selected = true; },
    closest(sel) {
      let cur = node;
      while (cur) {
        if (sel === "article" && cur.tagName === "ARTICLE") return cur;
        if (sel === "button[data-action='save']" && cur.tagName === "BUTTON" && cur.dataset?.action === "save") return cur;
        cur = cur.parentNode;
      }
      return null;
    },
    querySelector(sel) {
      return node.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const out = [];
      const visit = n => {
        for (const ch of n.children || []) {
          if (sel === "article" && ch.tagName === "ARTICLE") out.push(ch);
          if (sel === '[data-action="save"]' && ch.dataset?.action === "save") out.push(ch);
          if (sel === ".mine" && ch.className === "mine") out.push(ch);
          visit(ch);
        }
      };
      visit(node);
      return out;
    },
    allText() {
      return [node.textContent || "", ...children.map(c => c.allText ? c.allText() : "")].join(" ");
    }
  };
  return node;
}

const catButtons = ["all", "security", "dotnet", "angular", "azure", "ai"].map(c => {
  const b = makeNode("button");
  b.dataset.cat = c;
  return b;
});
const byButtons = ["published", "retired"].map(bName => {
  const b = makeNode("button");
  b.dataset.by = bName;
  return b;
});
const elements = Object.fromEntries(
  ["stamp", "out", "empty", "q", "mineonly", "archivereset", "archivestatus", "savestatus", "theme", "copyarchive", "copystatus", "copyfallback", "copynote", "copyarchivelink", "linkstatus", "linkfallback", "archivelink", "stackhint"]
    .map(id => [id, makeNode("div", { id })])
);
const pageStore = new Map();
const page = {
  ...elements,
  location: { href: "https://mb.taveslabs.com/archive", search: "" },
  URLSearchParams,
  URL,
  navigator: {clipboard: {writeText: async text => { page.copied = text; }}},
  localStorage: {
    getItem: k => pageStore.get(k) ?? null,
    setItem: (k, v) => pageStore.set(k, v),
    removeItem: k => pageStore.delete(k)
  },
  document: {
    createElement: tag => makeNode(tag),
    querySelector: sel => sel === '[data-cat="all"]' ? catButtons[0] : null,
    querySelectorAll: sel => {
      if (sel === "[data-cat]") return catButtons;
      if (sel === "[data-by]") return byButtons;
      return [];
    }
  },
  fetch: async url => ({
    ok: true,
    json: async () => String(url).startsWith("stack.json")
      ? { items: [{ id: "asb", label: "Service Bus", group: "Azure", match: ["service bus"] }] }
      : { stories: catalogStories.slice(0, 2) }
  })
};
page.window = page;
const pageCtx = vm.createContext(page);
for (const file of ["stack", "saved", "archive-weeks", "brief-copy"]) {
  vm.runInContext(readFileSync(new URL(`../public/${file}.js`, import.meta.url), "utf8"), pageCtx);
  Object.assign(pageCtx, pageCtx.window);
}
vm.runInContext(archiveScript, pageCtx);
await new Promise(r => setImmediate(r));
await new Promise(r => setImmediate(r));

assert.match(elements.stamp.textContent, /2 archived stories · 2 weeks/);
assert.match(elements.archivestatus.textContent, /2 of 2 stories · 2 weeks · all categories · by published week/);
assert.equal(elements.out.querySelectorAll("article").length, 2);
assert.match(elements.out.allText(), /Published 2026-10-22 · Retired 2026-10-25/);
assert.equal(elements.q.value, "", "a plain visit starts unfiltered");
await elements.copyarchivelink.onclick();
assert.equal(page.copied, 'https://mb.taveslabs.com/archive');

// Clicking Mine with no stack configured sends the reader to the stack picker.
elements.mineonly.onclick();
assert.equal(page.location.href, "releases.html#stack");
page.location.href = 'https://mb.taveslabs.com/archive';

// Configure a stack item: badge and Mine filter now work on the archive page.
pageCtx.Stack.toggle("asb", true);
byButtons[1].onclick(); // Retired week
assert.match(elements.archivestatus.textContent, /by retired week/);
assert.equal(elements.out.querySelectorAll(".mine")[0]?.title, "Matches your stack: Service Bus");

elements.mineonly.onclick();
assert.equal(elements.out.querySelectorAll("article").length, 1);
assert.match(elements.archivestatus.textContent, /1 of 2 stories · 1 week · all categories · your stack · by retired week/);
await elements.copyarchive.onclick();
assert.match(page.copied, /^# Morning brief archive\n1 story · matching your stack, ordered by retired week/);
assert.match(page.copied, /Published 2026-09-30 · Retired 2026-10-25/);
assert.match(page.copied, /Matches your stack: Service Bus/);
assert.doesNotMatch(page.copied, /litellm/);
await elements.copyarchivelink.onclick();
assert.equal(page.copied, 'https://mb.taveslabs.com/archive?mine=1&by=retired');

// Save a retired story straight from the archive into SavedStories.
const saveBtn = elements.out.querySelector('[data-action="save"]');
elements.out.dispatchClick(saveBtn);
assert.match(elements.savestatus.textContent, /Story saved in this browser/);
assert.equal(JSON.parse(pageStore.get("saved-stories")).length, 1);

// Reset restores all stories, published-week grouping, and disables Reset.
elements.archivereset.onclick();
assert.equal(elements.out.querySelectorAll("article").length, 2);
assert.equal(elements.archivereset.disabled, true);
await elements.copyarchive.onclick();
assert.ok(page.copied.indexOf("- litellm") < page.copied.indexOf("- outage"), "copy follows displayed week order");
page.navigator.clipboard.writeText = async () => { throw Error("denied"); };
await elements.copyarchive.onclick();
assert.equal(elements.copyfallback.hidden, false);
assert.equal(elements.copynote.selected, true);
assert.equal(elements.copynote.value, page.copied);
elements.q.oninput({target: {value: "no-such-story"}});
assert.equal(elements.copyarchive.disabled, true);
assert.equal(elements.copyfallback.hidden, true);
assert.equal(elements.copynote.value, "");
elements.archivereset.onclick();
let rejectCopy;
page.navigator.clipboard.writeText = () => new Promise((resolve, reject) => { rejectCopy = reject; });
const pendingCopy = elements.copyarchive.onclick();
elements.q.oninput({target: {value: "litellm"}});
rejectCopy(Error("denied"));
await pendingCopy;
assert.equal(elements.copyfallback.hidden, true, "late failure cannot restore a stale note after filtering");

// A shared filter link is still useful with zero results; clipboard fallback tracks filter revisions.
page.navigator.clipboard.writeText = async () => { throw Error('denied'); };
elements.q.oninput({target: {value: 'no matches & <tag>'}});
await elements.copyarchivelink.onclick();
assert.equal(elements.copyarchivelink.disabled, false);
assert.equal(elements.linkfallback.hidden, false);
assert.equal(elements.archivelink.selected, true);
assert.equal(new URL(elements.archivelink.value).searchParams.get('q'), 'no matches & <tag>');
page.navigator.clipboard.writeText = () => new Promise((resolve, reject) => { rejectCopy = reject; });
const pendingLink = elements.copyarchivelink.onclick();
elements.archivereset.onclick();
rejectCopy(Error('denied'));
await pendingLink;
assert.equal(elements.linkfallback.hidden, true);
assert.equal(elements.archivelink.value, '');

const view = {cat: 'azure', query: 'Service  Bus + & # ☕', mineOnly: true, groupBy: 'retired'};
assert.equal(JSON.stringify(pageCtx.ArchiveWeeks.readView(pageCtx.ArchiveWeeks.writeView(view))), JSON.stringify(view));
assert.equal(pageCtx.ArchiveWeeks.writeView({}), '');
assert.equal(JSON.stringify(pageCtx.ArchiveWeeks.readView('?cat=unknown&mine=yes&by=unknown&hide=read&saved=1')), JSON.stringify({cat:'all',query:'',mineOnly:false,groupBy:'published'}));
assert.equal(pageCtx.ArchiveWeeks.readView('?q='+'x'.repeat(300)).query.length, 200);

// The news page links here with ?q= when a live search finds nothing; the archive opens filtered.
const linked = vm.createContext({ ...page, location: { href: "https://mb.taveslabs.com/archive", search: "?cat=azure&q=Service%20Bus&mine=1&by=retired" } });
linked.window = linked;
for (const file of ["stack", "saved", "archive-weeks", "brief-copy"]) {
  vm.runInContext(readFileSync(new URL(`../public/${file}.js`, import.meta.url), "utf8"), linked);
  Object.assign(linked, linked.window);
}
vm.runInContext(archiveScript, linked);
await new Promise(r => setImmediate(r));
await new Promise(r => setImmediate(r));
assert.equal(elements.q.value, "Service Bus");
assert.equal(elements.out.querySelectorAll("article").length, 1);
assert.match(elements.archivestatus.textContent, /Azure · your stack · by retired week/);
linked.Stack.clear();
vm.runInContext('draw()', linked);
assert.equal(elements.out.querySelectorAll('article').length, 0);
assert.equal(elements.stackhint.hidden, false, 'Mine without a stack is explained, never silently widened');
elements.mineonly.onclick();
assert.equal(elements.out.querySelectorAll('article').length, 1, 'Mine can be switched off without a stack');
assert.equal(elements.stackhint.hidden, true);

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("archive weeks OK — Monday start, Sunday and year boundaries, ordering, filters and saves");
