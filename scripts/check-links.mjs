// Checks that every link the site publishes actually resolves, and that each news story's
// `published` date agrees with the date the page itself states.
//   node scripts/check-links.mjs              check news.json, releases.json, archive.json, tips.json, hardening.json, events.json
//                                             and the https links written into public/*.html, plus the
//                                             vendor documentation pages apim-tools.js, waf-tools.js, actions-tools.js, appsettings-tools.js, mcp-tools.js, docker-tools.js, angular-tools.js, sdk-tools.js, hostjson-tools.js, audit-tools.js, tooldefs-tools.js, ngjson-tools.js, servicebus-tools.js, agent-tools.js, runtime-tools.js, ngversion-tools.js, dependabot-tools.js, nuget-tools.js, openapi-tools.js, tsconfig-tools.js, sshd-tools.js, lockfile-tools.js, restore-tools.js, isolated-tools.js, mcpauth-tools.js, ngssr-tools.js, aspnet-tools.js, funcsec-tools.js, node-tools.js, aoai-tools.js, entra-tools.js, webconfig-tools.js, pipelines-tools.js, saml-tools.js, schema-tools.js, ngdep-tools.js, pip-tools.js and storage-tools.js, regex-tools.js, cors-tools.js build
//   node scripts/check-links.mjs --self-test  check the classifiers only, no network
//
// `check.mjs` validates that URLs are well-formed https. That says nothing about whether
// they lead anywhere, and the morning run writes ~25 of them a day. This is the check for
// the part the format check cannot see.
//
// Deliberately NOT part of `npm run check`: it depends on other people's servers, and a
// gate that fails because someone else's site is having a bad morning teaches runs to
// ignore gates. `--self-test` is, because it is pure.
import { readFileSync, readdirSync } from "node:fs";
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

// Dates. On 2026-10-25, three of five seed-story dates checked against their pages were
// wrong by up to three days. They were estimates, made before "never invent a date" was a
// rule, and nothing ever compared them with the source. This does.
//
// The date is taken AS THE PUBLISHER WROTE IT, not converted to UTC: The Hacker News stamps
// stories in +05:30, so a story dated the 22nd there is the 21st in UTC. The Register uses
// UTC, so a story out at 00:54 London time on 1 October says 30 September. Hence a one-day
// difference counts as "near", not wrong.
//
// <time> elements are deliberately ignored. They are as often a comment, a sidebar or an
// "updated" stamp as the publication date, and a false "wrong" is worse than "unknown".
const DATE_KEYS = ["article:published_time", "datepublished", "pubdate", "publishdate",
                   "publish-date", "parsely-pub-date", "dc.date.issued"];

function calendarDay(year, month, day) {
  const value = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function publishedOn(html, url = "") {
  // Tech Community emits US month/day/year in its BlogPosting JSON-LD. Restrict that
  // interpretation to this publisher: 10/11 is ambiguous on an arbitrary website.
  let techCommunity = false;
  try { techCommunity = new URL(url).hostname === "techcommunity.microsoft.com"; } catch {}
  const parseDay = value => {
    if (typeof value !== "string") return null;
    const iso = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
    if (iso) return calendarDay(iso[1], +iso[2], +iso[3]);
    const us = techCommunity && /^(\d{1,2})\/(\d{1,2})\/(\d{4}), \d{1,2}:\d{2}:\d{2} [AP]M$/.exec(value);
    return us ? calendarDay(us[3], +us[1], +us[2]) : null;
  };
  const days = new Set();
  const visit = node => {
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (!node || typeof node !== "object") return;
    const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
    if (!node['@type'] || types.some(t => ['Article', 'NewsArticle', 'BlogPosting', 'TechArticle'].includes(t))) {
      const day = parseDay(node.datePublished);
      if (day) days.add(day);
    }
    // Graph members may describe the article; comments and related-item trees do not.
    if (node['@graph']) visit(node['@graph']);
  };
  for (const [, attrs, body] of String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\btype\s*=\s*["']application\/ld\+json["']/i.test(attrs)) continue;
    try { visit(JSON.parse(body)); } catch {}
  }
  if (days.size === 1) return [...days][0];
  if (days.size > 1) return null; // conflicting articles: leave the decision to the reader
  // Then <meta> tags, in any attribute order and with either quote style.
  for (const tag of String(html).match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = name => (tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i")) || [])[1];
    const key = (attr("property") || attr("itemprop") || attr("name") || "").toLowerCase();
    const day = DATE_KEYS.includes(key) && parseDay(attr("content"));
    if (day) return day;
  }
  return null;
}

export function compareDate(claimed, found) {
  if (!found) return "unknown";
  const days = Math.round(Math.abs(Date.parse(`${claimed}T12:00:00Z`) - Date.parse(`${found}T12:00:00Z`)) / 864e5);
  if (days === 0) return "match";
  if (days === 1) return "near";
  return "wrong";
}

// Runs fn over items with at most `limit` in flight, results in input order. On 2026-11-24 every link was requested at
// once (Promise.all over 442 URLs); each 15-second timeout started before the request could get a connection, and 322
// came back unverified. A retry eight at a time resolved 321 of them, so eight is the default.
export async function pooled(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return out;
}
export const CONCURRENCY = 8;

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

    // Date extraction, using markup copied from the real pages that motivated it.
    const pages = [
      [`<meta content='2026-10-22T00:27:00+05:30' itemprop='datePublished'/>`, "2026-10-22", "THN: content first, single quotes"],
      [`<script type="application/ld+json">{"datePublished": "2026-09-30T23:54:57.000Z"}</script>`, "2026-09-30", "JSON-LD"],
      [`<meta property="article:published_time" content="2026-10-23T08:00:00Z">`, "2026-10-23", "Open Graph article"],
      [`<meta name="description" content="2026-01-01 is when it began">`, null, "a date in a non-date meta"],
      [`<time datetime="2026-01-01">January</time>`, null, "<time> is ignored on purpose"],
      [`<html><body>no dates here</body></html>`, null, "no date at all"],
    ];
    const tc = 'https://techcommunity.microsoft.com/blog/example/123';
    const ld = value => `<script type="application/ld+json">${JSON.stringify(value)}</script>`;
    pages.push(
      [ld({'@type':'BlogPosting',datePublished:'10/11/2023, 4:00:00 PM'}), '2023-10-11', 'actual Tech Community date', tc],
      [ld({'@type':'BlogPosting',datePublished:'10/11/2023, 4:00:00 PM'}), null, 'ambiguous outside publisher', 'https://example.com'],
      [ld({'@type':'BlogPosting',datePublished:'10/11/2023, 4:00:00 PM'}), null, 'lookalike host', 'https://techcommunity.microsoft.com.example.com'],
      [ld({'@graph':[{'@type':'Comment',datePublished:'2020-01-01'},{'@type':'BlogPosting',datePublished:'2/29/2024, 1:00:00 AM'}]}), '2024-02-29', 'graph skips comment', tc],
      [ld({'@type':'BlogPosting',datePublished:'2/29/2023, 1:00:00 AM'}), null, 'impossible US date', tc],
      [ld({'@type':'BlogPosting',datePublished:'2026-02-30'}), null, 'impossible ISO date'],
      [ld({'@type':'WebPage',dateModified:'2026-10-28',comment:{datePublished:'2026-10-20'}}), null, 'revision and nested comments ignored'],
      ['<script>const data={"datePublished":"2026-10-20"}</script>', null, 'application data ignored'],
      [ld([{'@type':'Article',datePublished:'2026-10-20'},{'@type':'Article',datePublished:'2026-10-21'}]), null, 'conflicting articles'],
      ['<script type="application/ld+json">broken</script><meta name="datePublished" content="2026-10-21">', '2026-10-21', 'malformed LD falls back to explicit meta']
    );
    for (const [html, want, label, url] of pages) {
      const got = publishedOn(html, url);
      if (got !== want) { bad.push(label); console.error(`FAIL publishedOn (${label}) = ${got}, want ${want}`); }
    }
    const dates = [
      ["2026-10-22", "2026-10-22", "match"], ["2026-10-01", "2026-09-30", "near"],
      ["2026-10-31", "2026-11-01", "near"],  ["2026-10-20", "2026-10-23", "wrong"],
      ["2026-10-22", null, "unknown"],
    ];
    for (const [claimed, found, want] of dates) {
      const got = compareDate(claimed, found);
      if (got !== want) { bad.push(claimed); console.error(`FAIL compareDate(${claimed}, ${found}) = ${got}, want ${want}`); }
    }

    // The pool: never more than the limit in flight, every item done once, results in input order.
    let inFlight = 0, most = 0;
    const order = await pooled([5, 1, 4, 2, 3, 0, 6, 2, 1, 3], 3, async (ms, i) => {
      most = Math.max(most, ++inFlight);
      await new Promise(r => setTimeout(r, ms));
      inFlight--;
      return i;
    });
    if (most !== 3 || order.join() !== "0,1,2,3,4,5,6,7,8,9") { bad.push("pooled"); console.error(`FAIL pooled: most in flight ${most}, order ${order}`); }
    if ((await pooled([], 8, async () => 1)).length !== 0) { bad.push("pooled empty"); console.error("FAIL pooled on no items"); }

    if (bad.length) process.exit(1);
    console.log(`link and date classifiers OK — ${cases.length + pages.length + dates.length} cases, ` +
                `blocked is never dead and a timezone day is never wrong; requests go ${CONCURRENCY} at a time`);
    process.exit(0);
  }

  const load = f => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url)));
  const links = new Map();
  for (const s of load("news.json").stories ?? [])
    links.set(s.url, { where: `news: ${s.title}`, claimed: s.published });
  for (const r of load("releases.json").runtimes ?? [])
    for (const url of [r.url, r.guide].filter(Boolean))
      if (!links.has(url)) links.set(url, { where: `radar: ${r.name}` });
  // Archived stories stay published for eight weeks, so their links and dates matter too.
  for (const s of load("archive.json").stories ?? [])
    if (!links.has(s.url)) links.set(s.url, { where: `archive: ${s.title}`, claimed: s.published });
  // Tips link reference docs, which are revised in place: their dates mean nothing, the link does.
  for (const t of load("tips.json").tips ?? [])
    if (!links.has(t.url)) links.set(t.url, { where: `tip: ${t.title}` });
  for (const h of load("hardening.json").items ?? [])
    if (!links.has(h.url)) links.set(h.url, { where: `hardening: ${h.title}` });
  for (const e of load("events.json").events ?? [])
    if (!links.has(e.url)) links.set(e.url, { where: `event: ${e.name}` });
  // Reference links written into the pages themselves: tool sources and the Patch Tuesday note.
  // Found by scanning, so a new page's links are covered without editing this list.
  const pagesDir = new URL("../public/", import.meta.url);
  for (const f of readdirSync(pagesDir).filter(f => f.endsWith(".html")))
    for (const [, raw] of readFileSync(new URL(f, pagesDir), "utf8").matchAll(/href(?:=|:\s*)"(https:\/\/[^"$]+)"/g)) {
      const url = raw.replaceAll("&amp;", "&");
      if (!links.has(url)) links.set(url, { where: `page: ${f}` });
    }
  // Links a script builds from a base URL and a page name never appear as href="https://…", so the
  // scan above misses them. The API Management tool lists its own (about 75 Learn reference pages).
  globalThis.window = {};
  new Function(readFileSync(new URL("../public/apim-tools.js", import.meta.url), "utf8"))();
  for (const url of window.ApimPolicy.links())
    if (!links.has(url)) links.set(url, { where: "page: apim-tools.html (built in apim-tools.js)" });
  new Function(readFileSync(new URL("../public/waf-tools.js", import.meta.url), "utf8"))();
  for (const url of window.WafPolicy.links())
    if (!links.has(url)) links.set(url, { where: "page: waf-tools.html (built in waf-tools.js)" });
  new Function(readFileSync(new URL("../public/actions-tools.js", import.meta.url), "utf8"))();
  for (const url of window.ActionsWorkflow.links())
    if (!links.has(url)) links.set(url, { where: "page: actions-tools.html (built in actions-tools.js)" });
  new Function(readFileSync(new URL("../public/appsettings-tools.js", import.meta.url), "utf8"))();
  for (const url of window.AppSettings.links())
    if (!links.has(url)) links.set(url, { where: "page: appsettings-tools.html (built in appsettings-tools.js)" });
  new Function(readFileSync(new URL("../public/mcp-tools.js", import.meta.url), "utf8"))();
  for (const url of window.McpConfig.links())
    if (!links.has(url)) links.set(url, { where: "page: mcp-tools.html (built in mcp-tools.js)" });
  new Function(readFileSync(new URL("../public/docker-tools.js", import.meta.url), "utf8"))();
  for (const url of window.DockerfileCheck.links())
    if (!links.has(url)) links.set(url, { where: "page: docker-tools.html (built in docker-tools.js)" });
  new Function(readFileSync(new URL("../public/angular-tools.js", import.meta.url), "utf8"))();
  for (const url of window.AngularScan.links())
    if (!links.has(url)) links.set(url, { where: "page: angular-tools.html (built in angular-tools.js)" });
  new Function(readFileSync(new URL("../public/sdk-tools.js", import.meta.url), "utf8"))();
  for (const url of window.SdkResolver.links())
    if (!links.has(url)) links.set(url, { where: "page: sdk-tools.html (built in sdk-tools.js)" });
  new Function(readFileSync(new URL("../public/hostjson-tools.js", import.meta.url), "utf8"))();
  for (const url of window.HostJson.links())
    if (!links.has(url)) links.set(url, { where: "page: hostjson-tools.html (built in hostjson-tools.js)" });
  new Function(readFileSync(new URL("../public/audit-tools.js", import.meta.url), "utf8"))();
  for (const url of window.DepAudit.links())
    if (!links.has(url)) links.set(url, { where: "page: audit-tools.html (built in audit-tools.js)" });
  new Function(readFileSync(new URL("../public/tooldefs-tools.js", import.meta.url), "utf8"))();
  for (const url of window.ToolDefs.links())
    if (!links.has(url)) links.set(url, { where: "page: tooldefs-tools.html (built in tooldefs-tools.js)" });
  new Function(readFileSync(new URL("../public/ngjson-tools.js", import.meta.url), "utf8"))();
  for (const url of window.NgWorkspace.links())
    if (!links.has(url)) links.set(url, { where: "page: ngjson-tools.html (built in ngjson-tools.js)" });
  new Function(readFileSync(new URL("../public/servicebus-tools.js", import.meta.url), "utf8"))();
  for (const url of window.ServiceBusEntities.links())
    if (!links.has(url)) links.set(url, { where: "page: servicebus-tools.html (built in servicebus-tools.js)" });
  new Function(readFileSync(new URL("../public/agent-tools.js", import.meta.url), "utf8"))();
  for (const url of window.AgentPerms.links())
    if (!links.has(url)) links.set(url, { where: "page: agent-tools.html (built in agent-tools.js)" });
  new Function(readFileSync(new URL("../public/runtime-tools.js", import.meta.url), "utf8"))();
  for (const url of window.DotnetRuntimes.links())
    if (!links.has(url)) links.set(url, { where: "page: runtime-tools.html (built in runtime-tools.js)" });
  new Function(readFileSync(new URL("../public/ngversion-tools.js", import.meta.url), "utf8"))();
  for (const url of window.NgVersion.links())
    if (!links.has(url)) links.set(url, { where: "page: ngversion-tools.html (built in ngversion-tools.js)" });
  new Function(readFileSync(new URL("../public/dependabot-tools.js", import.meta.url), "utf8"))();
  for (const url of window.DependabotCheck.links())
    if (!links.has(url)) links.set(url, { where: "page: dependabot-tools.html (built in dependabot-tools.js)" });
  new Function(readFileSync(new URL("../public/nuget-tools.js", import.meta.url), "utf8"))();
  for (const url of window.NugetConfig.links())
    if (!links.has(url)) links.set(url, { where: "page: nuget-tools.html (built in nuget-tools.js)" });
  new Function(readFileSync(new URL("../public/openapi-tools.js", import.meta.url), "utf8"))();
  for (const url of window.OpenApiImport.links())
    if (!links.has(url)) links.set(url, { where: "page: openapi-tools.html (built in openapi-tools.js)" });
  new Function(readFileSync(new URL("../public/tsconfig-tools.js", import.meta.url), "utf8"))();
  for (const url of window.TsconfigCheck.links())
    if (!links.has(url)) links.set(url, { where: "page: tsconfig-tools.html (built in tsconfig-tools.js)" });
  new Function(readFileSync(new URL("../public/sshd-tools.js", import.meta.url), "utf8"))();
  for (const url of window.SshdConfig.links())
    if (!links.has(url)) links.set(url, { where: "page: sshd-tools.html (built in sshd-tools.js)" });
  new Function(readFileSync(new URL("../public/lockfile-tools.js", import.meta.url), "utf8"))();
  for (const url of window.LockfileReview.links())
    if (!links.has(url)) links.set(url, { where: "page: lockfile-tools.html (built in lockfile-tools.js)" });
  new Function(readFileSync(new URL("../public/restore-tools.js", import.meta.url), "utf8"))();
  for (const url of window.RestoreSettings.links())
    if (!links.has(url)) links.set(url, { where: "page: restore-tools.html (built in restore-tools.js)" });
  new Function(readFileSync(new URL("../public/isolated-tools.js", import.meta.url), "utf8"))();
  for (const url of window.IsolatedMigration.links())
    if (!links.has(url)) links.set(url, { where: "page: isolated-tools.html (built in isolated-tools.js)" });
  new Function(readFileSync(new URL("../public/mcpauth-tools.js", import.meta.url), "utf8"))();
  for (const url of window.McpAuthCheck.links())
    if (!links.has(url)) links.set(url, { where: "page: mcpauth-tools.html (built in mcpauth-tools.js)" });
  new Function(readFileSync(new URL("../public/ngssr-tools.js", import.meta.url), "utf8"))();
  for (const url of window.NgSsrCheck.links())
    if (!links.has(url)) links.set(url, { where: "page: ngssr-tools.html (built in ngssr-tools.js)" });
  new Function(readFileSync(new URL("../public/aspnet-tools.js", import.meta.url), "utf8"))();
  for (const url of window.AspNetReview.links())
    if (!links.has(url)) links.set(url, { where: "page: aspnet-tools.html (built in aspnet-tools.js)" });
  new Function(readFileSync(new URL("../public/funcsec-tools.js", import.meta.url), "utf8"))();
  for (const url of window.FuncSecurity.links())
    if (!links.has(url)) links.set(url, { where: "page: funcsec-tools.html (built in funcsec-tools.js)" });
  new Function(readFileSync(new URL("../public/node-tools.js", import.meta.url), "utf8"))();
  for (const url of window.NodeVersions.links())
    if (!links.has(url)) links.set(url, { where: "page: node-tools.html (built in node-tools.js)" });
  new Function(readFileSync(new URL("../public/aoai-tools.js", import.meta.url), "utf8"))();
  for (const url of window.AoaiDeployments.links())
    if (!links.has(url)) links.set(url, { where: "page: aoai-tools.html (built in aoai-tools.js)" });
  new Function(readFileSync(new URL("../public/entra-tools.js", import.meta.url), "utf8"))();
  for (const url of window.EntraApps.links())
    if (!links.has(url)) links.set(url, { where: "page: entra-tools.html (built in entra-tools.js)" });
  new Function(readFileSync(new URL("../public/webconfig-tools.js", import.meta.url), "utf8"))();
  for (const url of window.WebConfig.links())
    if (!links.has(url)) links.set(url, { where: "page: webconfig-tools.html (built in webconfig-tools.js)" });
  new Function(readFileSync(new URL("../public/pipelines-tools.js", import.meta.url), "utf8"))();
  for (const url of window.AzurePipelines.links())
    if (!links.has(url)) links.set(url, { where: "page: pipelines-tools.html (built in pipelines-tools.js)" });
  new Function(readFileSync(new URL("../public/saml-tools.js", import.meta.url), "utf8"))();
  for (const url of window.SamlTools.links())
    if (!links.has(url)) links.set(url, { where: "page: saml-tools.html (built in saml-tools.js)" });
  new Function(readFileSync(new URL("../public/schema-tools.js", import.meta.url), "utf8"))();
  for (const url of window.StructuredOutputs.links())
    if (!links.has(url)) links.set(url, { where: "page: schema-tools.html (built in schema-tools.js)" });
  new Function(readFileSync(new URL("../public/ngdep-tools.js", import.meta.url), "utf8"))();
  for (const url of window.NgDeprecations.links())
    if (!links.has(url)) links.set(url, { where: "page: ngdep-tools.html (built in ngdep-tools.js)" });
  new Function(readFileSync(new URL("../public/pip-tools.js", import.meta.url), "utf8"))();
  for (const url of window.PipRequirements.links())
    if (!links.has(url)) links.set(url, { where: "page: pip-tools.html (built in pip-tools.js)" });
  new Function(readFileSync(new URL("../public/storage-tools.js", import.meta.url), "utf8"))();
  for (const url of window.StorageAccounts.links())
    if (!links.has(url)) links.set(url, { where: "page: storage-tools.html (built in storage-tools.js)" });
  new Function(readFileSync(new URL("../public/cors-tools.js", import.meta.url), "utf8"))();
  for (const url of window.CorsTools.links())
    if (!links.has(url)) links.set(url, { where: "page: cors-tools.html (built in cors-tools.js)" });
  new Function(readFileSync(new URL("../public/regex-tools.js", import.meta.url), "utf8"))();
  for (const url of window.RegexTools.links())
    if (!links.has(url)) links.set(url, { where: "page: regex-tools.html (built in regex-tools.js)" });

  async function probe(url, wantBody) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      // GET, not HEAD: plenty of servers answer HEAD with 405 or 404 for pages that exist.
      const res = await fetch(url, { redirect: "follow", signal: ctl.signal,
        headers: { "user-agent": "Mozilla/5.0 (compatible; morning-brief link check)" } });
      const html = wantBody && res.ok ? await res.text() : (res.body?.cancel(), null);
      return { outcome: res.status, html };
    } catch (e) {
      return { outcome: e.name === "AbortError" ? "TIMEOUT" : (e.cause?.code || "ERROR"), html: null };
    } finally {
      clearTimeout(timer);
    }
  }

  const results = await pooled([...links], CONCURRENCY, async ([url, { where, claimed }]) => {
    const { outcome, html } = await probe(url, Boolean(claimed));
    const found = html ? publishedOn(html, url) : null;
    return { url, where, outcome, verdict: classify(outcome), claimed, found,
             date: claimed ? compareDate(claimed, found) : null };
  });

  const dead = results.filter(r => r.verdict === "dead");
  const unverified = results.filter(r => r.verdict === "unverified");

  console.log(`Checked ${results.length} links: ${results.length - dead.length - unverified.length} ok, ` +
              `${unverified.length} unverified, ${dead.length} dead`);
  for (const r of unverified) console.log(`  ? ${String(r.outcome).padEnd(12)} ${r.where.slice(0, 50)}\n      ${r.url}`);
  if (unverified.length) console.log("  Unverified means blocked or slow, not broken. Open it in a browser if in doubt.");
  for (const r of dead) console.error(`  ✗ ${String(r.outcome).padEnd(12)} ${r.where.slice(0, 50)}\n      ${r.url}`);

  const dated = results.filter(r => r.date);
  const count = v => dated.filter(r => r.date === v).length;
  const wrong = dated.filter(r => r.date === "wrong");
  console.log(`\nDates on ${dated.length} stories: ${count("match")} match, ${count("near")} within a day ` +
              `(publisher's timezone), ${count("unknown")} not stated by the page, ${wrong.length} wrong`);
  for (const r of wrong)
    console.error(`  ✗ ${r.where.slice(0, 56)}\n      recorded ${r.claimed}, page says ${r.found} — ${r.url}`);
  if (wrong.length) console.error("  Use the page's date. Never keep a date because it looks about right.");

  process.exit(dead.length || wrong.length ? 1 : 0);
}
