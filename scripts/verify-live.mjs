// Confirms what is actually live, without needing a browser.
// Run: node scripts/verify-live.mjs [url]
//
// Every agent that runs the morning or night prompt can run this. A clean `wrangler`
// exit is not proof the site updated, and not every agent has a browser to go and look.
// Content is compared in full too: a schema-only night run can change a story without
// moving its morning freshness stamp. Matching timestamps alone would miss that deploy.
import { readFileSync, readdirSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const BASE = (process.argv[2] || process.env.SITE_URL || "https://mb.taveslabs.com").replace(/\/+$/, "");
const local = f => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url)));

const problems = [];
const note = [];

// A deploy takes a few seconds to propagate, so running this straight after `npm run
// deploy` can report the previous version. One false "did not land" would teach an
// unattended run to distrust the only check that proves anything, so wait and retry
// before believing it.
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function settled(check) {
  for (let attempt = 1; ; attempt++) {
    if (await check()) return true;
    if (attempt === 4) return false;
    await sleep(2000 * attempt);
  }
}

function files(dir, prefix = "") {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(new URL(`${entry.name}/`, dir), `${prefix}${entry.name}/`)
      : entry.isFile() ? [`${prefix}${entry.name}`] : []);
}
const codeFiles = files(new URL("../public/", import.meta.url)).filter(f => /\.(html|css|js)$/.test(f));
const lf = t => t.replace(/\r\n/g, "\n");
async function verifyCode(path, file, status = 200) {
  const expected = lf(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"));
  let failure;
  const ok = await settled(async () => {
    try {
      const res = await fetch(`${BASE}${path}?verify=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
      const body = lf(await res.text());
      failure = res.status !== status ? `HTTP ${res.status}, expected ${status}`
        : body !== expected ? "live code differs from the local file" : null;
    } catch (e) { failure = e.message; }
    return !failure;
  });
  if (!ok) problems.push(`${path}: ${failure}`);
}
for (const file of codeFiles.filter(f => f !== "404.html")) {
  await verifyCode(file === "index.html" ? "/" : `/${file}`, file);
}
// This catches Pages' SPA fallback: a missing URL must serve our real 404, not index.html.
await verifyCode(`/__verify_missing__/deep/${Date.now()}`, "404.html", 404);
// The Atom feeds are rendered from news.json before deploy; each live copy must be that file, and
// served as Atom, or a feed reader may refuse it.
const { feeds } = await import("./feed.mjs");
for (const [file] of feeds()) {
  await verifyCode(`/${file}`, file);
  const type = (await fetch(`${BASE}/${file}?type=${Date.now()}`).catch(() => null))?.headers.get("content-type") || "missing";
  if (!type.startsWith("application/atom+xml")) problems.push(`/${file}: served as ${type}, expected application/atom+xml`);
}
note.push(`${feeds().length} Atom feeds checked`);
// The web app manifest and its icons: "Add to Home screen" takes the name and icon from these,
// and a browser ignores a manifest served with the wrong type or an icon that does not load.
await verifyCode("/manifest.webmanifest", "manifest.webmanifest");
{
  const res = await fetch(`${BASE}/manifest.webmanifest?type=${Date.now()}`).catch(() => null);
  const type = res?.headers.get("content-type") || "missing";
  if (!type.startsWith("application/manifest+json")) problems.push(`/manifest.webmanifest: served as ${type}, expected application/manifest+json`);
  const icons = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8")).icons.map(i => i.src);
  for (const icon of [...icons, "apple-touch-icon.png"]) {
    const local = readFileSync(new URL(`../public/${icon}`, import.meta.url));
    let failure;
    const ok = await settled(async () => {
      const r = await fetch(`${BASE}/${icon}?verify=${Date.now()}`).catch(() => null);
      const body = r && Buffer.from(await r.arrayBuffer());
      failure = !r ? "no response" : r.status !== 200 ? `HTTP ${r.status}`
        : !(r.headers.get("content-type") || "").startsWith("image/png") ? `served as ${r.headers.get("content-type")}`
        : !body.equals(local) ? "live icon differs from the local file" : null;
      return !failure;
    });
    if (!ok) problems.push(`/${icon}: ${failure}`);
  }
  note.push(`manifest.webmanifest and ${icons.length + 1} icons checked`);
}

// The OpenSearch description: a browser only offers "add as search engine" for its own media type.
await verifyCode("/opensearch.xml", "opensearch.xml");
{
  const res = await fetch(`${BASE}/opensearch.xml?type=${Date.now()}`).catch(() => null);
  const type = res?.headers.get("content-type") || "missing";
  if (!type.startsWith("application/opensearchdescription+xml")) problems.push(`/opensearch.xml: served as ${type}, expected application/opensearchdescription+xml`);
}

// Short addresses: each alias in _redirects must answer 302 to its target. Pages skips a rule it
// cannot parse without saying so, so only a live request proves the file did what it says.
const rules = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8").split(/\r?\n/)
  .map(l => l.trim()).filter(l => l && !l.startsWith("#")).map(l => l.split(/\s+/));
let aliasesOk = 0;
for (const [from, to] of rules) {
  let got;
  const ok = await settled(async () => {
    const res = await fetch(`${BASE}${from}`, { redirect: "manual" }).catch(() => null);
    const where = res && res.headers.get("location");
    got = res ? `${res.status} ${where || ""}`.trim() : "no response";
    return res && res.status === 302 && where && new URL(where, BASE).pathname === to;
  });
  if (ok) aliasesOk++; else problems.push(`${from}: expected 302 to ${to}, got ${got}`);
}
if (rules.length) note.push(`${aliasesOk} of ${rules.length} short addresses redirect correctly`);

// The security headers ship with the deploy too, and a typo in _headers fails silently: Pages
// just does not send the header. Compare the live policy with the one on disk.
const wantCsp = /^\s*Content-Security-Policy:\s*(.+)$/m
  .exec(readFileSync(new URL("../public/_headers", import.meta.url), "utf8"))?.[1].trim();
if (wantCsp) {
  let liveCsp;
  const ok = await settled(async () => {
    const res = await fetch(`${BASE}/?csp=${Date.now()}`).catch(() => null);
    liveCsp = res?.headers.get("content-security-policy");
    return liveCsp === wantCsp;
  });
  if (!ok) problems.push(`Content-Security-Policy: live is ${liveCsp ? `"${liveCsp}"` : "missing"}, public/_headers says "${wantCsp}"`);
  else note.push("Content-Security-Policy: live matches public/_headers");
}
note.push(`${codeFiles.length} page/script/style files checked, including the real 404 response`);

// Every content file, including values changed without a new freshness stamp. Object
// key order and JSON whitespace do not matter; array order and every value do.
for (const [file, key, min] of [["news.json", "stories", 6], ["releases.json", "runtimes", 1],
                                ["stack.json", "items", 1], ["changelog.json", "entries", 1],
                                ["archive.json", "stories", 0], ["tips.json", "tips", 1],
                                ["hardening.json", "items", 1], ["events.json", "events", 0],
                                ["kev.json", "entries", 0], ["models.json", "models", 20]]) {
  const mine = local(file);
  let live, res, failure;
  const ok = await settled(async () => {
    try {
      res = await fetch(`${BASE}/${file}?verify=${Date.now()}`, {
        headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) { failure = `HTTP ${res.status}`; return false; }
      try { live = await res.json(); }
      catch { failure = "live copy is not valid JSON"; return false; }
      const rows = live?.[key];
      failure = !Array.isArray(rows) ? `${key} is not an array`
        : rows.length < min ? `only ${rows.length} ${key} live`
        : !isDeepStrictEqual(live, mine) ? "live content differs from the local file (including its updated stamp)" : null;
    } catch (error) { failure = error.message; }
    return !failure;
  });
  if (!ok) { problems.push(`${file}: ${failure}`); continue; }
  note.push(`${file}: ${live[key].length} ${key}, full content in sync`);

  // Not fatal, but it is why a CSS or JS change can look like it failed to deploy.
  const cc = res.headers.get("cache-control") || "";
  if (/max-age=[1-9]/.test(cc)) note.push(`${file}: cached by the edge (${cc})`);
}

for (const path of codeFiles.filter(f => /\.(css|js)$/.test(f)).map(f => `/${f}`)) {
  const res = await fetch(`${BASE}${path}`);
  const cc = res.headers.get("cache-control") || "";
  if (/max-age=[1-9]/.test(cc)) {
    note.push(`${path}: served as "${cc}" — a change here may take that long to reach a returning visitor. See AGENTS.md (shared assets).`);
  }
}

console.log(`Checked ${BASE}`);
for (const n of note) console.log(`  - ${n}`);
if (problems.length) {
  console.error("\nNOT OK:\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log("\nLive site OK.");
