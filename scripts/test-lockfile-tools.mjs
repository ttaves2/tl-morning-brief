// Checks the package-lock.json review for npm 12. Run: node scripts/test-lockfile-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
new Function(readFileSync(new URL("../public/lockfile-tools.js", import.meta.url), "utf8"))();
const { analyze, parseKey, fromTarball } = LockfileReview;
const fixture = f => readFileSync(new URL(`./fixtures/lockfile/${f}`, import.meta.url), "utf8");
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const text = (out, w) => out.findings.find(f => f.where === w)?.text ?? "";
const state = (out, name) => out.rows.filter(r => r.name === name).map(r => r.state);
const REG = "https://registry.npmjs.org";
const tgz = (name, v) => `${REG}/${name}/-/${name.split("/").pop()}-${v}.tgz`;
const pkgEntry = (name, v, extra = {}) => [`node_modules/${name}`, { version: v, resolved: tgz(name, v), integrity: "sha512-AAAA", ...extra }];
const lock = (...entries) => JSON.stringify({ name: "app", lockfileVersion: 3, requires: true, packages: { "": { name: "app" }, ...Object.fromEntries(entries) } });
const pkg = allowScripts => JSON.stringify({ name: "app", allowScripts });

// Identity from the registry URL (version-from-tgz.js), scoped and plain, and on a registry mounted below the root.
assert.deepEqual(fromTarball(tgz("@angular/core", "22.2.5")), { name: "@angular/core", version: "22.2.5" });
assert.deepEqual(fromTarball("https://pkgs.dev.azure.com/org/_packaging/feed/npm/registry/@scope/x/-/x-1.0.0.tgz"), { name: "@scope/x", version: "1.0.0" });
assert.equal(fromTarball("https://example.com/x.tgz"), null);

// allowScripts keys as npm classifies them: name-only, exact versions joined by ||, and the forms npm ignores.
assert.equal(parseKey("esbuild").type, "name");
assert.equal(parseKey("@scope/pkg@*").type, "name");
assert.deepEqual(parseKey("sharp@0.33.1 || 0.33.2").versions, ["0.33.1", "0.33.2"]);
for (const k of ["sharp@^0.33.0", "sharp@~0.33.0", "core-js@3", "x@>=1.0.0"]) assert.equal(parseKey(k).type, "range", k);
assert.equal(parseKey("x@latest").type, "tag");
assert.equal(parseKey("y@npm:z@1.0.0").type, "alias");
assert.equal(parseKey("github:user/repo#abc123").type, "git");
assert.equal(parseKey("user/repo").type, "git");
assert.equal(parseKey("file:../pkg").type, "file");
assert.equal(parseKey("https://example.com/a.tgz").type, "remote");

// Real files (MIT; SOURCES.md). UnityHubCli has three packages with install scripts and no allowScripts.
let out = analyze(fixture("unityhubcli.package-lock.json"));
assert.equal(out.blocked, 3);
assert.deepEqual(out.rows.map(r => `${r.name}@${r.version} ${r.state}`), ["esbuild@0.27.7 blocked", "fsevents@2.3.3 blocked", "unrs-resolver@1.11.1 blocked"]);
assert.deepEqual(where(out), ["warn install scripts", "info package.json"]);
assert.equal(out.rows.find(r => r.name === "fsevents").flags, "dev, optional, darwin only");
// The colyseus server pins two approvals, leaves fsevents unreviewed, and depends on uWebSockets.js from git.
out = analyze(fixture("colyseus-server.package-lock.json"), fixture("colyseus-server.package.json"));
assert.deepEqual(out.rows.map(r => `${r.name} ${r.status}`), ["fsevents blocked: not reviewed", "esbuild allowed by esbuild@0.28.2", "msgpackr-extract allowed by msgpackr-extract@3.0.4"]);
assert.deepEqual(where(out), ["warn install scripts", "warn allow-git"]);
assert.match(text(out, "allow-git"), /uWebSockets\.js from git\+ssh:\/\/git@github\.com\/uNetworking\/uWebSockets\.js\.git#cfc9a40….*allow-git defaults to none/);
assert.equal(out.policy, "present");

// Matching: pinned versions, || lists, name-only, deny wins, and keys npm ignores.
const scripted = lock(pkgEntry("esbuild", "0.25.1", { hasInstallScript: true }), pkgEntry("sharp", "0.33.2", { hasInstallScript: true }), pkgEntry("core-js", "3.40.0", { hasInstallScript: true }), pkgEntry("left-pad", "1.3.0"));
out = analyze(scripted, pkg({ "esbuild@0.25.0": true, "sharp@0.33.1 || 0.33.2": true, "core-js": true, "core-js@3.40.0": false }));
assert.deepEqual(state(out, "esbuild"), ["blocked"], "a pin for another version does not match");
assert.deepEqual(state(out, "sharp"), ["allowed"]);
assert.deepEqual(state(out, "core-js"), ["denied"], "deny wins over a name-only allow");
assert.match(text(out, "install scripts"), /skips the install scripts of 1 package here \(esbuild@0\.25\.1\), which no allowScripts entry covers/);
assert.match(out.findings.find(f => /every future version/.test(f.text)).text, /"core-js" allows every future version's scripts/);
assert.match(out.findings.find(f => /matches no package/.test(f.text)).text, /"esbuild@0\.25\.0" matches no package with install scripts/);
out = analyze(scripted, pkg({ "esbuild@^0.25.0": true, "sharp@latest": true, "core-js@npm:core-js@3.40.0": true, "x": "yes" }));
assert.equal(out.blocked, 3, "ignored keys allow nothing");
assert.deepEqual(where(out).filter(w => w.startsWith("warn allowScripts")), ['warn allowScripts["esbuild@^0.25.0"]', 'warn allowScripts["sharp@latest"]', 'warn allowScripts["core-js@npm:core-js@3.40.0"]', 'warn allowScripts["x"]']);
assert.match(text(out, 'allowScripts["esbuild@^0.25.0"]'), /semver ranges .* are not allowed/);
// Identity comes from the URL, not the install path: an alias needs the real name.
out = analyze(lock([`node_modules/fast`, { version: "1.0.0", resolved: tgz("slow-native", "1.0.0"), integrity: "sha512-A", hasInstallScript: true }]), pkg({ fast: true }));
assert.deepEqual(out.rows.map(r => `${r.name} ${r.state}`), ["slow-native blocked"]);
assert.match(text(out, "aliases"), /fast → slow-native/);
assert.equal(analyze(lock([`node_modules/fast`, { version: "1.0.0", resolved: tgz("slow-native", "1.0.0"), integrity: "sha512-A", hasInstallScript: true }]), pkg({ "slow-native@1.0.0": true })).blocked, 0);
// Bundled packages never run their scripts; links and workspaces are skipped.
out = analyze(lock(pkgEntry("host", "1.0.0", { hasInstallScript: true }), ["node_modules/host/node_modules/inner", { version: "2.0.0", inBundle: true, hasInstallScript: true }],
  ["node_modules/ws-lib", { resolved: "packages/ws-lib", link: true }], ["packages/ws-lib", { version: "0.0.1", hasInstallScript: true }]), pkg({ "host@1.0.0": true }));
assert.deepEqual(out.rows.map(r => `${r.name} ${r.state}`), ["host allowed", "inner bundled"]);
assert.match(text(out, "inBundle"), /inner@2\.0\.0 has install scripts but is bundled/);
// Git keys match host/repo and a short-SHA prefix.
const gitLock = lock(["node_modules/uws", { version: "20.0.0", resolved: "git+ssh://git@github.com/uNetworking/uWebSockets.js.git#cfc9a40a1d2b3c", hasInstallScript: true }]);
assert.equal(analyze(gitLock, pkg({ "github:uNetworking/uWebSockets.js#cfc9a40": true })).blocked, 0);
assert.equal(analyze(gitLock, pkg({ "github:uNetworking/uWebSockets.js#deadbee": true })).blocked, 1);

// Sources npm 12 refuses, transport and integrity.
out = analyze(lock(["node_modules/a", { version: "1.0.0", resolved: "https://files.example.com/a-1.0.0.tgz", integrity: "sha512-A" }],
  ["node_modules/b", { version: "1.0.0", resolved: "http://registry.npmjs.org/b/-/b-1.0.0.tgz" }],
  ["node_modules/c", { version: "1.0.0", resolved: tgz("c", "1.0.0"), integrity: "sha1-AAAA" }],
  ["node_modules/d", { version: "1.0.0", resolved: "https://npm.pkg.github.com/d/-/d-1.0.0.tgz", integrity: "sha512-B" }],
  pkgEntry("e", "1.0.0")));
assert.deepEqual(where(out), ["high resolved", "warn allow-remote", "warn integrity", "info integrity", "info registries"]);
assert.match(text(out, "allow-remote"), /a from https:\/\/files\.example\.com\/a-1\.0\.0\.tgz/);
assert.match(text(out, "resolved"), /b@1\.0\.0 from registry\.npmjs\.org/);
assert.match(out.findings[3].text, /c@1\.0\.0\)/);
assert.match(text(out, "registries"), /registry\.npmjs\.org \(3\), npm\.pkg\.github\.com \(1\)/);
// A tarball on the registry's own host is installed normally.
assert.deepEqual(where(analyze(lock(pkgEntry("e", "1.0.0"), ["node_modules/f", { version: "1.0.0", resolved: `${REG}/custom/f-1.0.0.tgz`, integrity: "sha512-C" }]))), []);

// Lockfile versions and refusals.
assert.match(text(analyze(JSON.stringify({ lockfileVersion: 2, packages: { "": {} }, dependencies: {} })), "lockfileVersion"), /npm 7 or 8/);
assert.throws(() => analyze(JSON.stringify({ lockfileVersion: 1, dependencies: { a: { version: "1.0.0" } } })), /lockfileVersion 1 \(npm 5 or 6\)/);
assert.throws(() => analyze(""), /Paste a package-lock\.json/);
assert.throws(() => analyze("{ nope"), /Not valid JSON/);
assert.throws(() => analyze(JSON.stringify({ name: "x", dependencies: {} })), /no "packages" section/);
assert.throws(() => analyze(lock(), "{ bad"), /package\.json is not valid JSON/);
assert.throws(() => analyze(lock(), lock()), /looks like a lockfile/);
assert.ok(LockfileReview.links().every(u => u.startsWith("https://")));
console.log("package-lock.json OK — registry identity, allowScripts key forms, real lockfiles, pins, || lists, deny, ignored keys, aliases, bundled, git keys, allow-git/remote, HTTP, integrity, registries and refusals.");
