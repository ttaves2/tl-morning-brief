// Checks the CORS explainer. Run: node scripts/test-cors-tools.mjs
// The verdicts were also compared with Chromium 156 on 6,000 random requests (see devlog, 2026-12-17).
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
const read = f => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");
for (const f of ["header-tools.js", "cors-tools.js"]) new Function(read(f))();
const { analyze, unsafeReason, links } = CorsTools;
const PAGE = "https://app.contoso.com";
const run = (o = {}) => analyze({ origin: PAGE, url: "https://api.contoso.com/x?a=1#frag", method: "GET", ...o });
const blockedBy = o => { const r = run(o); assert.equal(r.verdict, "blocked"); return r.steps.filter(s => s.level === "high").map(s => `${s.where}: ${s.text}`).join("\n"); };
const ok = h => `HTTP/1.1 200 OK\n${h}`, pre = (h, s = 204) => `HTTP/1.1 ${s} X\nAccess-Control-Allow-Origin: ${PAGE}\n${h}`;

// Safelist: what does and does not cause a preflight.
for (const [n, v] of [["Accept", "application/json, text/plain, */*"], ["Content-Type", "text/plain;charset=utf-8"], ["Accept-Language", "en-US,en;q=0.9"], ["Range", "bytes=0-5"], ["Range", "bytes=5-"]])
  assert.equal(unsafeReason(n, v), null, `${n}: ${v}`);
for (const [n, v] of [["Content-Type", "application/json"], ["Content-Type", 'text/plain; a="b"'], ["Accept", "a(b"], ["Accept", "a".repeat(129)], ["Accept-Language", "en_US"], ["Range", "bytes=-5"], ["Range", "bytes=9-5"], ["Authorization", "x"]])
  assert.ok(unsafeReason(n, v), `${n}: ${v}`);

// The preflight as the browser writes it: unsafe names only, lower-case, sorted, no spaces; no fragment.
const put = run({ method: "put", headers: "X-B: 1\nAuthorization: Bearer s3cret\nContent-Type: application/json\nAccept: */*\nCookie: a=b" });
assert.equal(put.options, "OPTIONS /x?a=1 HTTP/1.1\nHost: api.contoso.com\nOrigin: https://app.contoso.com\nAccess-Control-Request-Method: PUT\nAccess-Control-Request-Headers: authorization,content-type,x-b");
assert.equal(put.policy, 'policy.WithOrigins("https://app.contoso.com")\n      .WithMethods("PUT")\n      .WithHeaders("authorization", "content-type", "x-b");');
assert.equal(put.verdict, "incomplete");
assert.ok(put.steps.some(s => /cannot set Cookie/.test(s.text)));
assert.ok(!JSON.stringify(put).includes("s3cret"), "header values are never shown");
assert.equal(run({ url: "https://api.contoso.com/it's", method: "PUT" }).curl.split(" -H")[0], "curl -i -X OPTIONS 'https://api.contoso.com/it'\\''s'");

// The CORS check.
assert.equal(run({ response: ok("Access-Control-Allow-Origin: *") }).verdict, "allowed");
assert.match(blockedBy({ response: ok("X: 1") }), /no Access-Control-Allow-Origin/);
assert.match(blockedBy({ credentials: true, response: ok("Access-Control-Allow-Origin: *\nAccess-Control-Allow-Credentials: true") }), /never matches a request with credentials/);
assert.match(blockedBy({ response: ok(`Access-Control-Allow-Origin: ${PAGE}/`) }), /trailing slash/);
assert.match(blockedBy({ response: ok(`Access-Control-Allow-Origin: ${PAGE}\nAccess-Control-Allow-Origin: ${PAGE}`) }), /more than one value/);
assert.match(blockedBy({ response: ok("Access-Control-Allow-Origin: https://*.contoso.com") }), /wildcard inside an origin/);
assert.match(blockedBy({ response: ok("Access-Control-Allow-Origin: http://app.contoso.com") }), /scheme or port differs/);
assert.match(blockedBy({ credentials: true, response: ok(`Access-Control-Allow-Origin: ${PAGE}\nAccess-Control-Allow-Credentials: True`) }), /exact lower-case/);
assert.match(blockedBy({ response: "HTTP/1.1 500 X\nServer: x" }), /status is 500.*fix that error first/);

// The preflight.
const json = { method: "PUT", headers: "Content-Type: application/json" };
assert.match(blockedBy({ ...json, preflight: pre("", 401) }), /before authentication.*before UseAuthorization/);
assert.match(blockedBy({ ...json, preflight: pre("", 307) }), /UseHttpsRedirection/);
assert.match(blockedBy({ ...json, preflight: pre("Access-Control-Allow-Headers: content-type") }), /header is missing, and PUT needs it/);
assert.match(blockedBy({ ...json, preflight: pre("Access-Control-Allow-Methods: PUT") }), /content-type is not allowed: the header is missing/);
assert.match(blockedBy({ ...json, credentials: true, preflight: pre("Access-Control-Allow-Credentials: true\nAccess-Control-Allow-Methods: *\nAccess-Control-Allow-Headers: *") }), /With credentials, \* is an ordinary name[^]*With credentials, \* is an ordinary name/);
assert.match(blockedBy({ method: "patch", preflight: pre("Access-Control-Allow-Methods: PATCH") }), /case-sensitive/);
const full = pre("Access-Control-Allow-Methods: PUT\nAccess-Control-Allow-Headers: Content-Type");
assert.equal(run({ ...json, preflight: full, response: ok(`Access-Control-Allow-Origin: ${PAGE}`) }).verdict, "allowed");
assert.match(blockedBy({ ...json, preflight: full, response: ok("X: 1") }), /preflight passing is not enough/);
// A POST needs no Allow-Methods. A wildcard covers Authorization in practice, with a warning.
const bearer = run({ method: "POST", headers: "Authorization: x", preflight: pre("Access-Control-Allow-Headers: *"), response: ok("Access-Control-Allow-Origin: *") });
assert.equal(bearer.verdict, "allowed");
assert.ok(bearer.steps.some(s => s.level === "warn" && /never covers Authorization/.test(s.text)));

// Before CORS, redirects, and what the script can read.
assert.equal(run({ url: `${PAGE}:443/y` }).verdict, "same-origin");
assert.match(blockedBy({ url: "http://api.contoso.com/" }), /Mixed content/);
assert.equal(run({ url: "http://localhost:5000/" }).verdict, "incomplete");
assert.equal(run({ response: `HTTP/1.1 302 Found\nLocation: https://login.example/\nAccess-Control-Allow-Origin: *` }).verdict, "incomplete");
const hidden = (c, e) => run({ credentials: c, response: ok(`Access-Control-Allow-Origin: ${PAGE}\nAccess-Control-Allow-Credentials: true\nX-Total-Count: 4\nETag: "a"\nContent-Type: a/b\n${e}`) }).steps.find(s => /Expose/.test(s.where))?.text.match(/headers: ([^.]*)\./)[1];
assert.equal(hidden(false, "Access-Control-Expose-Headers: *"), undefined);
assert.equal(hidden(true, "Access-Control-Expose-Headers: *"), "x-total-count, etag");
assert.equal(hidden(true, "Access-Control-Expose-Headers: X-Total-Count"), "etag");

for (const [o, re] of [[{ origin: "app" }, /with its scheme/], [{ url: "/x" }, /full URL/], [{ url: "https://u:p@h/" }, /user name/], [{ method: "TRACE" }, /refuse TRACE/], [{ headers: "nope" }, /line 1/]])
  assert.throws(() => run(o), re);

// Wiring.
assert.ok(links().every(u => u.startsWith("https://")));
assert.match(read("tools.html"), /href="cors-tools\.html"/);
assert.match(read("_redirects"), /^\/cors +\/cors-tools +302$/m);

console.log("CORS explainer OK — safelist, the preflight sent, origin, credentials, methods, headers, status, wildcards, exposed headers, redirects and mixed content.");
