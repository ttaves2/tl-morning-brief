// Checks that every link the site publishes actually resolves.
//   node scripts/check-links.mjs              check public/news.json and public/releases.json
//   node scripts/check-links.mjs --self-test  check the classifier only, no network
//
// `check.mjs` validates that URLs are well-formed https. That says nothing about whether
// they lead anywhere, and the morning run writes ~25 of them a day. This is the check for
// the part the format check cannot see.
//
// Deliberately NOT part of `npm run check`: it depends on other people's servers, and a
// gate that fails because someone else's site is having a bad morning teaches runs to
// ignore gates. `--self-test` is, because it is pure.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// The whole point of this file is not crying wolf. Many news sites answer automated
// requests with 403 or 429 while serving the page to a browser perfectly well — on
// 2026-10-25 redmondmag.com returned 403 here and loaded fine in a real browser. Only
// answers that genuinely mean "not here" count as dead.
export function classify(outcome) {
  if (typeof outcome === "number") {
    if (outcome >= 200 && outcome < 400) return "ok";
    if (outcome === 404 || outcome === 410) return "dead";
    return "unverified";   // 401/403/405/429 = blocked; 5xx = their bad day
  }
  // Network errors. A name that does not resolve, a refused connection or a malformed URL
  // is dead. EAI_AGAIN is a *temporary* DNS failure and a timeout or reset might just be
  // slow, so those fall through to unverified.
  if (["ENOTFOUND", "ECONNREFUSED", "ERR_INVALID_URL"].includes(outcome)) return "dead";
  return "unverified";
}

// Only act when run as a script. Importing this file for `classify` must not fire off
// thirty network requests and then exit the importing process.
const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) await main();

async function main() {
  if (process.argv.includes("--self-test")) {
    const cases = [
      [200, "ok"], [301, "ok"], [304, "ok"],
      [404, "dead"], [410, "dead"],
      [403, "unverified"], [429, "unverified"], [401, "unverified"], [405, "unverified"],
      [500, "unverified"], [503, "unverified"],
      ["ENOTFOUND", "dead"], ["ECONNREFUSED", "dead"],
      ["TIMEOUT", "unverified"], ["ECONNRESET", "unverified"], ["EAI_AGAIN", "unverified"],
    ];
    const bad = cases.filter(([input, want]) => classify(input) !== want);
    for (const [input, want] of bad) console.error(`FAIL classify(${input}) = ${classify(input)}, want ${want}`);
    if (bad.length) process.exit(1);
    console.log(`link classifier OK — ${cases.length} cases, blocked is never reported as dead`);
    process.exit(0);
  }

  const load = f => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url)));
  const links = new Map();
  for (const s of load("news.json").stories ?? []) links.set(s.url, `news: ${s.title}`);
  for (const r of load("releases.json").runtimes ?? []) if (!links.has(r.url)) links.set(r.url, `radar: ${r.name}`);

  async function probe(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      // GET, not HEAD: plenty of servers answer HEAD with 405 or 404 for pages that exist.
      const res = await fetch(url, { redirect: "follow", signal: ctl.signal,
        headers: { "user-agent": "Mozilla/5.0 (compatible; morning-brief link check)" } });
      res.body?.cancel();
      return res.status;
    } catch (e) {
      return e.name === "AbortError" ? "TIMEOUT" : (e.cause?.code || "ERROR");
    } finally {
      clearTimeout(timer);
    }
  }

  const results = await Promise.all([...links].map(async ([url, where]) => {
    const outcome = await probe(url);
    return { url, where, outcome, verdict: classify(outcome) };
  }));

  const dead = results.filter(r => r.verdict === "dead");
  const unverified = results.filter(r => r.verdict === "unverified");

  console.log(`Checked ${results.length} links: ${results.length - dead.length - unverified.length} ok, ` +
              `${unverified.length} unverified, ${dead.length} dead`);
  for (const r of unverified) console.log(`  ? ${String(r.outcome).padEnd(12)} ${r.where.slice(0, 50)}\n      ${r.url}`);
  if (unverified.length) console.log("  Unverified means blocked or slow, not broken. Open it in a browser if in doubt.");
  for (const r of dead) console.error(`  ✗ ${String(r.outcome).padEnd(12)} ${r.where.slice(0, 50)}\n      ${r.url}`);

  process.exit(dead.length ? 1 : 0);
}
