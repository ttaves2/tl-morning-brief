// Checks the dependabot.yml checker. Run: node scripts/test-dependabot-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["actions-tools.js", "dependabot-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze } = DependabotCheck;
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const fixture = f => readFileSync(new URL(`./fixtures/dependabot/${f}`, import.meta.url), "utf8");
const entry = (body, extra = "") => `version: 2\n${extra}updates:\n  - package-ecosystem: "nuget"\n    directory: "/"\n    schedule:\n      interval: "weekly"\n${body}  - package-ecosystem: "github-actions"\n    directory: "/"\n    schedule:\n      interval: "weekly"\n`;

// Real files (MIT, sources in the files). dotnet/aspnetcore ignores 118 packages it manages through its own tooling, on
// main and on a release branch; its submodule entries set default-days 0 and per-branch targets.
let out = analyze(fixture("aspnetcore.yml"));
assert.equal(out.rows.length, 9);
assert.deepEqual(where(out).slice(0, 3), ["warn updates[0] nuget /eng/tools/DependabotDiscovery", "warn updates[1] nuget /eng/tools/DependabotDiscovery", "warn updates[2] github-actions /"]);
assert.match(out.findings[0].text, /^118 dependencies are ignored with no versions or update-types, so entirely \(Microsoft\.IdentityModel\.Logging, /);
assert.equal(out.findings.filter(f => /default-days 0/.test(f.text)).length, 6);
assert.equal(out.findings.filter(f => /^target-branch release\//.test(f.text)).length, 6);
assert.ok(!out.findings.some(f => f.where === "github-actions"), "it has a github-actions entry");
out = analyze(fixture("extensions.yml"));
assert.deepEqual(where(out), ["warn updates[0] nuget /", "info github-actions"]);

// A clean .NET repo: nothing to say.
assert.deepEqual(analyze(entry("    cooldown:\n      default-days: 5\n")).findings, []);

// Schema mistakes Dependabot rejects.
out = analyze('version: 2\nupdates:\n  - package-ecosystem: "yarn"\n    directory: "/apps/*"\n    schedule:\n      interval: "docker"\n  - package-ecosystem: "github-actions"\n    directory: "/"\n');
assert.deepEqual(where(out), ["warn updates[0] yarn /apps/*", "warn updates[0] yarn /apps/*", "warn updates[0] yarn /apps/*", "warn updates[1] github-actions /"]);
assert.match(out.findings[0].text, /yarn and pnpm use npm/);
assert.match(out.findings[3].text, /No schedule\.interval/);
assert.deepEqual(where(analyze('version: 2\nupdates:\n  - package-ecosystem: "npm"\n    directories: ["/apps/*"]\n    schedule:\n      interval: cron\n  - package-ecosystem: github-actions\n    directory: /\n    schedule: {interval: weekly}\n')), ["warn updates[0] npm /apps/*"], "directories may glob; cron needs a cronjob");
assert.deepEqual(where(analyze('version: 1\nupdates: []')), ["warn version", "warn updates"]);

// Registries: credentials from secrets only; undefined and unused names.
const reg = (cred, uses = "[feed]") => analyze(entry(`    registries: ${uses}\n`, `registries:\n  feed:\n    type: nuget-feed\n    url: https://pkgs.example/nuget/v3/index.json\n    ${cred}\n`));
assert.deepEqual(where(reg("token: ${{secrets.FEED_TOKEN}}")), []);
const plain = ["s3cr", "et-", "value-1234"].join("");
out = reg(`password: ${plain}`);
assert.deepEqual(where(out), ["high registries.feed.password"]);
assert.ok(!JSON.stringify(out).includes(plain), "the credential never appears in the result");
assert.deepEqual(where(reg("token: ${{secrets.FEED_TOKEN}}", "[other]")), ["warn updates[0] nuget /", "info registries.feed"]);
assert.deepEqual(where(reg("token: ${{secrets.FEED_TOKEN}}", '"*"')), []);

// Code execution during updates: a Risk with registries, a Check without, a note on ecosystems that ignore it.
const pip = (extra, eco = "pip") => analyze(`version: 2\nregistries:\n  idx:\n    type: python-index\n    url: https://pypi.example/simple\n    token: \${{secrets.T}}\nupdates:\n  - package-ecosystem: ${eco}\n    directory: /\n${extra}    insecure-external-code-execution: allow\n    schedule:\n      interval: weekly\n  - package-ecosystem: github-actions\n    directory: /\n    schedule:\n      interval: weekly\n`);
assert.deepEqual(where(pip("    registries: [idx]\n")), ["high updates[0] pip /"]);
assert.match(pip("    registries: [idx]\n").findings[0].text, /"could allow a compromised package to steal credentials or gain access to configured registries", and this entry uses idx/);
assert.deepEqual(where(pip("")), ["warn updates[0] pip /", "info registries.idx"]);
assert.deepEqual(where(pip("", "npm")), ["info updates[0] npm /", "info registries.idx"]);

// Ignore: a whole-dependency ignore is a Check (it also stops security updates); "*" alone is a Risk; narrowed ignores are fine.
assert.deepEqual(where(analyze(entry('    ignore:\n      - dependency-name: "*"\n'))), ["high updates[0] nuget /"]);
assert.deepEqual(where(analyze(entry('    ignore:\n      - dependency-name: "Newtonsoft.Json"\n'))), ["warn updates[0] nuget /"]);
assert.match(analyze(entry('    ignore:\n      - dependency-name: "Newtonsoft.Json"\n')).findings[0].text, /^Newtonsoft\.Json is ignored/);
assert.deepEqual(analyze(entry('    ignore:\n      - dependency-name: "*"\n        update-types: ["version-update:semver-major"]\n      - dependency-name: "Serilog"\n        versions: ["4.*"]\n')).findings, []);

// Limits, cooldown, target-branch.
out = analyze(entry("    open-pull-requests-limit: 0\n"));
assert.deepEqual(where(out), ["info open-pull-requests-limit"]);
assert.match(out.findings[0].text, /^1 of 2 entries has open-pull-requests-limit 0.*own fixed limit of 10/);
assert.deepEqual(where(analyze(entry("    cooldown:\n      default-days: 0\n"))), ["info updates[0] nuget /"]);
assert.deepEqual(where(analyze(entry("    cooldown:\n      default-days: 0\n      semver-major-days: 30\n"))), [], "a semver cooldown still applies");
assert.deepEqual(where(analyze('version: 2\nupdates:\n  - package-ecosystem: github-actions\n    directory: /\n    cooldown:\n      semver-major-days: 7\n    schedule:\n      interval: weekly\n')), ["info updates[0] github-actions /"]);
assert.match(analyze(entry('    target-branch: "release/2.0"\n')).findings[0].text, /security updates always use the default branch/);

// Refusals.
assert.throws(() => analyze(" "), /Paste a \.github\/dependabot\.yml/);
assert.throws(() => analyze("name: CI\non: push\njobs: {}"), /not a dependabot\.yml/);

// Wiring.
assert.equal(DependabotCheck.links().length, 2);
assert.match(readFileSync(new URL("../public/dependabot-tools.html", import.meta.url), "utf8"), /dependabot-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="dependabot-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/dependabot +\/dependabot-tools +302$/m);

console.log("dependabot.yml OK — real aspnetcore and extensions files, schema mistakes, registry credentials, code execution, ignores, limits, cooldown and target-branch.");
