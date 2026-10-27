// Checks the security headers checker. Run: node scripts/test-header-tools.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/header-tools.js", import.meta.url), "utf8"))();
const { parse, check, display } = globalThis.window.HeaderTools;

let failed = 0;
const ok = (cond, label, got) => { if (!cond) { failed++; console.error(`FAIL ${label}${got === undefined ? "" : ": " + JSON.stringify(got)}`); } };
const rejects = (input, re, label) => {
  try { parse(input); failed++; console.error(`FAIL ${label}: accepted`); }
  catch (e) { if (!re.test(e.message)) { failed++; console.error(`FAIL ${label}: "${e.message}"`); } }
};
const run = text => check(parse(text));
const has = (findings, level, re) => findings.some(f => f.level === level && re.test(`${f.header} ${f.text}`));

// A typical IIS / ASP.NET response that leaks its stack and sets a weak session cookie.
const leaky = `HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Server: Microsoft-IIS/10.0
X-Powered-By: ASP.NET
X-AspNet-Version: 4.0.30319
X-AspNetMvc-Version: 5.2
X-XSS-Protection: 1; mode=block
Set-Cookie: ASP.NET_SessionId=abc123secret; path=/
Access-Control-Allow-Origin: *
Access-Control-Allow-Credentials: true`;
let f = run(leaky);
ok(has(f, "warn", /Server .*reveals a version/), "versioned Server header");
ok(has(f, "warn", /X-Powered-By/), "X-Powered-By");
ok(has(f, "warn", /X-AspNet-Version.*enableVersionHeader/), "X-AspNet-Version with the web.config fix");
ok(has(f, "warn", /X-AspNetMvc-Version.*DisableMvcResponseHeader/), "X-AspNetMvc-Version with the fix");
ok(has(f, "warn", /X-XSS-Protection/), "X-XSS-Protection other than 0");
ok(has(f, "warn", /ASP\.NET_SessionId.*no Secure.*no HttpOnly.*no SameSite/), "weak session cookie");
ok(has(f, "high", /CORS .*refuse/), "wildcard origin with credentials");
ok(has(f, "warn", /Strict-Transport-Security Missing/), "missing HSTS");
ok(has(f, "warn", /Content-Security-Policy Missing/), "missing CSP");
ok(has(f, "warn", /Framing/), "can be framed");
ok(has(f, "warn", /X-Content-Type-Options Missing/), "missing nosniff");
ok(!JSON.stringify(f).includes("abc123secret"), "a cookie value never appears in findings");
ok(!JSON.stringify(display(parse(leaky))).includes("abc123secret"), "nor in the header list");

// A hardened response: no warnings or risks.
const good = `HTTP/2 200
strict-transport-security: max-age=63072000; includeSubDomains
content-security-policy: default-src 'self'; script-src 'self' 'nonce-r4nd0m'; frame-ancestors 'none'
x-content-type-options: nosniff
referrer-policy: strict-origin-when-cross-origin
set-cookie: __Host-session=v; Path=/; Secure; HttpOnly; SameSite=Strict
permissions-policy: geolocation=()
cross-origin-opener-policy: same-origin
cross-origin-resource-policy: same-site`;
f = run(good);
ok(!f.some(x => x.level === "warn" || x.level === "high"), "hardened response has no warnings", f.filter(x => x.level !== "ok" && x.level !== "info"));
ok(has(f, "ok", /__Host-session.*SameSite=strict/), "good cookie reported ok");

// CSP details.
ok(has(run("Content-Security-Policy: script-src 'self' 'unsafe-inline'"), "warn", /unsafe-inline/), "unsafe-inline without nonce");
ok(!has(run("Content-Security-Policy: script-src 'self' 'unsafe-inline' 'nonce-x'"), "warn", /unsafe-inline/), "unsafe-inline is ignored when a nonce is present");
ok(has(run("Content-Security-Policy: default-src *"), "warn", /any host/), "wildcard script source via default-src");
ok(has(run("Content-Security-Policy: img-src 'self'"), "warn", /neither script-src nor default-src/), "no script restriction");
ok(has(run("Content-Security-Policy-Report-Only: default-src 'self'"), "warn", /blocks nothing/), "report-only blocks nothing");
ok(has(run("X-Frame-Options: sameorigin"), "ok", /SAMEORIGIN/), "X-Frame-Options is case-insensitive");

// HSTS details.
ok(has(run("Strict-Transport-Security: max-age=86400"), "warn", /1 days/), "short max-age");
ok(has(run("Strict-Transport-Security: includeSubDomains"), "warn", /no valid max-age/), "missing max-age");

// Cookies.
ok(has(run("Set-Cookie: a=1; Secure; HttpOnly; SameSite=None"), "ok", /"a"/), "SameSite=None with Secure is allowed");
ok(has(run("Set-Cookie: a=1; HttpOnly; SameSite=None"), "high", /SameSite=None without Secure/), "SameSite=None without Secure");
ok(has(run("Set-Cookie: __Host-x=1; Secure; HttpOnly; SameSite=Lax; Path=/app"), "high", /__Host-/), "__Host- with the wrong Path");
ok(has(run("Set-Cookie: s=1; Secure; HttpOnly; SameSite=Lax; Domain=example.com"), "warn", /Domain/), "Domain widens the cookie");
ok(run("Set-Cookie: a=1; Secure\nSet-Cookie: b=2; Secure").filter(x => x.header === "Set-Cookie").length === 2, "every cookie is checked");

// CORS.
ok(has(run("Access-Control-Allow-Origin: null"), "high", /null/), "null origin");
ok(has(run("Access-Control-Allow-Origin: https://app.example"), "info", /Vary: Origin/), "specific origin without Vary");
ok(!has(run("Access-Control-Allow-Origin: https://app.example\nVary: Accept-Encoding, Origin"), "info", /Vary: Origin/), "Vary: Origin present");

// Parsing.
const p = parse("HTTP/1.1 301 Moved\r\nLocation: /x\r\nX-Long: a\r\n  b\r\nnot a header line\r\n");
ok(p.status === "HTTP/1.1 301 Moved" && p.headers.get("x-long")[0] === "a b" && p.skipped === 1, "status line, folding, skipped lines", p);
ok(display(parse("Authorization: Bearer xyz")).every(([, v]) => !v.includes("xyz")), "Authorization is hidden");
rejects("", /Paste the response headers/, "empty");
rejects("just some text", /No headers found/, "no headers");
rejects("A: " + "x".repeat(40000), /limit/, "oversized");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("security headers OK — OWASP header and cookie rules, CSP, HSTS, CORS, leaks, secrets hidden");
