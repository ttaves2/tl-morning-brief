// Validates the content files in public/. Run: node scripts/check.mjs
import { readFileSync, readdirSync } from "node:fs";

const load = f => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url)));
const errs = [];
const req = (o, at, fields) => fields.forEach(f =>
  o[f]?.trim?.() || errs.push(`${at}: missing ${f}`));
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s ?? "") && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const isUrl = s => /^https:\/\/\S+$/.test(s ?? "");
// UTC only. Several agents run on one night from different machines, and local dates
// disagree about which day that was.
const isStamp = s => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s ?? "") && !isNaN(Date.parse(s)) && new Date(s).toISOString().replace(".000Z", "Z") === s;
const ordered = (list, label) => {
  for (let i = 1; i < list.length; i++)
    if (list[i] < list[i - 1])
      errs.push(`${label}: ${list[i]} comes after ${list[i - 1]} in the file — entries must be appended in time order`);
};

// Optional `exploited`: the CVEs this story's source reports exploited in the wild. The patch
// list badges and sorts them first, so every id must be one the story itself names: a typo
// would otherwise flag nothing, silently, and the reader would trust the absence.
const checkExploited = (s, at) => {
  if (s.exploited === undefined) return;
  const named = new Set(`${s.title} ${s.summary}`.match(/\bCVE-\d{4}-\d{4,}\b/g) ?? []);
  if (!Array.isArray(s.exploited) || !s.exploited.length) return errs.push(`${at}: exploited must be a non-empty array of CVE ids, or left out`);
  if (new Set(s.exploited).size !== s.exploited.length) errs.push(`${at}: exploited lists a CVE twice`);
  for (const id of s.exploited)
    if (!named.has(id)) errs.push(`${at}: exploited lists ${id}, which the title and summary do not name`);
};

// --- news.json -------------------------------------------------------------
const CATS = ["security", "dotnet", "angular", "azure", "ai"];
const news = load("news.json");
const seen = new Set();

if (!Date.parse(news.updated)) errs.push("news.updated: not a parseable date");
if (!Array.isArray(news.stories) || news.stories.length < 6) errs.push("news.stories: need at least 6");

for (const [i, s] of (news.stories ?? []).entries()) {
  const at = `news.stories[${i}] ${s.title?.slice(0, 40) ?? "?"}`;
  req(s, at, ["category", "title", "url", "source", "summary", "published"]);
  if (!CATS.includes(s.category)) errs.push(`${at}: bad category "${s.category}"`);
  if (!isUrl(s.url)) errs.push(`${at}: url must be https`);
  if (!isDate(s.published)) errs.push(`${at}: published must be a real YYYY-MM-DD`);
  if (seen.has(s.url)) errs.push(`${at}: duplicate url`);
  seen.add(s.url);
  checkExploited(s, at);
}
for (const c of CATS)
  if (!news.stories?.some(s => s.category === c)) errs.push(`news: no stories in category "${c}"`);

// --- releases.json ---------------------------------------------------------
const STACKS = ["dotnet", "azure", "ai", "angular", "node", "sql"];
const rel = load("releases.json");

if (!Date.parse(rel.updated)) errs.push("releases.updated: not a parseable date");
if (!Array.isArray(rel.runtimes) || !rel.runtimes.length) errs.push("releases.runtimes: empty");

for (const [i, r] of (rel.runtimes ?? []).entries()) {
  const at = `releases.runtimes[${i}] ${r.name ?? "?"}`;
  req(r, at, ["stack", "name", "track", "version", "eol", "url"]);
  if (!STACKS.includes(r.stack)) errs.push(`${at}: bad stack "${r.stack}"`);
  if (!isUrl(r.url)) errs.push(`${at}: url must be https`);
  // Optional: the official page on how to move off this row. Rendered as a link, so https only.
  if (r.guide !== undefined && !(isUrl(r.guide) && r.guide !== r.url))
    errs.push(`${at}: guide must be an https link to a migration page, different from url`);
  if (!isDate(r.eol)) errs.push(`${at}: eol must be a real YYYY-MM-DD`);
  // The project checker finds rows by major version in the name. ".NET 10 LTS" would make it tell
  // a net10.0 project it is on a preview.
  // .NET Framework rows are named by full version; the project and runtime checkers only match ".NET <major>".
  if (r.stack === "dotnet" && !/^\.NET \d+$/.test(r.name) && !/^\.NET Framework \d+(\.\d+){1,2}$/.test(r.name)) errs.push(`${at}: .NET rows must be named ".NET <major>" (the project checker matches on it) or ".NET Framework <version>"`);
  if (r.stack === "angular" && !/^Angular \d+$/.test(r.name)) errs.push(`${at}: Angular rows must be named "Angular <major>" — the project checker matches on it`);
}
for (const s of STACKS)
  if (!rel.runtimes?.some(r => r.stack === s)) errs.push(`releases: no runtimes for stack "${s}"`);

// Stale data is the failure mode this page actually has: an eol that passed long ago
// means nobody refreshed it, not that the runtime is interesting.
const veryOld = (rel.runtimes ?? []).filter(r => Date.parse(r.eol) < Date.now() - 180 * 864e5);
if (veryOld.length)
  errs.push(`releases: ${veryOld.map(r => r.name).join(", ")} expired over 6 months ago — drop or refresh`);

// --- stack.json ------------------------------------------------------------
const stack = load("stack.json");
const ids = new Set();

if (!Array.isArray(stack.items) || !stack.items.length) errs.push("stack.items: empty");

for (const [i, it] of (stack.items ?? []).entries()) {
  const at = `stack.items[${i}] ${it.id ?? "?"}`;
  req(it, at, ["id", "label", "group"]);
  if (ids.has(it.id)) errs.push(`${at}: duplicate id`);
  ids.add(it.id);
  if (!Array.isArray(it.match) || !it.match.length) errs.push(`${at}: needs at least one match keyword`);
  // A one- or two-character keyword matches half the web. The badge is only trustworthy
  // if every keyword is specific enough to be explainable.
  for (const kw of it.match ?? []) {
    if (typeof kw !== "string" || kw.trim().length < 3) errs.push(`${at}: keyword "${kw}" is too short to be safe`);
    if (kw !== kw.toLowerCase()) errs.push(`${at}: keyword "${kw}" must be lowercase (matching is case-insensitive)`);
  }
}

// --- changelog.json --------------------------------------------------------
const log = load("changelog.json");

if (!Array.isArray(log.entries) || !log.entries.length) errs.push("changelog.entries: empty");

for (const [i, e] of (log.entries ?? []).entries()) {
  const at = `changelog.entries[${i}] ${e.title ?? "?"}`;
  req(e, at, ["at", "title", "summary", "model"]);
  if (!isStamp(e.at)) errs.push(`${at}: "at" must be a UTC timestamp like 2026-10-25T03:29:06Z`);
  if (e.summary && e.summary.length > 200) errs.push(`${at}: summary is ${e.summary.length} chars; this page is the SHORT version, keep it under 200`);
}

ordered((log.entries ?? []).map(e => e.at), "changelog.json");

// `npm run verify` proves a content file deployed by comparing its `updated` stamp, live against
// local. A run that appends an entry without moving the stamp leaves nothing to compare: from
// 2026-10-27T04:08 six runs in a row did that, so a failed deploy of a changelog-only change
// (a code review that found nothing) would still have verified as "in sync".
const newest = log.entries?.at(-1)?.at;
if (newest && !(Date.parse(log.updated) >= Date.parse(newest)))
  errs.push(`changelog.updated is ${log.updated}, before the newest entry (${newest}) — set it to that entry's "at", or verify cannot tell whether the deploy landed`);

// The changelog is the public face of devlog.md. If a run writes one and not the other
// they drift apart silently, and the drift is invisible until someone goes looking.
const devlog = readFileSync(new URL("../devlog.md", import.meta.url), "utf8");
const stamps = [...devlog.matchAll(/^## (\S+) — /gm)].map(m => m[1]);
const headings = (devlog.match(/^## /gm) ?? []).length;
if (headings !== (log.entries?.length ?? 0)) {
  errs.push(`devlog.md has ${headings} entries but changelog.json has ${log.entries?.length ?? 0} — every devlog entry needs a one-line changelog entry (and vice versa)`);
}
if (stamps.length !== headings) errs.push(`devlog.md: ${headings - stamps.length} heading(s) without a UTC timestamp`);
for (const st of stamps) if (!isStamp(st)) errs.push(`devlog.md: heading timestamp "${st}" is not UTC like 2026-10-25T03:29:06Z`);
ordered(stamps, "devlog.md");

// --- archive.json ----------------------------------------------------------
// Stories that were on the front page and retired. Rules a morning run must not break:
// a story is MOVED here, so it can never be live and archived at once; and only stories
// that aged out or were displaced belong here, never ones removed for being wrong. The
// second cannot be checked mechanically. The first, and the shape, can.
const archive = load("archive.json");
const archived = new Set();
if (!Date.parse(archive.updated)) errs.push("archive.updated: not a parseable date");
if (!Array.isArray(archive.stories)) errs.push("archive.stories: must be an array (it may be empty)");

for (const [i, s] of (archive.stories ?? []).entries()) {
  const at = `archive.stories[${i}] ${s.title?.slice(0, 40) ?? "?"}`;
  req(s, at, ["category", "title", "url", "source", "summary", "published", "retired"]);
  if (!CATS.includes(s.category)) errs.push(`${at}: bad category "${s.category}"`);
  if (!isUrl(s.url)) errs.push(`${at}: url must be https`);
  if (!isDate(s.published)) errs.push(`${at}: published must be a real YYYY-MM-DD`);
  if (!isDate(s.retired)) errs.push(`${at}: retired must be a real YYYY-MM-DD`);
  if (isDate(s.published) && isDate(s.retired) && s.retired < s.published)
    errs.push(`${at}: retired ${s.retired} is before it was published ${s.published}`);
  if (archived.has(s.url)) errs.push(`${at}: duplicate url in the archive`);
  checkExploited(s, at);
  if (seen.has(s.url)) errs.push(`${at}: is still live in news.json — archiving moves a story, it does not copy it`);
  archived.add(s.url);
}
// Size, not age, is the backstop. The morning run prunes by age, but a gate that fails
// because a calendar day passed would block unrelated night-run deploys. This only trips
// if nobody has pruned for months.
if ((archive.stories?.length ?? 0) > 500)
  errs.push(`archive.json has ${archive.stories.length} stories — prune anything published more than 8 weeks ago`);

// --- tips.json -------------------------------------------------------------
// One short tip a day; the home page shows the last one in the file, tips.html all of them.
// So "last" must mean "newest": dates are appended in order, one tip per day.
const tips = load("tips.json");
if (!Date.parse(tips.updated)) errs.push("tips.updated: not a parseable date");
if (!Array.isArray(tips.tips) || !tips.tips.length) errs.push("tips.tips: need at least 1");
for (const [i, t] of (tips.tips ?? []).entries()) {
  const at = `tips.tips[${i}] ${t.title?.slice(0, 40) ?? "?"}`;
  req(t, at, ["date", "category", "title", "body", "url", "source"]);
  if (!isDate(t.date)) errs.push(`${at}: date must be a real YYYY-MM-DD`);
  if (!CATS.includes(t.category)) errs.push(`${at}: bad category "${t.category}"`);
  if (!isUrl(t.url)) errs.push(`${at}: url must be https`);
  if ((t.title?.length ?? 0) > 120) errs.push(`${at}: title over 120 characters — a tip is short`);
  if ((t.body?.length ?? 0) > 600) errs.push(`${at}: body over 600 characters — a tip is short`);
  if (t.code !== undefined && (typeof t.code !== "string" || !t.code.trim() || t.code.split("\n").length > 15))
    errs.push(`${at}: code must be a non-empty string of at most 15 lines`);
}
const tipDates = (tips.tips ?? []).map(t => t.date);
ordered(tipDates, "tips.json");
if (new Set(tipDates).size !== tipDates.length) errs.push("tips.json: two tips share a date — one a day");
// Same backstop as the archive: count, not age, so a passing calendar day never blocks a deploy.
if (tipDates.length > 90) errs.push(`tips.json has ${tipDates.length} tips — keep the last 60`);

// --- events.json -----------------------------------------------------------
// "Coming up": conferences and launches. Sorted by start so the file reads like the page; past
// events are hidden by the page itself, so pruning them is housekeeping, and the backstop is a
// count for the same reason as the archive's.
const events = load("events.json");
if (!Date.parse(events.updated)) errs.push("events.updated: not a parseable date");
if (!Array.isArray(events.events)) errs.push("events.events: must be an array");
for (const [i, e] of (events.events ?? []).entries()) {
  const at = `events.events[${i}] ${e.name?.slice(0, 40) ?? "?"}`;
  req(e, at, ["name", "start", "end", "category", "where", "about", "url", "source"]);
  if (!isDate(e.start) || !isDate(e.end)) errs.push(`${at}: start and end must be real YYYY-MM-DD dates`);
  else if (e.end < e.start) errs.push(`${at}: ends before it starts`);
  if (!CATS.includes(e.category)) errs.push(`${at}: bad category "${e.category}"`);
  if (!isUrl(e.url)) errs.push(`${at}: url must be https`);
  if ((e.about?.length ?? 0) > 300) errs.push(`${at}: about over 300 characters`);
}
ordered((events.events ?? []).map(e => e.start), "events.json");
if ((events.events?.length ?? 0) > 40) errs.push(`events.json has ${events.events.length} events — remove the ones that are over`);

// --- hardening.json --------------------------------------------------------
// The hardening checklist. Readers' ticks are stored by id, so an id must never change or be
// reused: renaming one silently unticks it for everyone, reusing one ticks something new.
const AREAS = ["ASP.NET Core", "Angular", "Azure Functions", "Service Bus", "API Management", "AI and MCP", "Dependencies", "GitHub and CI", "Containers"];
const hard = load("hardening.json");
const hardIds = new Set();
if (!Date.parse(hard.updated)) errs.push("hardening.updated: not a parseable date");
if (!Array.isArray(hard.items) || !hard.items.length) errs.push("hardening.items: need at least 1");
for (const [i, h] of (hard.items ?? []).entries()) {
  const at = `hardening.items[${i}] ${h.id ?? "?"}`;
  req(h, at, ["id", "area", "title", "why", "url", "source"]);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(h.id ?? "")) errs.push(`${at}: id must be lowercase-with-dashes`);
  if (hardIds.has(h.id)) errs.push(`${at}: duplicate id`);
  hardIds.add(h.id);
  if (!AREAS.includes(h.area)) errs.push(`${at}: area must be one of ${AREAS.join(", ")}`);
  if (!isUrl(h.url)) errs.push(`${at}: url must be https`);
  if ((h.title?.length ?? 0) > 100) errs.push(`${at}: title over 100 characters`);
  if ((h.why?.length ?? 0) > 400) errs.push(`${at}: why over 400 characters`);
}

// --- kev.json --------------------------------------------------------------
// CISA KEV entries for the brief's CVEs, written by scripts/kev.mjs, never by hand. An entry for a CVE no story
// names any more is a file that was not regenerated after the archive was pruned.
const kevFile = load("kev.json");
const namedCves = new Set([...(news.stories ?? []), ...(archive.stories ?? [])].flatMap(s => `${s.title} ${s.summary}`.match(/\bCVE-\d{4}-\d{4,}\b/g) ?? []));
if (!isStamp(kevFile.updated)) errs.push("kev.updated: must be a UTC stamp — run node scripts/kev.mjs");
if (!isUrl(kevFile.source)) errs.push("kev.source: must be https");
if (!Array.isArray(kevFile.entries)) errs.push("kev.entries: must be an array");
const kevSeen = new Set();
for (const [i, e] of (kevFile.entries ?? []).entries()) {
  const at = `kev.entries[${i}] ${e.cve ?? "?"}`;
  if (!/^CVE-\d{4}-\d{4,}$/.test(e.cve ?? "")) errs.push(`${at}: cve must be a CVE id`);
  if (kevSeen.has(e.cve)) errs.push(`${at}: listed twice`);
  kevSeen.add(e.cve);
  if (!isDate(e.added) || !isDate(e.due)) errs.push(`${at}: added and due must be real YYYY-MM-DD dates`);
  else if (e.due < e.added) errs.push(`${at}: due before it was added`);
  if (typeof e.ransomware !== "boolean") errs.push(`${at}: ransomware must be true or false`);
  if (!e.product?.trim?.()) errs.push(`${at}: missing product`);
  if (!namedCves.has(e.cve)) errs.push(`${at}: no story in news.json or archive.json names it — run node scripts/kev.mjs`);
}

// --- models.json -----------------------------------------------------------
// The Azure OpenAI table of Learn's model retirement schedule, written by scripts/models.mjs, never by hand. aoai-tools.html
// checks deployments against it, so a broken row would give a wrong retirement date.
const modelsFile = load("models.json");
if (!isStamp(modelsFile.updated)) errs.push("models.updated: must be a UTC stamp — run node scripts/models.mjs");
if (!isUrl(modelsFile.source)) errs.push("models.source: must be https");
if (!Array.isArray(modelsFile.models) || modelsFile.models.length < 20) errs.push("models.models: expected the Azure OpenAI table (20 or more rows) — run node scripts/models.mjs");
const modelSeen = new Set();
for (const [i, m] of (modelsFile.models ?? []).entries()) {
  const at = `models.models[${i}] ${m.model ?? "?"} ${m.version ?? ""}`;
  if (!m.model?.trim?.() || !m.version?.trim?.()) errs.push(`${at}: model and version are required`);
  if (!isDate(m.retires)) errs.push(`${at}: retires must be a real YYYY-MM-DD date`);
  if (!/^(GA|Preview|Deprecated|Legacy|Retired)$/.test(m.lifecycle ?? "")) errs.push(`${at}: lifecycle "${m.lifecycle}" is not one Learn uses (GA, Preview, Deprecated, Legacy, Retired) — check the page and scripts/models.mjs`);
  if (typeof m.replacement !== "string" || typeof m.note !== "string") errs.push(`${at}: replacement and note must be strings ("" when none)`);
  const key = `${m.model}@${m.version}@${m.retires}`;
  if (modelSeen.has(key)) errs.push(`${at}: listed twice`);
  modelSeen.add(key);
}

// --- feed.xml --------------------------------------------------------------
// The Atom feed is rendered from news.json by scripts/feed.mjs. Render it again here: if the
// file differs, a run changed the news without regenerating the feed, and readers would get
// yesterday's stories.
// The per-category feeds are checked the same way.
const { feeds } = await import("./feed.mjs");
for (const [file, body] of feeds()) {
  let onDisk = "";
  try { onDisk = readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8").replace(/\r\n/g, "\n"); } catch {}
  if (onDisk !== body) errs.push(`public/${file} is out of date with news.json — run \`node scripts/feed.mjs\``);
}

// --- cache-busting token ---------------------------------------------------
// The custom domain once rewrote Cache-Control for .css and .js to a 4-hour max-age,
// overriding public/_headers. It is now fixed; the ?v= tokens remain insurance against
// that dashboard setting returning and serving yesterday's script against today's HTML.
// It only works if every page carries the SAME token, so a page missed during a bump
// is exactly the silent breakage this guards against. See AGENTS.md (shared assets).
//
// Every page and every local .css/.js, discovered rather than listed. A hand-kept list
// is how deadlines.js shipped unguarded on 2026-10-25: added to two pages, never added
// here, so a stale token on it would have passed.
const pages = readdirSync(new URL("../public/", import.meta.url)).filter(f => f.endsWith(".html"));

// Optional changelog `link`: the page a change lives on, so a reader can go straight to it.
// It is rendered as an href, so only a bare page file name that exists is allowed: no scheme,
// no path, nothing a typo could turn into a dead or foreign link.
for (const [i, e] of (log.entries ?? []).entries())
  if (e.link !== undefined && !(typeof e.link === "string" && /^[a-z0-9-]+\.html$/.test(e.link) && pages.includes(e.link) && e.link !== "404.html"))
    errs.push(`changelog.entries[${i}] ${e.title ?? "?"}: link must be the file name of an existing page, like "type-tools.html"`);
const tokens = new Set();
let assetRefs = 0;
for (const page of pages) {
  const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
  for (const m of html.matchAll(/(?:src|href)="(\/?[\w.-]+\.(?:css|js))(\?v=([^"]*))?"/g)) {
    assetRefs++;
    if (!m[2]) errs.push(`${page}: ${m[1]} is referenced without a ?v= token`);
    else tokens.add(m[3]);
  }
}
if (!assetRefs) errs.push("found no local .css/.js references at all — the token check is not looking at anything");
if (tokens.size > 1) errs.push(`pages disagree on the cache-busting token: ${[...tokens].join(", ")} — bump them together`);

// The 404 page is served at whatever URL was mistyped, so /a/b/style.css would be another 404
// (HTML, which nosniff then refuses as a stylesheet): an unstyled page with a dead toggle.
// Every local reference in it must be absolute. Copying a head from another page breaks this,
// and neither verify (it compares bytes) nor a preview at the site root would notice.
{
  const html = readFileSync(new URL("../public/404.html", import.meta.url), "utf8");
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"#]*)"/g))
    if (ref && !/^(\/|https:|data:|mailto:)/.test(ref)) errs.push(`404.html: "${ref}" is relative; use "/${ref}", the page is served at any depth`);
}

// --- element ids that a browser built-in would shadow -----------------------
// Pages here reach elements by bare name (`stamp`, `grid`, `out`). That works only when the
// id is not already a window property: the built-in wins, silently. It has bitten twice,
// `id="alert"` (2026-10-24) and `id="status"` (2026-10-25), and both looked fine until a
// message never appeared.
const SHADOWED = new Set(["alert", "blur", "close", "closed", "confirm", "crypto", "document",
  "event", "external", "fetch", "find", "focus", "frames", "history", "length", "location",
  "menubar", "name", "navigator", "open", "opener", "origin", "parent", "performance", "print",
  "prompt", "screen", "scroll", "self", "status", "stop", "toolbar", "top"]);
// Only a page that relies on the bare name is broken. One that fetches the element explicitly
// (`const status = document.getElementById("status")`, as json-tools and jwt-tools do) is
// fine. The first version of this check flagged both of those working pages, and a gate that
// fails correct code teaches people to ignore it.
const fetchesExplicitly = (html, id) =>
  [`getElementById("${id}")`, `getElementById('${id}')`, `querySelector("#${id}")`, `querySelector('#${id}')`]
    .some(call => html.includes(call));
for (const page of pages) {
  const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g))
    if (SHADOWED.has(id) && !fetchesExplicitly(html, id))
      errs.push(`${page}: id="${id}" is shadowed by window.${id}, and the page never fetches it explicitly, so \`${id}\` in a script is not the element — rename it`);
}

// --- nothing loads from another host (the Content-Security-Policy) ----------
// public/_headers sends a CSP that only allows the site's own files and connections, which is
// what turns the tool pages' "nothing leaves this tab" into something the browser enforces.
// A CDN script, web font or cross-origin fetch would be blocked in production but work in the
// local preview, which does not apply _headers. So catch it here, and catch the policy being
// dropped. Links (<a href>) are navigation, not loading, and are fine.
const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
if (!/Content-Security-Policy:.*connect-src 'self'/.test(headers))
  errs.push("public/_headers: the Content-Security-Policy with connect-src 'self' is missing — the tools' local-only promise depends on it");
const external = /<(?:script|link|img|iframe|source|audio|video|embed|object)\b[^>]*\b(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i;
const remoteCall = /\b(?:fetch|EventSource|WebSocket)\(\s*["'`](?:https?|wss?):/;
const remoteCss = /url\(\s*["']?(?:https?:)?\/\//;
for (const f of readdirSync(new URL("../public/", import.meta.url)).filter(f => /\.(html|js|css)$/.test(f))) {
  const text = readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");
  if (f.endsWith(".html") && external.test(text)) errs.push(`${f}: loads a resource from another host, which the CSP in _headers blocks — serve it from public/ instead`);
  if (remoteCall.test(text)) errs.push(`${f}: calls another host, which connect-src 'self' blocks — and the tools promise not to`);
  if (remoteCss.test(text)) errs.push(`${f}: a CSS url() points at another host, which the CSP blocks`);
}

// --- installable app (manifest.webmanifest) ----------------------------------
// "Add to Home screen" works from any page only if every page links the manifest, and an icon
// whose declared size is wrong is skipped by the browser without a word. The theme-color tags
// colour the browser bar (and an installed app's title bar), so they must match --bg.
const manifest = load("manifest.webmanifest");
req(manifest, "manifest.webmanifest", ["name", "short_name", "start_url", "display"]);
const pngSize = f => {
  try {
    const b = readFileSync(new URL(`../public/${f}`, import.meta.url));
    return b.toString("ascii", 1, 4) === "PNG" ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : "not a PNG";
  } catch { return "missing"; }
};
for (const icon of manifest.icons ?? [])
  if (pngSize(icon.src) !== icon.sizes) errs.push(`manifest.webmanifest: ${icon.src} is declared ${icon.sizes} but is ${pngSize(icon.src)}`);
if (!(manifest.icons ?? []).some(i => i.sizes === "512x512" && i.purpose === "maskable"))
  errs.push("manifest.webmanifest: needs a 512x512 maskable icon, or Android crops the regular one");
for (const s of manifest.shortcuts ?? [])
  if (!pages.includes(String(s.url).replace(/^\//, ""))) errs.push(`manifest.webmanifest: shortcut ${s.name} points at ${s.url}, which is not a page`);
if (pngSize("apple-touch-icon.png") !== "180x180") errs.push(`apple-touch-icon.png must be 180x180, is ${pngSize("apple-touch-icon.png")}`);
const [lightBg, darkBg] = [...readFileSync(new URL("../public/style.css", import.meta.url), "utf8").matchAll(/--bg:(#[0-9a-f]{6})/gi)].map(m => m[1]);
for (const page of pages) {
  const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
  if (!/<link rel="manifest" href="\/?manifest\.webmanifest">/.test(html)) errs.push(`${page}: does not link manifest.webmanifest`);
  if (!html.includes(`<meta name="theme-color" content="${lightBg}" media="(prefers-color-scheme: light)">`) ||
      !html.includes(`<meta name="theme-color" content="${darkBg}" media="(prefers-color-scheme: dark)">`))
    errs.push(`${page}: theme-color tags must be ${lightBg} (light) and ${darkBg} (dark), the --bg values in style.css`);
}
if (manifest.theme_color !== lightBg || manifest.background_color !== lightBg)
  errs.push(`manifest.webmanifest: theme_color and background_color should be ${lightBg}, the light --bg`);

// --- short addresses (public/_redirects) -------------------------------------
// Pages applies these at the edge and the local preview does not, so a typo here would only
// show up as a broken link in production. Every target must be a page, no alias may hide a
// page, and every tool page gets an alias, so the list cannot fall behind the Tools hub.
const redirects = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8")
  .split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith("#"));
const aliased = new Set();
for (const line of redirects) {
  const m = /^\/([a-z0-9-]+)\s+\/([a-z0-9-]*)\s+302$/.exec(line);
  if (!m) { errs.push(`_redirects: "${line}" is not "/alias /target 302"`); continue; }
  const [, from, to] = m;
  if (pages.includes(`${from}.html`)) errs.push(`_redirects: /${from} would hide the real page ${from}.html`);
  if (to && !pages.includes(`${to}.html`)) errs.push(`_redirects: /${from} points at /${to}, which is not a page`);
  if (aliased.has(from)) errs.push(`_redirects: /${from} is listed twice`);
  aliased.add(from);
}
for (const page of pages.filter(p => p.endsWith("-tools.html")))
  if (!redirects.some(l => l.split(/\s+/)[1] === `/${page.replace(/\.html$/, "")}`))
    errs.push(`_redirects: ${page} has no short address — add "/${page.replace(/-tools\.html$/, "")} /${page.replace(/\.html$/, "")} 302"`);

// --- form fields never carry a name ------------------------------------------
// Tool forms are handled by script and preventDefault. If that script ever fails to load (a
// stale cache, a typo), Enter submits the form as a plain GET, and every NAMED field goes into
// the URL: a pasted JWT or SAS lands in the address bar, history and Cloudflare's request logs.
// Unnamed fields are never submitted, so keep it that way.
for (const page of pages) {
  const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
  for (const [form] of html.matchAll(/<form\b[\s\S]*?<\/form>/gi))
    for (const [, tag] of form.matchAll(/<(input|textarea|select)\b[^>]*\bname\s*=/gi))
      errs.push(`${page}: a <${tag}> inside a <form> has a name, so a form submitted without its script would put what was typed into the URL — remove the name`);
}

// --- every test is actually run --------------------------------------------
// A test file that is written but never added to `npm run check` reports nothing and looks
// like coverage. Four agents add tests here; this is the hand-kept list that would drift.
// test-verify.mjs is the documented exception: it needs network, so it is not a gate.
const gate = JSON.parse(readFileSync(new URL("../package.json", import.meta.url))).scripts.check;
for (const t of readdirSync(new URL("./", import.meta.url)).filter(f => /^test-.+\.mjs$/.test(f)))
  if (t !== "test-verify.mjs" && !gate.includes(`scripts/${t}`))
    errs.push(`scripts/${t} exists but \`npm run check\` never runs it — add it to the "check" script in package.json`);

// ---------------------------------------------------------------------------
if (errs.length) { console.error("FAILED:\n  " + errs.join("\n  ")); process.exit(1); }
console.log(`OK — news: ${news.stories.length} stories, releases: ${rel.runtimes.length} runtimes, stack: ${stack.items.length} items, changelog: ${log.entries.length} entries, archive: ${archive.stories.length} stories`);
