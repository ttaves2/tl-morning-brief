// Exercise the page's actual filters and clipboard handler, including delayed rejection.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const read = file => readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8");
const html = read("patches.html");
const node = () => ({ value: "", textContent: "", dataset: {}, hidden: false,
  append() {}, replaceChildren() {}, setAttribute() {},
  addEventListener(name, fn) { this[`on${name}`] = fn; },
  focus() {}, select() { this.selected = true; } });
const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m => [m[1], node()]));
const buttons = ["open", "patched", "na", "all"].map(show => Object.assign(node(), { dataset: { show } }));
const storage = new Map();
const stories = [
  { title: "Hot CVE-2026-1234", summary: "Attacks", category: "security", source: "Vendor", published: "2026-10-28", url: "https://example.com/hot", exploited: ["CVE-2026-1234"] },
  { title: "Other CVE-2026-5678", summary: "Fix", category: "security", source: "Other", published: "2026-10-27", url: "https://example.com/other" }
];
let copied = "";
const page = { ...elements, URL, URLSearchParams, Date, Blob, setTimeout,
  location: { search: "" },
  navigator: { clipboard: { writeText: async text => { copied = text; } } },
  localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
  Stack: { hits: () => [], load: async () => {} },
  document: { createElement: node, getElementById: id => elements[id],
    querySelectorAll: () => buttons, querySelector: () => buttons[0] },
  fetch: async url => ({ ok: true, json: async () => ({ stories: url.startsWith("news") ? stories : [] }) })
};
page.window = page;
const ctx = vm.createContext(page);
for (const f of ["brief-copy.js", "patches.js"]) vm.runInContext(read(f), ctx);
vm.runInContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n"), ctx);
await new Promise(r => setImmediate(r));
await elements.copypatches.onclick();
assert.match(copied, /2 CVEs · Open/);
assert.ok(copied.indexOf("## CVE-2026-1234") < copied.indexOf("## CVE-2026-5678"));
assert.match(copied, /## CVE-2026-1234 — Open · Exploited/);
assert.match(copied, /## CVE-2026-5678 — Open\n/);
assert.match(copied, /Statuses are local to this browser/);
assert.match(page.BriefCopy.patchMarkdown({rows:[{id:'CVE-2026-1234', kev:{due:'2026-11-01',saved:true}}]}),
  /saved KEV data; check CISA for updates/);

vm.runInContext('marks.set("CVE-2026-1234", "patched"); draw();', ctx);
await elements.copypatches.onclick();
assert.doesNotMatch(copied, /CVE-2026-1234/);
buttons[3].onclick();
elements.patchquery.value = "CVE-2026-1234";
elements.patchquery.oninput();
await elements.copypatches.onclick();
assert.match(copied, /1 CVE · All · matching "CVE-2026-1234"/);
assert.match(copied, /## CVE-2026-1234 — Patched · Exploited/);
assert.doesNotMatch(copied, /CVE-2026-5678/);
elements.patchload.textContent = "Some stories could not load; list may be incomplete.";
await elements.copypatches.onclick();
assert.match(copied, /Notice: Some stories could not load; list may be incomplete/);
let deniedCopy = "";
page.navigator.clipboard.writeText = async text => { deniedCopy = text; throw Error("denied"); };
await elements.copypatches.onclick();
assert.equal(elements.copyfallback.hidden, false);
assert.equal(elements.copynote.selected, true);
// Each click creates a new note with its own timestamp. Compare with the text rejected
// on THIS click, not a successful copy from a millisecond earlier.
assert.equal(elements.copynote.value, deniedCopy);
assert.equal(deniedCopy.replace(/^Copied .*$/m, "Copied <time>"), copied.replace(/^Copied .*$/m, "Copied <time>"));
elements.patchquery.value = "nothing matches";
elements.patchquery.oninput();
assert.equal(elements.copypatches.disabled, true);
assert.equal(elements.copyfallback.hidden, true);
assert.equal(elements.copynote.value, "");

elements.patchclear.onclick();
let reject;
page.navigator.clipboard.writeText = () => new Promise((_, r) => { reject = r; });
const pending = elements.copypatches.onclick();
buttons[1].onclick();
reject(Error("denied"));
await pending;
assert.equal(elements.copyfallback.hidden, true, "a late failure cannot show an old view");
assert.equal(elements.copystatus.textContent, "");

// Report text may contain private ticket details. Only matching patch rows reach the note.
page.navigator.clipboard.writeText = async text => { copied = text; };
elements.reporttext.value = "Internal host alpha: cve-2026-5678, CVE-2026-5678; CVE-2026-9999 and XCVE-2026-1234.";
elements.reporttext.oninput();
assert.match(elements.reportresult.textContent, /1 of 2 distinct/);
assert.equal(elements.missingids.textContent, "CVE-2026-9999");
assert.equal(elements.copypatches.disabled, true, "the previous Patched status still applies");
buttons[3].onclick();
await elements.copypatches.onclick();
assert.match(copied, /Filtered by CVE IDs from a pasted report/);
assert.match(copied, /## CVE-2026-5678/);
assert.doesNotMatch(copied, /alpha|9999|1234/);
elements.reporttext.value = "x".repeat(200001);
elements.reporttext.oninput();
assert.match(elements.reportresult.textContent, /200,000/);
assert.equal(elements.copypatches.disabled, true);
elements.reportbox.ontoggle();
assert.equal(elements.reporttext.value, "");
assert.equal(elements.missingids.textContent, "");
await elements.copypatches.onclick();
assert.match(copied, /2 CVEs · All/);
assert.doesNotMatch(copied, /pasted report/);

const { patchMarkdown } = ctx.BriefCopy;
const unsafe = patchMarkdown({ query: "[x](bad)\n# heading", rows: [{ id: "CVE-2026-9999", state: "na", exploited: "true", stories: [{
  title: "[Click](https://evil.example)\n<img src=x>", source: "# Header", published: "2026-10-28",
  url: "https://user:secret@example.com/", localSnapshot: true
}] }, { id: "bad\n# Heading" }] });
assert.match(unsafe, /1 CVE/);
assert.match(unsafe, /— Not affected\n/);
assert.doesNotMatch(unsafe, /secret|\n# Heading|\n<img| · Exploited/);
assert.ok(unsafe.includes(String.raw`\[Click\](https://evil.example) \<img src=x>`));
assert.match(unsafe, /saved locally/);
assert.match(patchMarkdown(), /Nothing in this view/);
const listed = patchMarkdown({ rows: [{ id: "CVE-2026-1234", state: "open", exploited: true, kev: { due: "2026-11-01", ransomware: true }, stories: [] },
  { id: "CVE-2026-1235", state: "open", exploited: true, kev: { due: "1 Nov\n# x" }, stories: [] }] });
assert.match(listed, /## CVE-2026-1234 — Open · Exploited\n\nCISA KEV due date 2026-11-01 · known ransomware use\n/);
assert.doesNotMatch(listed, /1 Nov|# x/, "only a plain date reaches the note");
console.log("patch copy OK — displayed order, search/status intersection, local marks, safe text, incomplete feeds, clipboard fallback and stale rejection");
