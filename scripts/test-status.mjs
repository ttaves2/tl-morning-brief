// Checks the site status page's logic. Run: node scripts/test-status.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
new Function(readFileSync(new URL("../public/status.js", import.meta.url), "utf8"))();
const { FILES, rows, changes, ago } = window.SiteStatus;

const now = Date.parse("2026-10-29T12:00:00Z");
const at = hoursAgo => new Date(now - hoursAgo * 36e5).toISOString();
const all = hoursAgo => Object.fromEntries(FILES.map(f => [f.file, { updated: at(hoursAgo), items: [1, 2] }]));
const state = (data, file) => rows(data, now).find(r => r.what === FILES.find(f => f.file === file).what).state;

// Every content file in public/ has a row (changelog.json is shown separately), so a file added
// later cannot go unwatched, and every row links to a page that exists.
const local = readdirSync(new URL("../public/", import.meta.url)).filter(f => f.endsWith(".json"));
assert.deepEqual([...FILES.map(f => f.file), "changelog.json"].sort(), local.sort(), "every content file has a row");
for (const f of FILES) assert.ok(existsSync(new URL(`../public/${f.page}`, import.meta.url)), f.page);

// Daily files are late at 30 hours, like the news page's own warning; weekly at 8 days.
assert.equal(state(all(29.9), "news.json"), "ok");
assert.equal(state(all(30), "news.json"), "late");
assert.equal(state(all(30), "tips.json"), "late");
assert.equal(state(all(30), "releases.json"), "ok");
assert.equal(state(all(8 * 24), "releases.json"), "late");
// Files refreshed "when needed" are never late, however old.
assert.equal(state(all(24 * 365), "events.json"), "unscheduled");
assert.equal(state(all(24 * 365), "hardening.json"), "unscheduled");

// A file that did not load, or has no stamp, is reported, not guessed at.
assert.equal(state({ ...all(1), "news.json": null }, "news.json"), "unreadable");
assert.equal(state({ ...all(1), "news.json": { updated: "yesterday", stories: [] } }, "news.json"), "unreadable");
// A stamp in the future is clock skew: on time, not negative hours.
const skew = rows({ ...all(1), "news.json": { updated: at(-3), stories: [] } }, now)[0];
assert.equal(skew.state, "ok");
assert.match(skew.text, /^Updated less than an hour ago · 0 entries/);

const late = rows(all(31), now)[0];
assert.equal(late.text, "Updated 31 hours ago · 2 entries · refreshed every morning, so a refresh was missed");
assert.equal(late.page, "index.html");
assert.equal(ago(1), "1 hour ago");
assert.equal(ago(50), "2 days ago");

// The latest change and the latest review come from the end of the changelog.
const log = [{ at: "a", title: "Code review" }, { at: "b", title: "CVSS vectors" }, { at: "c", title: "Coming up" }];
assert.deepEqual(changes(log), { last: log[2], review: log[0] });
assert.deepEqual(changes(undefined), { last: null, review: null });

console.log("site status OK — every content file listed, daily/weekly lateness, as-needed files, missing or skewed stamps, latest change and review.");
