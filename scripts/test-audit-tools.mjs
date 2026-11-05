// Checks the vulnerable packages report. Run: node scripts/test-audit-tools.mjs
// The fixtures are real output, made on 5 November 2026 from a throwaway project (dotnet 10.0.202, restore against
// nuget.org) and a lock-file-only npm install (npm audit, no package code run); only local paths were replaced.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
new Function(readFileSync(new URL("../public/audit-tools.js", import.meta.url), "utf8"))();
const { analyze, links, ghsa } = window.DepAudit;
const fixture = f => readFileSync(new URL(`./fixtures/audit/${f}`, import.meta.url), "utf8");
const names = out => out.rows.map(r => `${r.severity} ${r.direct} ${r.name}`);

assert.equal(ghsa("https://github.com/advisories/GHSA-5CRP-9R3C-P9VR"), "GHSA-5crp-9r3c-p9vr");
assert.equal(ghsa("https://example.com/advisory/1"), "");

// dotnet list package --vulnerable --include-transitive --format json
const NUGET = ["high true Microsoft.Data.SqlClient", "high true Newtonsoft.Json", "high true System.Text.Json",
  "high false Azure.Identity", "moderate false Microsoft.IdentityModel.JsonWebTokens", "moderate false System.IdentityModel.Tokens.Jwt"];
let out = analyze(fixture("dotnet-list.json"));
assert.equal(out.kind, "dotnet list package");
assert.deepEqual(names(out), NUGET, "worst severity first, then direct, then name");
assert.deepEqual(out.counts, { critical: 0, high: 4, moderate: 2, low: 0, unknown: 0, advisories: 8 }, "GHSA-59j7 is shared by two packages and counted once");
const az = out.rows.find(r => r.name === "Azure.Identity");
assert.deepEqual(az.advisories.map(a => `${a.severity} ${a.id}`), ["high GHSA-5mfx-4wcx-rv27", "moderate GHSA-m5vv-6r4h-3vj9", "moderate GHSA-wvxc-855f-jvrv"]);
assert.deepEqual(az.where, ["VulnDemo.csproj · net10.0"]);
assert.match(az.next.text, /dotnet nuget why <project> Azure\.Identity/);
assert.match(out.rows[0].next.text, /dotnet package update --vulnerable/);
assert.ok(!out.notes.some(n => /include-transitive/.test(n.text)));
const noTransitive = JSON.parse(fixture("dotnet-list.json"));
noTransitive.parameters = "--vulnerable";
assert.ok(analyze(JSON.stringify(noTransitive)).notes.some(n => n.level === "warn" && /--include-transitive is not the default/.test(n.text)));

// The same list as the console table: same rows.
out = analyze(fixture("dotnet-list.txt"));
assert.deepEqual(names(out), NUGET);
assert.equal(out.rows.find(r => r.name === "System.Text.Json").advisories.length, 2, "the continuation line belongs to the package above it");
assert.deepEqual(out.rows[0].where, ["VulnDemo · net10.0"]);

// Restore warnings (NU1902/NU1903): direct or transitive is unknown, and duplicates in a log collapse.
const log = fixture("restore-warnings.txt");
out = analyze(log + "\n" + log.split("\n").map(l => l && `##[warning]${l} [C:\\src\\VulnDemo\\VulnDemo.csproj]`).join("\n"));
assert.equal(out.kind, "NuGet audit warnings");
assert.deepEqual(out.rows.map(r => r.name).sort(), NUGET.map(n => n.split(" ")[2]).sort());
assert.ok(out.rows.every(r => r.direct === null));
assert.equal(out.counts.advisories, 8);
assert.deepEqual(out.rows.find(r => r.name === "Newtonsoft.Json").where, ["VulnDemo.csproj"]);
assert.match(out.rows[0].next.text, /not in a restore warning/);
assert.ok(out.notes.some(n => /NuGetAuditMode is direct/.test(n.text)));

// npm audit --json (report version 2): rows only for packages with their own advisories, fixes in npm's terms.
out = analyze(fixture("npm-audit.json"));
assert.equal(out.kind, "npm audit");
assert.equal(out.rows[0].name, "minimist");
assert.equal(out.rows[0].severity, "critical");
assert.equal(out.rows[0].next.text, "npm audit fix updates mkdirp to 0.5.6.");
assert.deepEqual(out.rows[0].effects, ["mkdirp"]);
const ansi = out.rows.find(r => r.name === "ansi-html");
assert.match(ansi.next.text, /npm audit fix --force would install webpack-dev-server@6\.1\.0/);
assert.equal(ansi.direct, false);
assert.equal(out.rows.find(r => r.name === "lodash").direct, true);
assert.ok(!out.rows.some(r => r.name === "mkdirp"), "mkdirp has no advisory of its own, only minimist's");
assert.equal(out.rows.find(r => r.name === "axios").advisories[0].severity, "high", "advisories sorted worst first");
assert.ok(!out.notes.some(n => /NuGetAuditSuppress/.test(n.text)), "NuGet advice is not shown for npm");
const noFix = JSON.parse(fixture("npm-audit.json"));
noFix.vulnerabilities.lodash.fixAvailable = false;
assert.match(analyze(JSON.stringify(noFix)).rows.find(r => r.name === "lodash").next.text, /No fix is available/);

// Stories in the brief that name the same advisory.
const brief = [{ title: "Newtonsoft.Json advisory", url: "https://github.com/advisories/GHSA-5CRP-9R3C-P9VR", summary: "" },
  { title: "Unrelated", url: "https://example.com/", summary: "Mentions GHSA-aaaa-bbbb-cccc only." }];
out = analyze(fixture("dotnet-list.json"), { brief });
assert.deepEqual(out.rows.find(r => r.name === "Newtonsoft.Json").inBrief.map(s => s.title), ["Newtonsoft.Json advisory"]);
assert.ok(out.rows.filter(r => r.name !== "Newtonsoft.Json").every(r => !r.inBrief.length));

// Refusals.
assert.throws(() => analyze("  "), /Paste the output/);
assert.throws(() => analyze("{ not json"), /does not parse/);
assert.throws(() => analyze('{"advisories":{}}'), /npm 6/);
assert.throws(() => analyze('{"hello":1}'), /neither/);
assert.throws(() => analyze("Build succeeded.\n0 Warning(s)"), /No vulnerable packages/);

// Wiring.
assert.equal(links().length, 2);
assert.match(readFileSync(new URL("../public/audit-tools.html", import.meta.url), "utf8"), /audit-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="audit-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/audit +\/audit-tools +302$/m);

console.log("Vulnerable packages OK — dotnet JSON and table, NU190x warnings, npm audit v2, severity order, fixes and brief matches.");
