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
// The link inside the title is escaped, so it renders as text rather than as a link. An
// earlier version of this line asserted the raw "[link](…)" survived, which is how a title
// that IS a markdown link got through review.
assert.match(note, /- Patch ## Injected \\\[link\\\]\(https:\/\/evil\.example\/\)\n {2}https:\/\/example\.com\/cve\n {2}First line second\n {2}CISA · 2026-10-23\n {2}Matches your stack: PHP, Node\n\n## \.NET/);
assert.equal(note.includes("\n## Injected"), false, "a title cannot open a heading");
assert.equal(note.includes("\nsecond"), false, "a summary newline cannot start a new block");
assert.match(note, /## \.NET\n\n- Runtime note\n {2}No link/);
assert.equal(note.includes("http://example.com"), false, "non-https URLs are omitted, not rewritten");

// Untrusted text must not carry live markdown: a title that is itself a link, an image,
// raw HTML, or a line-start marker that opens a heading, quote or nested list. Story text
// comes from the morning file and from imported backups, and the note is pasted into tools
// that render markdown.
const one = (story) => markdown({ stories: [{ category: "security", ...story }], labels });
const titleLine = (story) => one(story).split("\n").find(l => l.startsWith("- "));
assert.equal(titleLine({ title: "[Patch now](https://evil.example)" }),
  String.raw`- \[Patch now\](https://evil.example)`, "a title that is a whole link renders as text");
assert.equal(titleLine({ title: "![x](https://evil.example/t.png)" }),
  String.raw`- !\[x\](https://evil.example/t.png)`, "image syntax is broken");
assert.equal(titleLine({ title: "<img src=x onerror=alert(1)>" }),
  String.raw`- \<img src=x onerror=alert(1)>`, "raw HTML is escaped");
assert.equal(titleLine({ title: "# Not a heading" }), String.raw`- \# Not a heading`,
  "in CommonMark '- # x' is a list item containing a heading");
assert.equal(titleLine({ title: String.raw`\[pre](https://evil.example)` }),
  String.raw`- \\\[pre\](https://evil.example)`, "a title cannot pre-escape its way past the escaping");
assert.equal(one({ title: "T", summary: "- not a nested item" }).includes(String.raw`  \- not a nested item`), true,
  "a summary cannot open a nested list");
assert.equal(titleLine({ title: "PHP2Shell: two RCEs, patched" }), "- PHP2Shell: two RCEs, patched",
  "ordinary punctuation is left alone, so a plain-text paste stays readable");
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

// The hardening checklist as a task list: areas in order, ticks as [x], hostile text inert.
const tasks = [
  { id: "a", area: "Angular", title: "Turn on Trusted Types", why: "Blocks DOM XSS sinks.", source: "angular.dev", url: "https://angular.dev/best-practices/security" },
  { id: "b", area: "Angular", title: "[Click](https://evil.example) <img src=x>", why: "", source: "x", url: "javascript:alert(1)" },
  { id: "c", area: "Service Bus", title: "# Disable local auth", why: "Use Entra ID.", source: "Microsoft Learn", url: "https://learn.microsoft.com/x" }];
const all = window.BriefCopy.taskMarkdown(tasks, new Set(["a"]), { href: "https://mb.taveslabs.com/hardening", at: "2026-10-30" });
assert.equal(all, [
  "# Hardening checklist: 1 of 3 done",
  "From https://mb.taveslabs.com/hardening, copied 2026-10-30",
  "Ticks are from one browser; check each item against the app before closing it.",
  "",
  "## Angular",
  "",
  "- [x] Turn on Trusted Types",
  "  Blocks DOM XSS sinks.",
  "  angular.dev: https://angular.dev/best-practices/security",
  "- [ ] \\[Click\\](https://evil.example) \\<img src=x>",
  "",
  "## Service Bus",
  "",
  "- [ ] \\# Disable local auth",
  "  Use Entra ID.",
  "  Microsoft Learn: https://learn.microsoft.com/x",
  ""].join("\n"), "a title cannot become a link, image or heading, and a javascript: source is dropped");
const open = window.BriefCopy.taskMarkdown(tasks, new Set(["a"]), { openOnly: true });
assert.ok(!open.includes("Trusted Types") && open.includes("- [ ] \\# Disable local auth"), "what's left leaves ticked items out");
assert.match(window.BriefCopy.taskMarkdown(tasks, new Set(["a", "b", "c"]), { openOnly: true }), /Nothing left: every item is ticked\.\n$/);
// Ticks for ids no longer on the list do not count towards "done".
assert.match(window.BriefCopy.taskMarkdown(tasks, new Set(["retired-id"])), /^# Hardening checklist: 0 of 3 done/);

console.log("brief copy OK — note shape, no live markdown from story text, unsafe URLs, view links, round trip, hardening task list");
