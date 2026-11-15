import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL("../public/saved.js", import.meta.url), "utf8"), context);
const open = vm.runInContext("SavedStories.open", context);
let raw = null;
const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
const story = { category: "security", title: "Test story", url: "https://example.com/story",
  source: "Example", summary: "A saved snapshot", published: "2026-10-24" };
let saved = open(storage);
assert.equal(saved.size, 0);
assert.equal(saved.toggle(story), true);
// Reload with no feed available: metadata and URL remain, not just a bookmark ID.
saved = open(storage);
assert.equal(saved.list()[0].summary, story.summary);
assert.equal(saved.has(story.url), true);
const backup = saved.exportJSON();
assert.equal(saved.toggle(story), true);
assert.equal(open(storage).size, 0);
const restoredRaw = { value: null };
const restored = open({ getItem: () => restoredRaw.value,
  setItem: (_, value) => { restoredRaw.value = value; } });
assert.deepEqual({ ...restored.importJSON(backup) }, { ok: true, count: 1 });
assert.equal(restored.list()[0].url, story.url);
const secondStory = { ...story, title: "Another story", url: "https://example.com/another" };
assert.deepEqual({ ...restored.importJSON(JSON.stringify({ format: "morning-brief-saved",
  version: 1, stories: [secondStory] })) }, { ok: true, count: 1 });
assert.equal(restored.size, 2, "imports merge instead of replacing existing saves");
assert.equal(restored.importJSON("not JSON").ok, false);
assert.equal(restored.importJSON(JSON.stringify({ format: "morning-brief-saved", version: 1,
  stories: [{ ...story, url: "javascript:alert(1)" }] })).ok, false);
assert.equal(restored.size, 2, "invalid imports leave existing saves untouched");
assert.equal(open({ getItem: () => null, setItem: () => { throw Error("Quota exceeded"); } })
  .importJSON(backup).ok, false);
raw = "invalid JSON";
assert.equal(open(storage).size, 0);
raw = JSON.stringify([story, story, { ...story, url: "javascript:alert(1)" }, null]);
assert.equal(open(storage).size, 1);
saved = open({ getItem: () => raw, setItem: () => { throw Error("Quota exceeded"); } });
assert.equal(saved.toggle(story), false);
assert.equal(saved.has(story.url), true, "failed writes preserve the last saved state");
assert.equal(open({ getItem: () => { throw Error("Blocked"); } }).size, 0);
console.log("saved stories OK — persistence, backups, removal, corrupt storage, safe URLs, failed writes");

// Exercise the real home script with a refreshed or unavailable feed. No DOM library
// is needed: these checks inspect its rendered markup and filter results.
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const homeScript = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const storeData = new Map([["saved-stories", JSON.stringify([story])]]);
const browserStorage = { getItem: k => storeData.get(k) || null,
  setItem: (k, v) => storeData.set(k, v) };
// The deadline banner reads the radar's data, so the home fixture serves that too.
let releases = { runtimes: [] };
async function home(feed, blocked = false) {
  const elements = Object.fromEntries(["grid", "empty", "savedonly", "savedhint", "savedtools",
    "exportSaved", "importSaved", "savedfile", "savestatus", "q", "hideread", "mineonly",
    "theme", "greet", "stamp", "letterkeys", "deadlines", "stalenote",
    "copyview", "shareview", "sharestatus", "archivehint", "archivelink", "sitelink"].map(id => [id,
    { innerHTML: "", textContent: "", addEventListener() {}, setAttribute() {}, focus() {} }]));
  const page = { ...elements, document: { querySelectorAll: () => [],
    documentElement: { dataset: {} } }, location: {},
    URL, URLSearchParams,
    Stack: { load: async () => {}, hits: () => [] }, sessionStorage: browserStorage,
    fetch: async url => {
      if (String(url).startsWith("releases.json")) return { json: async () => releases };
      if (!feed) throw Error("offline");
      return { json: async () => feed };
    }
  };
  Object.defineProperty(page, "localStorage", { get() {
    if (blocked) throw Error("Storage blocked");
    return browserStorage;
  }});
  page.window = page;
  const ctx = vm.createContext(page);
  vm.runInContext(readFileSync(new URL("../public/story-groups.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../public/saved.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../public/deadlines.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../public/freshness.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../public/brief-copy.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../public/story-tools.js", import.meta.url), "utf8"), ctx);
  vm.runInContext(homeScript, ctx);
  await new Promise(resolve => setImmediate(resolve));
  vm.runInContext("savedOnly = true; render()", ctx);
  return { elements, ctx };
}
// CVE ids in a summary link to the patch list; the rest of the summary stays escaped text.
const cveStory = { ...story, url: "https://example.com/cve", title: "CVE story",
  summary: 'Fixes CVE-2026-111497 <img src=x onerror=alert(1)> and "CVE-2026-1" (too short).' };
const cveHome = await home({ updated: "2026-10-25T00:00:00Z", stories: [cveStory] });
vm.runInContext("savedOnly = false; render()", cveHome.ctx);
assert.match(cveHome.elements.grid.innerHTML,
  /<a class="cve-link" href="patches\.html\?q=CVE-2026-111497" title="Track CVE-2026-111497 on the patch list">CVE-2026-111497<\/a>/);
assert.match(cveHome.elements.grid.innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
assert.doesNotMatch(cveHome.elements.grid.innerHTML, /q=CVE-2026-1"/);
const refreshed = await home({ updated: "2026-10-25T00:00:00Z", stories: [] });
assert.match(refreshed.elements.grid.innerHTML, /Test story/);
assert.equal(typeof refreshed.elements.copyview.onclick, "function");
assert.equal(typeof refreshed.elements.shareview.onclick, "function");
let copied = "";
refreshed.ctx.navigator = { clipboard: { writeText: async text => { copied = text; } } };
await vm.runInContext("copyCurrentView()", refreshed.ctx);
assert.match(copied, /Test story/);
assert.match(copied, /https:\/\/example\.com\/story/);
assert.doesNotMatch(copied, /javascript:/);
assert.match(refreshed.elements.savestatus.textContent, /Copied 1 story/);
vm.runInContext('query = "does not match"; render()', refreshed.ctx);
assert.equal(refreshed.elements.grid.innerHTML, "");
// No archive hint inside Saved (the archive does not hold your saved list), but a live search
// that finds nothing offers the same words in the archive, safely encoded.
assert.equal(refreshed.elements.archivehint.hidden, true);
vm.runInContext('savedOnly = false; query = "zero & day"; render(); savedOnly = true; query = "does not match"', refreshed.ctx);
assert.equal(refreshed.elements.archivehint.hidden, false);
assert.equal(refreshed.elements.archivelink.href, "archive.html?q=zero%20%26%20day");
assert.equal(refreshed.elements.sitelink.href, "search.html?q=zero%20%26%20day", "the same query offered to the whole-site search");
assert.match(refreshed.elements.archivelink.textContent, /Search the archive for “zero & day”/);
copied = "";
await vm.runInContext("copyCurrentView()", refreshed.ctx);
assert.equal(copied, "");
assert.match(refreshed.elements.savestatus.textContent, /Nothing on screen to copy/);
const offline = await home(null);
assert.match(offline.elements.grid.innerHTML, /Test story/);
assert.match(offline.elements.stamp.textContent, /Saved stories are still available/);
const blocked = await home({ updated: "2026-10-25T00:00:00Z", stories: [story] }, true);
vm.runInContext("savedOnly = false; render()", blocked.ctx);
assert.match(blocked.elements.grid.innerHTML, /Test story/);
assert.equal(vm.runInContext('setRead("https://example.com/story", true)', blocked.ctx), false);
assert.equal(vm.runInContext('read.has("https://example.com/story")', blocked.ctx), false, 'blocked write does not mark read in memory');
assert.match(blocked.elements.savestatus.textContent, /Could not save the read status/);
assert.equal(vm.runInContext('setRead("https://example.com/story", true)', refreshed.ctx), true);
const writeBefore = browserStorage.setItem;
browserStorage.setItem = () => { throw Error('quota'); };
assert.equal(vm.runInContext('setRead("https://example.com/story", false)', refreshed.ctx), false);
assert.equal(vm.runInContext('read.has("https://example.com/story")', refreshed.ctx), true, 'failed unread preserves read mark');
browserStorage.setItem = writeBefore;
assert.equal(vm.runInContext('setRead("https://example.com/story", false)', refreshed.ctx), true);
assert.deepEqual(JSON.parse(storeData.get('read')), [], 'retry persists the unread state');
let rendersScheduled = 0;
refreshed.ctx.setTimeout = () => { rendersScheduled++; };
refreshed.ctx.openEvent = {type:'auxclick', button:2, target:{closest:()=>({closest:()=>({dataset:{url:story.url}})})}};
vm.runInContext('markOnOpen(openEvent)', refreshed.ctx);
assert.equal(vm.runInContext('read.has("https://example.com/story")', refreshed.ctx), false, 'right click does not mark read');
refreshed.ctx.openEvent.button = 1;
vm.runInContext('markOnOpen(openEvent)', refreshed.ctx);
assert.equal(vm.runInContext('read.has("https://example.com/story")', refreshed.ctx), true, 'middle click marks read');
assert.equal(rendersScheduled, 1);
vm.runInContext('setRead("https://example.com/story", false)', refreshed.ctx);
// The deadline banner is wired into this page but its data comes from the radar, so the
// maths lives in test-deadlines.mjs and only the wiring is checked here.
const soon = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
releases = { runtimes: [{ stack: "dotnet", name: "Fixture Runtime", version: "1.0",
  track: "LTS", eol: soon, url: "https://example.com/eol" }] };
const withBanner = await home({ updated: "2026-10-25T00:00:00Z", stories: [] });
assert.equal(withBanner.elements.deadlines.hidden, false, "a deadline 5 days out is shown");
assert.match(withBanner.elements.deadlines.innerHTML, /Fixture Runtime 5d/);
assert.match(withBanner.elements.deadlines.innerHTML, /1 support deadline near/);

releases = { runtimes: [{ stack: "dotnet", name: "Far Future", version: "1.0",
  track: "LTS", eol: "2099-01-01", url: "https://example.com/eol" }] };
const noBanner = await home({ updated: "2026-10-25T00:00:00Z", stories: [] });
assert.notEqual(noBanner.elements.deadlines.hidden, false, "nothing near means no banner");

releases = { runtimes: [] };
storeData.set("seen", JSON.stringify({ urls: {} }));
storeData.set("newset", JSON.stringify({ feed: "2026-10-25T00:00:00Z", urls: {} }));
const damagedVisit = await home({ updated: "2026-10-25T00:00:00Z", stories: [story] });
assert.match(damagedVisit.elements.stamp.textContent, /1 stories/);
assert.doesNotMatch(damagedVisit.elements.stamp.textContent, /Could not load/);
// The stale-brief note. Its first version reused the name `fresh`, which is already the
// "new since your last visit" set, and that broke the whole page. This checks the note appears
// for an old feed, stays away for a fresh one, and does not take the stamp down with it.
const threeDaysAgo = new Date(Date.now() - 3 * 864e5 - 36e5).toISOString().replace(/\.\d{3}Z$/, "Z");
const staleFeed = await home({ updated: threeDaysAgo, stories: [story] });
assert.equal(staleFeed.elements.stalenote.hidden, false, "a feed three days old shows the stale note");
assert.match(staleFeed.elements.stalenote.textContent, /3 days old/);
assert.match(staleFeed.elements.stamp.textContent, /1 stories/, "and the stamp still renders");
const freshFeed = await home({ updated: new Date().toISOString(), stories: [story] });
assert.notEqual(freshFeed.elements.stalenote.hidden, false, "a fresh feed shows no stale note");

console.log("home saved view OK — refreshed feed, search, offline feed, blocked storage, deadline banner, stale-brief note");
