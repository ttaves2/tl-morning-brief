// Checks the Atom feed renderer. Run: node scripts/test-feed.mjs
import { atom } from "./feed.mjs";

let failed = 0;
const ok = (cond, label) => { if (!cond) { failed++; console.error(`FAIL ${label}`); } };

const story = (over = {}) => ({ category: "security", title: "T", url: "https://example.com/a", source: "S",
  summary: "Sum", published: "2026-10-26", ...over });
const feed = atom({ updated: "2026-10-27T05:00:00Z", stories: [
  story({ title: `Tom & Jerry <script>alert("x")</script> it's`, url: "https://example.com/?a=1&b=2",
          summary: "bell\u0007 and form-feed\u000C gone; tab\tand newline\nkept", source: "A & B" }),
  story({ url: "https://example.com/b", category: "ai", published: "2026-10-20" }),
] });

// Escaping: no markup or raw ampersand from story text reaches the XML.
ok(!feed.includes("<script>"), "a title cannot inject markup");
ok(feed.includes("Tom &amp; Jerry &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; it&apos;s"), "title is fully escaped");
ok(feed.includes('href="https://example.com/?a=1&amp;b=2"'), "an ampersand in a URL is escaped in the attribute");
ok(!/&(?!(amp|lt|gt|quot|apos);)/.test(feed), "every ampersand starts an entity");
// XML 1.0 forbids most control characters; one would make every reader reject the whole feed.
ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(feed), "forbidden control characters are removed");
ok(feed.includes("tab\tand newline\nkept"), "tab and newline survive");

// Structure: one entry per story, ids are the URLs, dates are the published day in UTC.
ok((feed.match(/<entry>/g) || []).length === 2 && (feed.match(/<\/entry>/g) || []).length === 2, "one entry per story");
ok(feed.includes("<id>https://example.com/b</id>"), "the entry id is the story URL");
ok(feed.includes("<updated>2026-10-20T00:00:00Z</updated>"), "the entry date is the published day");
ok(feed.includes("<updated>2026-10-27T05:00:00Z</updated>"), "the feed date is news.updated");
ok(feed.includes('<category term="ai" label="AI"/>'), "category with its label");
ok(feed.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">'), "Atom namespace");

// Deterministic, so check.mjs can compare the committed file byte for byte.
ok(atom({ updated: "x", stories: [story()] }) === atom({ updated: "x", stories: [story()] }), "same input, same bytes");
ok((atom({ updated: "x" }).match(/<entry>/g) || []).length === 0, "no stories, no entries");

// A category feed holds that category only, and names and links itself and its filtered page.
const ai = atom({ updated: "x", stories: [story(), story({ url: "https://example.com/b", category: "ai" })] }, "ai");
ok((ai.match(/<entry>/g) || []).length === 1 && ai.includes("<id>https://example.com/b</id>"), "only the category's stories");
ok(ai.includes("<title>Morning Brief: AI</title>"), "the category in the feed title");
ok(ai.includes('<link rel="self" type="application/atom+xml" href="https://mb.taveslabs.com/feed-ai.xml"/>'), "self link is its own file");
ok(ai.includes("<id>https://mb.taveslabs.com/?cat=ai</id>") && ai.includes('rel="alternate" type="text/html" href="https://mb.taveslabs.com/?cat=ai"'),
  "its id and page are the news filtered to that category");
ok(!atom({ updated: "x", stories: [story()] }).includes("?cat="), "the whole-brief feed is unchanged");
// Every category gets a feed, and the home page advertises each one.
const { CATEGORIES } = await import("./feed.mjs");
const home = (await import("node:fs")).readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
for (const c of CATEGORIES) ok(home.includes(`<link rel="alternate" type="application/atom+xml" title="Morning Brief: `) && home.includes(`href="feed-${c}.xml"`), `home links feed-${c}.xml`);

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("feed OK — escaping, forbidden characters, one entry per story, stable bytes, one feed per category");
