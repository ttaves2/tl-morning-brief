// Confirms what is actually live, without needing a browser.
// Run: node scripts/verify-live.mjs [url]
//
// Every agent that runs the morning or night prompt can run this. A clean `wrangler`
// exit is not proof the site updated, and not every agent has a browser to go and look.
// The important check is the last one: the `updated` stamp live must match the local
// file, which is the only way to know the deploy carried your changes and not a cache.
import { readFileSync } from "node:fs";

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

for (const path of ["/", "/releases.html", "/changelog.html", "/style.css", "/stack.js", "/saved.js"]) {
  const res = await get(`${path}?verify=${Date.now()}`);
  if (!res) continue;
  const body = await res.text();
  if (!body.trim()) problems.push(`${path}: empty body`);
  if (path === "/" && !body.includes('id="grid"')) problems.push("/: home page markup missing");
  const file = path === "/" ? "index.html" : path.slice(1);
  // Normalise line endings before comparing. The deployed bytes come from whichever
  // machine ran the deploy, and a Windows checkout has CRLF where a Linux one has LF —
  // without this, verifying from a different machine than deployed reports every file
  // as changed. Compare content, not the platform that wrote it.
  const lf = t => t.replace(/\r\n/g, "\n");
  if (lf(body) !== lf(readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8"))) {
    problems.push(`${path}: live code differs from the local file`);
  }
}

for (const [file, key, min] of [["news.json", "stories", 6], ["releases.json", "runtimes", 1],
                                ["stack.json", "items", 1], ["changelog.json", "entries", 1]]) {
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

for (const path of ["/style.css", "/stack.js"]) {
  const res = await fetch(`${BASE}${path}`);
  const cc = res.headers.get("cache-control") || "";
  if (/max-age=[1-9]/.test(cc)) {
    note.push(`${path}: served as "${cc}" — a change here may take that long to reach a returning visitor. See todo.md ("Browser Cache TTL").`);
  }
}

console.log(`Checked ${BASE}`);
for (const n of note) console.log(`  - ${n}`);
if (problems.length) {
  console.error("\nNOT OK:\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log("\nLive site OK.");
