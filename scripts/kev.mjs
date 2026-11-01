// Writes public/kev.json: CISA's Known Exploited Vulnerabilities entries for the CVEs the brief names, so the
// patch list can show each one's federal due date and known ransomware use. The page cannot ask CISA itself
// (the CSP allows only this site), so the morning run copies the few entries it needs.
//
//   node scripts/kev.mjs                    fetch CISA's catalog and rewrite public/kev.json (the morning run does this)
//   node scripts/kev.mjs --catalog <file>   use a downloaded copy of the catalog instead
//
// A KEV entry marks its CVE exploited on the patch list even when no story says so: KEV is CISA's word, per CVE,
// and an older story (published before CISA listed the flaw) stays as it was written.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const CATALOG = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
const CVE = /\bCVE-\d{4}-\d{4,}\b/g;
const named = s => new Set(`${s.title} ${s.summary}`.match(CVE) ?? []);

// → the kev.json object. Deterministic for a given catalog and stories, apart from `updated`.
export function build(catalog, stories, updated) {
  if (!catalog || !Array.isArray(catalog.vulnerabilities)) throw new Error("Not a KEV catalog: no vulnerabilities array.");
  const wanted = new Set(stories.flatMap(s => [...named(s)]));
  const entries = catalog.vulnerabilities
    .filter(v => wanted.has(v.cveID))
    .map(v => ({ cve: v.cveID, added: v.dateAdded, due: v.dueDate, ransomware: v.knownRansomwareCampaignUse === "Known",
                 product: `${v.vendorProject} ${v.product}`.trim() }))
    .sort((a, b) => a.cve.localeCompare(b.cve, undefined, { numeric: true }));
  return { updated, catalogVersion: String(catalog.catalogVersion ?? ""), catalogReleased: String(catalog.dateReleased ?? ""),
           source: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog", entries };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const load = f => JSON.parse(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"));
  const stories = [...load("news.json").stories, ...load("archive.json").stories];
  const at = process.argv.indexOf("--catalog");
  let catalog;
  if (at > 0) catalog = JSON.parse(readFileSync(process.argv[at + 1], "utf8"));
  else {
    const r = await fetch(CATALOG, { headers: { "user-agent": "morning-brief kev.mjs" } });
    if (!r.ok) throw new Error(`CISA returned ${r.status} for the KEV catalog; kev.json left as it was.`);
    catalog = await r.json();
  }
  const kev = build(catalog, stories, new Date().toISOString().replace(/\.\d+Z$/, "Z"));
  writeFileSync(new URL("../public/kev.json", import.meta.url), JSON.stringify(kev, null, 2) + "\n");
  console.log(`kev.json: ${kev.entries.length} of the brief's CVEs are in KEV (catalog ${kev.catalogVersion}).`);
}
