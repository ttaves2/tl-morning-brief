// Checks the Angular SSR security checker. Run: node scripts/test-ngssr-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["jsonc.js", "ngssr-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, stripComments } = NgSsrCheck;
const fixture = f => readFileSync(new URL(`./fixtures/ngssr/${f}`, import.meta.url), "utf8");
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const find = (out, re) => out.findings.find(f => re.test(f.text));
const node = opts => ({ code: `const angularApp = new AngularNodeAppEngine(${opts});` });
const ngJson = security => JSON.stringify({ projects: { app: { architect: { build: { options: { ssr: { entry: "src/server.ts" }, ...(security ? { security } : {}) }, configurations: { production: {} } } } } } });

// Real files. The CLI's own template sets no allowedHosts; ifuyun reads them from an environment file and caches authorised
// responses; ngx-device-detector still uses CommonEngine.
let out = analyze({ code: fixture("angular-cli.server.ts") });
assert.deepEqual(out.engines, ["AngularNodeAppEngine"]);
assert.deepEqual(where(out), ["info allowedHosts"]);
assert.match(out.findings[0].text, /get 400 Bad Request.*angular\.json \(build options → security → allowedHosts\) or NG_ALLOWED_HOSTS/);
out = analyze({ code: fixture("ifuyun.server.ts") + "\n" + fixture("ifuyun.app.config.ts") });
assert.deepEqual(where(out).map(w => w.split(" ")[0]), ["warn", "info"]);
assert.match(find(out, /includeRequestsWithAuthHeaders/).text, /CDN or shared cache/);
assert.match(find(out, /cannot read/).text, /environment\.allowedHosts/);
assert.ok(!find(out, /No allowedHosts/), "hosts set from a variable are not reported as missing");
out = analyze({ code: fixture("ngx-device-detector.server.ts") });
assert.deepEqual(out.engines, ["CommonEngine"]);
assert.match(find(out, /deprecated since Angular 22/).text, /NG_ALLOWED_HOSTS overrides it there/);

// allowedHosts: "*" in the engine or angular.json, merged; host names without ports; IPv6 in brackets; wildcards accepted.
assert.equal(analyze(node("{ allowedHosts: ['example.com', '*'] }")).findings[0].level, "high");
out = analyze({ angularJson: ngJson({ allowedHosts: ["*"] }) });
assert.match(out.findings[0].text, /^allowedHosts contains "\*" \(angular\.json\)/);
assert.equal(out.findings[0].where, "app build options");
assert.deepEqual(where(analyze({ ...node("{ allowedHosts: ['example.com', '*.example.com', '[::1]', 'localhost'] }") })), []);
assert.match(find(analyze(node("{ allowedHosts: ['localhost:4000', 'https://example.com'] }")), /not host names/).text, /"localhost:4000", "https:\/\/example\.com"/);
assert.match(find(analyze(node("{ allowedHosts: ['::1'] }")), /IPv6/).text, /write "\[::1\]"/);
assert.deepEqual(where(analyze({ ...node("{}"), angularJson: ngJson({ allowedHosts: ["shop.example.com"] }) })), [], "angular.json's list counts for the engine");
assert.match(find(analyze(node("{}")), /No allowedHosts/).text, /^No allowedHosts in what is pasted:/);
assert.match(find(analyze({ code: "const a = new AngularNodeAppEngine(); // process.env['NG_ALLOWED_HOSTS']\nconst h = process.env.NG_ALLOWED_HOSTS;" }), /No allowedHosts/).text, /the code reads NG_ALLOWED_HOSTS/);
// Comments never count.
assert.deepEqual(analyze({ code: "// new CommonEngine({ allowedHosts: ['*'] })\n/* new AngularNodeAppEngine({ allowedHosts: ['*'] }) */" }).engines, []);
assert.equal(stripComments("a // b\nc /* d */ 'e // f'"), "a     \nc         'e // f'");
// Review fix (2026-11-14): a regex's quote or "//" no longer throws later strings and comments out of step (TypeScript agreed on
// 5,000 random programs); division after a name, a bracket or a postfix ++ stays code.
assert.equal(stripComments("s.replace(/\\/b\\//g, '/x') // c\nq = /[\"']/; n = a++ / 2 / b; // d"), "s.replace(/     /g, '/x')     \nq = /    /; n = a++ / 2 / b;     ");
const quoted = analyze({ code: "const quote = /[\"']/g;\n// const angularApp = new AngularNodeAppEngine({ allowedHosts: ['*'] });\nconst angularApp = new AngularNodeAppEngine({ allowedHosts: ['example.com'] });" });
assert.equal(quoted.engines.length, 1);
assert.ok(!quoted.findings.some(f => f.level === "high"), "the commented-out '*' is not read");

// trustProxyHeaders: all of them, or a list.
assert.match(find(analyze(node("{ allowedHosts: ['a.com'], trustProxyHeaders: true }")), /trustProxyHeaders: true/).text, /spoof these headers/);
assert.match(find(analyze(node("{ allowedHosts: ['a.com'], trustProxyHeaders: ['x-forwarded-host', \"x-forwarded-proto\"] }")), /trusts x-forwarded-host/).text, /x-forwarded-host, x-forwarded-proto\. Right only if/);

// Transfer cache options and the response size limit.
out = analyze({ code: "provideClientHydration(withHttpTransferCacheOptions({ includeHeaders: ['ETag', 'Authorization'], includeRequestsWithCredentials: true, includeNonCacheableRequests: true, includePostRequests: true, includeRequestsWithAuthHeaders: false }));\nprovideServerRendering({ maxResponseBodySize: 5_000_000 }, withRoutes(r));" });
assert.deepEqual(where(out), ["high line 1", "warn line 1", "warn line 1", "info line 1", "info line 2"]);
assert.match(out.findings[0].text, /includeHeaders copies Authorization/);
assert.match(find(out, /maxResponseBodySize/).text, /is 4\.8 MB, above the 1 MB default/);
assert.ok(!find(analyze({ code: "provideServerRendering({ maxResponseBodySize: 512 * 1024 })" }), /maxResponseBodySize/), "below 1 MB is not reported");
assert.match(find(analyze({ code: "provideServerRendering({ maxResponseBodySize: limit })" }), /maxResponseBodySize/).text, /is limit\. The default is 1 MB/);

// package.json: CVE-2026-27739's fixed versions, floating ranges, @nguniversal.
const pkg = deps => ({ packageJson: JSON.stringify({ dependencies: deps }) });
assert.equal(analyze(pkg({ "@angular/ssr": "21.1.3" })).findings[0].level, "high");
assert.match(analyze(pkg({ "@angular/ssr": "^20.3.10" })).findings[0].text, /allows versions before 20\.3\.17.*Check the version in the lockfile/);
assert.equal(analyze(pkg({ "@angular/ssr": "^19.2.21" })).findings.length, 0);
assert.equal(analyze(pkg({ "@angular/ssr": "~21.2.0" })).findings.length, 0);
assert.equal(analyze(pkg({ "@angular/ssr": "^22.2.0" })).findings.length, 0);
assert.match(analyze(pkg({ "@angular/ssr": "18.2.0" })).findings[0].text, /versions up to 18\.2\.21 get no fix/);
assert.match(analyze(pkg({ "@nguniversal/express-engine": "^16.2.0" })).findings[0].text, /no fix will come/);
assert.equal(analyze(pkg({ "@angular/ssr": "^22.2.0" })).findings.filter(f => /No allowedHosts/.test(f.text)).length, 0, "package.json alone says nothing about hosts");

// Refusals.
assert.throws(() => analyze({}), /Paste server\.ts/);
assert.throws(() => analyze({ angularJson: "{ nope" }), /angular\.json: not valid JSON/);
assert.throws(() => analyze({ angularJson: "{}" }), /no "projects" object/);
assert.throws(() => analyze({ packageJson: "{ nope" }), /package\.json: not valid JSON/);
assert.ok(NgSsrCheck.links().every(u => u.startsWith("https://")));
console.log("Angular SSR OK — the CLI template and two real apps, allowedHosts (engine, angular.json, \"*\", ports, IPv6), comments, trustProxyHeaders, transfer cache, response size, CVE-2026-27739 versions and refusals.");
