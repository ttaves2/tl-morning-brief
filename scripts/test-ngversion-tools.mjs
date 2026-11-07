// Checks the ng version checker. Run: node scripts/test-ngversion-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["deadlines.js", "project-tools.js", "version-tools.js", "ngversion-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, nodeCheck, COMPAT } = NgVersion;
// A fixed radar and date, so the test does not change as the morning run refreshes releases.json.
const RADAR = [
  { stack: "angular", name: "Angular 22", track: "Active", version: "22.2.4", eol: "2028-06-30", url: "https://angular.dev/reference/releases" },
  { stack: "angular", name: "Angular 21", track: "LTS", version: "21.2.26", eol: "2027-06-30", url: "https://angular.dev/reference/releases" },
  { stack: "angular", name: "Angular 20", track: "LTS", version: "20.3.35", eol: "2026-11-28", url: "https://angular.dev/reference/releases" }];
const NOW = Date.parse("2026-11-07T12:00:00Z");
const run = (text, now = NOW) => analyze(text, RADAR, now);
const where = out => out.findings.map(f => `${f.level} ${f.subject}`);
const head = (cli, node, core) => `Angular CLI       : ${cli}\nAngular           : ${core}\nNode.js           : ${node}\n`;
const rows = list => list.map(([n, v]) => `│ ${n.padEnd(26)}│ ${v.padEnd(18)}│ ^${v.padEnd(17)}│`).join("\n");
const FW = v => ["common", "compiler", "compiler-cli", "core", "forms", "router"].map(n => [`@angular/${n}`, v]);
const proj = (cli, node, core, extra = []) => head(cli, node, core) + "\n" + rows([["@angular/build", cli], ["@angular/cli", cli], ...FW(core), ...extra]);

// The CLI's Node.js rule, ported from angular-cli bin/version.js: cases worked by hand from its code.
const E22 = COMPAT["22.2"][0];
for (const [v, want] of [["22.22.3", "supported"], ["22.23.0", "supported"], ["22.22.2", "refused"], ["22.12.0", "refused"], ["24.15.0", "supported"],
  ["24.14.9", "refused"], ["26.0.0", "supported"], ["26.5.0", "supported"], ["25.9.0", "untested"], ["23.1.0", "untested"], ["27.0.0", "untested"], ["20.19.0", "refused"], ["21.7.3", "refused"]])
  assert.equal(nodeCheck(E22, v), want, v);

// A real `ng version` from Angular CLI 22.2.4, in a throwaway project with @angular/common one patch behind
// (npm refused that install with ERESOLVE until --legacy-peer-deps: "peer @angular/core@"22.2.3" from @angular/common@22.2.3").
let out = run(readFileSync(new URL("./fixtures/ngversion/mismatched-common.txt", import.meta.url), "utf8"));
assert.deepEqual([out.core, out.cli, out.node, out.packages.length], ["22.2.4", "22.2.4", "26.5.0", 9]);
assert.deepEqual(where(out), ["warn @angular/*"]);
assert.match(out.findings[0].text, /^@angular\/common 22\.2\.3 differs from @angular\/core 22\.2\.4\. Each framework package peer-depends on exactly the same/);

// Everything in line: nothing to say.
assert.deepEqual(run(proj("22.2.4", "24.15.0", "22.2.4", [["rxjs", "7.8.2"], ["typescript", "6.0.3"]])).findings, []);

// Node.js, TypeScript, RxJS against the ranges Angular enforces.
out = run(proj("22.1.8", "22.12.0", "22.1.8", [["rxjs", "7.8.2"], ["typescript", "6.1.2"]]));
assert.deepEqual(where(out), ["high Node.js", "warn @angular/core", "warn typescript"]);
assert.match(out.findings[0].text, /The CLI prints "The Angular CLI requires a minimum Node\.js version of …" and exits/);
assert.match(out.findings[2].text, /"The Angular Compiler requires TypeScript >=6\.0\.0 and <6\.1\.0 but 6\.1\.2 was found instead"/);
assert.match(out.findings[1].text, /22\.1\.8 is older than 22\.2\.4, the latest 22\.x on the release radar/);
assert.deepEqual(where(run(proj("22.2.4", "25.9.0", "22.2.4"))), ["warn Node.js"], "an odd major runs with the CLI's warning");
assert.deepEqual(where(run(proj("21.2.26", "22.12.0", "21.2.26", [["typescript", "6.0.3"]]))), [], "21.2's package allows TypeScript 6.0, which the docs table does not");
assert.deepEqual(where(run(proj("21.1.6", "22.12.0", "21.1.6", [["typescript", "6.0.3"]]))).filter(w => w.endsWith("typescript")), ["warn typescript"]);
assert.deepEqual(where(run(proj("22.2.4", "24.15.0", "22.2.4", [["rxjs", "7.3.0"]]))), ["warn rxjs"]);

// Tooling from another major; a package that is not installed.
assert.deepEqual(where(run(head("21.2.26", "24.15.0", "22.2.4") + rows([["@angular/build", "21.2.26"], ...FW("22.2.4"), ["@angular/ssr", "<error>"]]))),
  ["warn @angular/cli", "warn @angular/build", "info @angular/ssr"]);

// The older layout: "Angular: x" with "... names" lines, then plain rows. Angular 20 ends within the radar's window.
out = run("Angular CLI: 20.3.20\nNode: 20.19.1\nPackage Manager: npm 10.8.2\nOS: linux x64\n\nAngular: 20.3.16\n... animations, common, compiler, compiler-cli, core, forms\n... router\n\nPackage                Version\n-------------------------------\n@angular/build         20.3.20\n@angular/cli           20.3.20\nrxjs                   7.8.2\ntypescript             5.9.3");
assert.deepEqual([out.core, out.packages.find(p => p.name === "@angular/forms").version], ["20.3.16", "20.3.16"]);
assert.deepEqual(where(out), ["warn Angular 20", "warn @angular/core"]);
assert.deepEqual(where(analyze(proj("20.3.35", "22.12.0", "20.3.35"), RADAR, Date.parse("2026-12-01T12:00:00Z"))), ["high Angular 20"], "after 28 November: out of support, patch level no longer mentioned");

// Header only (ng version outside a project), a minor newer than the table, prose around the output.
assert.deepEqual(where(run("Angular CLI       : 22.2.3\nNode.js           : 24.21.0\nPackage Manager   : bun 1.4.3")), ["info @angular/core"]);
assert.deepEqual(where(run(proj("22.3.0", "24.15.0", "22.3.0"))), ["info @angular/core"]);
assert.match(run(proj("22.3.0", "24.15.0", "22.3.0")).findings[0].text, /22\.3 is not in this tool's table/);
assert.deepEqual(where(run("I reproduced it on 20.3.16 last week.\n```\n" + proj("22.2.4", "24.15.0", "22.2.4") + "\n```\nThanks 1.2.3")), []);

// Refusals.
assert.throws(() => run(" "), /Paste the output of ng version/);
assert.throws(() => run("npm ERR! missing script: version"), /No Angular versions found/);

// Wiring.
assert.equal(NgVersion.links().length, 5);
assert.match(readFileSync(new URL("../public/ngversion-tools.html", import.meta.url), "utf8"), /ngversion-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="ngversion-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/ngversion +\/ngversion-tools +302$/m);

console.log("ng version OK — the CLI's Node.js rule, a real ng version, TypeScript and RxJS ranges, package mismatches, both layouts and support dates.");
