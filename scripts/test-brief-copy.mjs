// The note is pasted into chat and tickets. A title that breaks out of its list item,
// or a URL that is not the story's URL, would put words in the reader's mouth.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function("window", readFileSync(new URL("../public/brief-copy.js", import.meta.url), "utf8"))(window);
const { markdown, readView, writeView, scopeText, filename, httpsUrl } = window.BriefCopy;

const labels = { security: "Security", dotnet: ".NET", angular: "Angular" };
const stories = [
  {
    category: "security",
    title: "Patch\n## Injected [link](https://evil.example/)",
    url: "https://example.com/cve",
    source: "CISA",
    summary: "First line\nsecond",
    published: "2026-10-23",
    stack: ["PHP", " Node "]
  },
  {
    category: "dotnet",
    title: "Runtime note",
    url: "http://example.com/not-https",
    source: "Microsoft",
    summary: "No link, the URL is not https.",
    published: "2026-10-22"
  }
];

const note = markdown({
  updated: "2026-10-25T05:58:32Z",
  stories,
  labels,
  scope: "Security, unread only",
  href: "https://mb.taveslabs.com/?cat=security&hide=read"
});

assert.match(note, /^# Morning brief\n2 stories · updated 2026-10-25T05:58:32Z · Security, unread only\nhttps:\/\/mb\.taveslabs\.com\/\?cat=security&hide=read\n\n## Security\n\n/);
assert.match(note, /- Patch ## Injected \[link\]\(https:\/\/evil\.example\/\)\n {2}https:\/\/example\.com\/cve\n {2}First line second\n {2}CISA · 2026-10-23\n {2}Matches your stack: PHP, Node\n\n## \.NET/);
assert.equal(note.includes("\n## Injected"), false, "a title cannot open a heading");
assert.equal(note.includes("\nsecond"), false, "a summary newline cannot start a new block");
assert.match(note, /## \.NET\n\n- Runtime note\n {2}No link/);
assert.equal(note.includes("http://example.com"), false, "non-https URLs are omitted, not rewritten");
assert.equal(note.endsWith("\n"), true);
assert.equal(markdown({ stories: [] }), "# Morning brief\n0 stories\n\nNothing in this view.\n");
assert.equal(markdown({ stories: [null, { title: "  " }] }).includes("- Untitled\n"), true);
assert.equal(markdown({ stories: [{ title: "One", stack: "PHP" }] }).includes("Matches your stack"), false, "a string stack is not split into letters");
assert.equal(httpsUrl("https://user:secret@example.com/a"), "");
assert.equal(httpsUrl("javascript:alert(1)"), "");
assert.equal(filename("2026-10-25T05:58:32Z"), "morning-brief-2026-10-25.md");
assert.equal(filename("not a stamp"), "morning-brief.md");

const view = { cat: "security", query: "node js", hideRead: true, mineOnly: true, savedOnly: false };
assert.equal(writeView(view), "?cat=security&q=node+js&hide=read&mine=1");
assert.deepEqual(readView(writeView(view)), { cat: "security", query: "node js", hideRead: true, mineOnly: true, savedOnly: false });
assert.equal(readView("?cat=nope&hide=reads&mine=true&saved=1&q=" + "x".repeat(250)).query.length, 200);
assert.deepEqual(readView("?cat=nope&hide=reads&mine=true"), { cat: "all", query: "", hideRead: false, mineOnly: false, savedOnly: false });
assert.equal(writeView({ cat: "all", query: "  ", hideRead: false, mineOnly: false, savedOnly: false }), "");
assert.equal(scopeText({ cat: "dotnet", query: "tfm", hideRead: true, mineOnly: true, savedOnly: true }, labels),
  '.NET, matching "tfm", unread only, matching your stack, saved only');
assert.equal(scopeText({ cat: "all" }, labels), "");

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
assert.match(html, /brief-copy\.js\?v=/);
assert.match(html, /id="copyview"/);
assert.match(html, /id="shareview"/);
assert.match(html, /<kbd>c<\/kbd> copy this view/);

console.log("brief copy OK — note shape, unsafe URLs, view links, round trip");
