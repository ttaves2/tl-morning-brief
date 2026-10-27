// Confirms what is actually live, without needing a browser.
// Run: node scripts/verify-live.mjs [url]
//
// Every agent that runs the morning or night prompt can run this. A clean `wrangler`
// exit is not proof the site updated, and not every agent has a browser to go and look.
// The important check is the last one: the `updated` stamp live must match the local
// file, which is the only way to know the deploy carried your changes and not a cache.
import { readFileSync, readdirSync } from "node:fs";

const BASE = (process.argv[2] || process.env.SITE_URL || "https://mb.taveslabs.com").replace(/\/+$/, "");
const local = f => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url)));

const problems = [];
const note = [];

async function get(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { "cache-control": "no-cache" } });
  if (!res.ok) { problems.push(`${path}: HTTP ${res.status}`); return null; }
  return res;
}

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
// The Atom feed is rendered from news.json at deploy time; the live copy must be that file.
await verifyCode("/feed.xml", "feed.xml");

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

// Every content file. The archive can legitimately be empty, so its minimum is 0; its
// `updated` stamp is still compared, which is what proves the deploy carried it.
for (const [file, key, min] of [["news.json", "stories", 6], ["releases.json", "runtimes", 1],
                                ["stack.json", "items", 1], ["changelog.json", "entries", 1],
                                ["archive.json", "stories", 0], ["tips.json", "tips", 1],
                                ["hardening.json", "items", 1]]) {
  const res = await get(`/${file}`);
  if (!res) continue;
  let live;
  try { live = await res.json(); } catch { problems.push(`${file}: live copy is not valid JSON`); continue; }

  const rows = live[key] ?? [];
  if (rows.length < min) problems.push(`${file}: only ${rows.length} ${key} live`);

  // The deploy actually landed only if the live stamp matches what is on disk.
  const mine = local(file);
  if (live.updated !== mine.updated) {
    let last = live.updated;
    const ok = await settled(async () => {
      const again = await get(`/${file}?settle=${Date.now()}`);
      if (!again) return false;
      last = (await again.json()).updated;
      return last === mine.updated;
    });
    if (!ok) problems.push(`${file}: live says updated=${last}, local file says ${mine.updated} — this deploy did not land`);
    else note.push(`${file}: ${rows.length} ${key}, in sync (after waiting for propagation)`);
  } else {
    note.push(`${file}: ${rows.length} ${key}, in sync`);
  }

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
