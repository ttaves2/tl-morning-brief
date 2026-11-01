// Checks scripts/kev.mjs: which KEV entries are kept and how. Run: node scripts/test-kev.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "./kev.mjs";

const catalog = { catalogVersion: "2026.10.30", dateReleased: "2026-10-30T17:02:45Z", vulnerabilities: [
  { cveID: "CVE-2026-111357", vendorProject: "Ivanti", product: "Connect Secure", dateAdded: "2026-10-30", dueDate: "2026-11-02", knownRansomwareCampaignUse: "Unknown" },
  { cveID: "CVE-2026-9999", vendorProject: "Other", product: "Thing", dateAdded: "2026-10-01", dueDate: "2026-10-22", knownRansomwareCampaignUse: "Known" },
  { cveID: "CVE-2026-97229", vendorProject: "GitLab", product: "CE and EE", dateAdded: "2026-10-29", dueDate: "2026-11-01", knownRansomwareCampaignUse: "Known" }
] };
const stories = [{ title: "Ivanti CVE-2026-111357", summary: "and CVE-2026-97229 elsewhere" }, { title: "No CVE", summary: "" }];
const kev = build(catalog, stories, "2026-11-01T06:00:00Z");
assert.deepEqual(kev.entries, [
  { cve: "CVE-2026-97229", added: "2026-10-29", due: "2026-11-01", ransomware: true, product: "GitLab CE and EE" },
  { cve: "CVE-2026-111357", added: "2026-10-30", due: "2026-11-02", ransomware: false, product: "Ivanti Connect Secure" }
], "only CVEs the stories name, in numeric order; Known is the only ransomware yes");
assert.equal(kev.updated, "2026-11-01T06:00:00Z");
assert.equal(kev.catalogVersion, "2026.10.30");
assert.throws(() => build({}, stories, "x"), /Not a KEV catalog/);

// The committed file matches what the patch list expects.
const file = JSON.parse(readFileSync(new URL("../public/kev.json", import.meta.url), "utf8"));
assert.ok(Array.isArray(file.entries) && file.source.startsWith("https://www.cisa.gov/"));
console.log("KEV OK — only the brief's CVEs, numeric order, ransomware from Known, damaged catalog refused.");
