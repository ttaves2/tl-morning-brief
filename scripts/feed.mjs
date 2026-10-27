// Renders public/feed.xml, an Atom feed of the stories in public/news.json, so the brief can be
// followed in a feed reader without opening the site.
//
//   node scripts/feed.mjs        rewrite public/feed.xml from news.json (the morning run does this)
//
// The site serves plain files, so the feed is a committed file rather than something rendered
// per request. scripts/check.mjs renders it again in memory and fails if the file on disk is
// stale, which means a morning run that forgets this step cannot deploy an out-of-date feed.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SITE = "https://mb.taveslabs.com/";
const LABEL = { security: "Security", dotnet: ".NET", angular: "Angular", azure: "Azure", ai: "AI" };
const xml = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;")
  // Characters XML 1.0 forbids outright (controls other than tab and newlines) would make the
  // whole feed unparseable, and one bad story must not take every reader's feed down.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");

// → the feed as a string. Deterministic: the same news.json always gives the same bytes, which is
// what lets check.mjs compare it. Each entry's id is the story URL (check.mjs keeps them unique)
// and its date the published day, so a story carried over unchanged is not shown again as new.
export function atom(news) {
  const entries = (news.stories || []).map(s => `  <entry>
    <id>${xml(s.url)}</id>
    <title>${xml(s.title)}</title>
    <link rel="alternate" type="text/html" href="${xml(s.url)}"/>
    <updated>${xml(s.published)}T00:00:00Z</updated>
    <author><name>${xml(s.source)}</name></author>
    <category term="${xml(s.category)}" label="${xml(LABEL[s.category] || s.category)}"/>
    <summary type="text">${xml(s.summary)}</summary>
  </entry>`);
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${SITE}</id>
  <title>Morning Brief</title>
  <subtitle>IT security, .NET, Angular, Azure and AI news, refreshed each morning.</subtitle>
  <link rel="alternate" type="text/html" href="${SITE}"/>
  <link rel="self" type="application/atom+xml" href="${SITE}feed.xml"/>
  <updated>${xml(news.updated)}</updated>
  <author><name>Morning Brief</name></author>
${entries.join("\n")}
</feed>
`;
}

export const feedPath = new URL("../public/feed.xml", import.meta.url);
export const render = () => atom(JSON.parse(readFileSync(new URL("../public/news.json", import.meta.url), "utf8")));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(feedPath, render());
  console.log("wrote public/feed.xml");
}
