// Checks the global.json SDK resolver. Run: node scripts/test-sdk-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["deadlines.js", "project-tools.js", "jsonc.js", "sdk-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { parseVersion, compare, parseInstalled, pick, resolve, links, POLICIES } = window.SdkResolver;
const runtimes = JSON.parse(readFileSync(new URL("../public/releases.json", import.meta.url), "utf8")).runtimes;
const NOW = Date.parse("2026-11-02T12:00:00Z");
const V = s => parseVersion(s);
const list = (...v) => parseInstalled(v.join("\n")).versions;
const got = (policy, req, installed) => pick(policy, V(req), installed)?.text ?? null;

// Versions: feature band and patch, SemVer prerelease order.
assert.deepEqual([V("8.0.403").band, V("8.0.403").patch], [4, 3]);
assert.equal(V("10.0"), null);
assert.ok(compare(V("11.0.100-rc.2.25502.107"), V("11.0.100")) < 0);
assert.ok(compare(V("11.0.100-rc.10"), V("11.0.100-rc.2")) > 0, "numeric identifiers compare as numbers");
assert.ok(compare(V("11.0.100-preview.7"), V("11.0.100-rc.1")) < 0);
const parsed = parseInstalled("8.0.403 [C:\\Program Files\\dotnet\\sdk]\n9.0.306 [C:\\Program Files\\dotnet\\sdk]\nnot a version\n8.0.403 [/usr/share/dotnet/sdk]");
assert.deepEqual(parsed.versions.map(v => v.text), ["8.0.403", "9.0.306"]);
assert.deepEqual(parsed.bad, ["not a version"]);

// Learn's policy table, one installed set.
const I = list("8.0.100", "8.0.102", "8.0.199", "8.0.302", "8.0.303", "8.0.402", "8.1.100", "9.0.100", "9.0.306", "10.0.100");
assert.equal(got("patch", "8.0.302", I), "8.0.302", "patch: the specified version when present");
assert.equal(got("patch", "8.0.301", I), "8.0.303", "patch: else the latest patch in the band");
assert.equal(got("patch", "8.0.304", I), null, "patch: no later patch in the band, fail");
assert.equal(got("feature", "8.0.302", I), "8.0.303", "feature: latest patch of the requested band");
assert.equal(got("feature", "8.0.304", I), "8.0.402", "feature: next band, its latest patch");
assert.equal(got("feature", "8.0.403", I), null, "feature: stays within 8.0");
assert.equal(got("minor", "8.0.403", I), "8.1.100", "minor: next minor in the same major");
assert.equal(got("minor", "8.2.100", I), null);
assert.equal(got("major", "8.2.100", I), "9.0.100", "major: the next major's lowest band, then its latest patch");
assert.equal(got("latestPatch", "8.0.102", I), "8.0.199", "Learn: 8.0.102 allows 8.0.103 or 8.0.199");
assert.equal(got("latestFeature", "8.0.302", I), "8.0.402", "Learn: 8.0.302 allows 8.0.303 or 8.0.402");
assert.equal(got("latestMinor", "8.0.302", I), "8.1.100");
assert.equal(got("latestMajor", "7.0.200", I), "10.0.100", "Learn: 7.0.200 latestMajor allows 8.0.xxx and later");
assert.equal(got("disable", "8.0.302", I), "8.0.302");
assert.equal(got("disable", "8.0.301", I), null);

// resolve(): defaults, prerelease, errors, radar.
const inst = "8.0.403\n9.0.306\n10.0.100\n11.0.100-rc.2.25502.107";
let r = resolve("", inst, { runtimes, now: NOW });
assert.equal(r.chosen.text, "11.0.100-rc.2.25502.107", "no global.json: the highest SDK, previews included");
r = resolve('{ "sdk": { "allowPrerelease": false } }', inst, { runtimes, now: NOW });
assert.equal(r.chosen.text, "10.0.100");
r = resolve('{ // pinned\n "sdk": { "version": "8.0.400", } }', inst, { runtimes, now: NOW });
assert.equal(r.policy, "patch", "a version without rollForward defaults to patch");
assert.equal(r.chosen.text, "8.0.403");
assert.deepEqual(r.findings.map(f => f.what), ["SDK 8.0.403", "rollForward", "allowPrerelease"], ".NET 8 ends within 60 days; the default-patch note; a preview is installed");
assert.match(r.findings[0].text, /\.NET 8 support ends 2026-11-10/);
assert.equal(r.table.find(t => t.policy === "latestMajor").chosen.text, "11.0.100-rc.2.25502.107");
r = resolve('{ "sdk": { "version": "10.0" } }', inst);
assert.equal(r.chosen.text, "11.0.100-rc.2.25502.107", "an invalid version makes dotnet ignore the sdk section: latest, previews included");
assert.ok(r.ignored);
assert.equal(r.findings[0].level, "high");
assert.match(r.findings[0].text, /Version '10.0' is not valid for the 'sdk\/version' value.*ignores its whole sdk section/);
r = resolve('{ "sdk": { "version": "10.0.200", "rollForward": "latestPatch", "errorMessage": "Run ./install.sh" } }', inst);
assert.equal(r.findings[0].level, "high");
assert.match(r.findings[0].text, /dotnet fails with your message: "Run \.\/install\.sh"/);
r = resolve('{ "sdk": { "rollForward": "latestFeature" } }', inst);
assert.ok(r.findings.some(f => f.level === "warn" && /must be specified/.test(f.text)));
r = resolve('{ "sdk": { "version": "10.0.100", "rollForward": "newest", "allowPrerelease": false } }', inst);
assert.equal(r.findings[0].level, "high");
assert.match(r.findings[0].text, /The roll-forward policy 'newest' is not supported/);
assert.equal(r.chosen.text, "11.0.100-rc.2.25502.107", "the whole section is ignored, allowPrerelease included");
assert.equal(resolve('{ "sdk": { "version": "10.0.100", "rollForward": "LatestFeature" } }', inst).policy, "latestFeature", "policy names are matched without case");
assert.throws(() => resolve("{ nope", inst), /not valid JSON/);
assert.ok(resolve('{ "sdk": { "version": "10.0.100", "paths": [".dotnet", "$host$"] } }', inst).findings.some(f => /\.dotnet, \$host\$/.test(f.text)));
assert.deepEqual(POLICIES.length, 9);

// The real host: each file below was run with `dotnet --version` against one installed SDK, 10.0.202 (hostfxr 10.0.6),
// on 2 November 2026. null = dotnet failed to find an SDK.
const HOST = [
  ['{"sdk":{"version":"10.0.200"}}', "10.0.202"], ['{"sdk":{"version":"10.0.203"}}', null],
  ['{"sdk":{"version":"10.0.100","rollForward":"latestFeature"}}', "10.0.202"], ['{"sdk":{"version":"10.0.100"}}', null],
  ['{"sdk":{"version":"10.0.100","rollForward":"feature"}}', "10.0.202"], ['{"sdk":{"version":"9.0.100","rollForward":"major"}}', "10.0.202"],
  ['{"sdk":{"version":"9.0.100","rollForward":"minor"}}', null], ['{"sdk":{"version":"10.0.202","rollForward":"disable"}}', "10.0.202"],
  ['{"sdk":{"version":"10.0"}}', "10.0.202"], ['{"sdk":{"version":"10.0.100","rollForward":"LatestFeature"}}', "10.0.202"],
  ['{"sdk":{"allowPrerelease":false}}', "10.0.202"], ['{"sdk":{"version":"10.0.100","rollForward":"newest"}}', "10.0.202"],
  ['{"sdk":{"version":"10.0.300","rollForward":"latestMajor"}}', null], ['{"sdk":{"version":"10.0.100","rollForward":"latestPatch","errorMessage":"Install the 1xx SDK"}}', null],
  ['{"sdk":{"rollForward":"latestFeature"}}', "10.0.202"], ['{"sdk":{"version":"10.0.150","rollForward":"latestPatch"}}', null]
];
for (const [file, want] of HOST) assert.equal(resolve(file, "10.0.202").chosen?.text ?? null, want, file);

// Wiring.
assert.deepEqual(links(), ["https://learn.microsoft.com/en-us/dotnet/core/tools/global-json"]);
assert.match(readFileSync(new URL("../public/sdk-tools.html", import.meta.url), "utf8"), /sdk-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="sdk-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/sdk +\/sdk-tools +302$/m);

console.log("SDK resolver OK — feature bands, SemVer prereleases, every roll-forward policy (Learn's examples and 16 files run on the real host), defaults, errors and radar dates.");
