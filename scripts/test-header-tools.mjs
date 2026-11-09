// Checks the security headers checker. Run: node scripts/test-header-tools.mjs
import { readFileSync } from "node:fs";
import vm from 'node:vm';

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
// Security headers belong to one response, not the union of a redirect/proxy chain.
const weakFinal=parse(good+"\r\n\r\nHTTP/2 200\r\nContent-Type: text/html");
ok(weakFinal.responses.length===2 && weakFinal.status==='HTTP/2 200', 'keeps both blocks, defaults to last');
ok(!weakFinal.headers.has('strict-transport-security'), 'HSTS from an earlier response is not inherited');
ok(has(check(weakFinal),'warn',/Strict-Transport-Security Missing/) && has(check(weakFinal),'warn',/Content-Security-Policy Missing/), 'last response cannot borrow earlier HSTS or CSP');
ok(has(check(weakFinal.responses[0]),'ok',/Content-Security-Policy/), 'earlier response remains independently inspectable');
const hardenedFinal=parse(leaky+'\n\n'+good);
ok(!check(hardenedFinal).some(x=>x.level==='warn'||x.level==='high'), 'earlier weak cookies and CORS do not taint the final block');
ok(!JSON.stringify(display(hardenedFinal.responses[0])).includes('abc123secret'),'earlier cookie values stay hidden too');
const tunnel=parse('HTTP/1.1 200 Connection established\r\nProxy-Authorization: Bearer hidden-proxy\r\n\r\nHTTP/1.1 103 Early Hints\r\nLink: </a.css>; rel=preload\r\n\r\n'+good);
ok(tunnel.responses.length===3 && !tunnel.headers.has('link') && !tunnel.headers.has('proxy-authorization'), 'CONNECT and interim blocks stay separate');
const body=parse('HTTP/1.1 200 OK\nContent-Type: text/html\n\nStrict-Transport-Security: max-age=63072000\nX-Frame-Options: DENY');
ok(body.bodyLines===2 && !body.headers.has('strict-transport-security'),'header-looking body lines are ignored');
ok(has(check(body),'warn',/Framing/),'body cannot supply framing protection');
const emptyFinal=parse(good+'\n\nHTTP/2 204\n\n');
ok(emptyFinal.headers.size===0 && emptyFinal.responses.length===2,'empty final header section does not reuse previous headers');
ok(parse('HTTP/2 204').headers.size===0,'a status-only response has an empty header section');
const bare=parse('X-One: a\n\nX-Two: b');
ok(bare.responses.length===1 && bare.headers.size===2 && bare.status===null,'bare lists remain supported');
const folded=parse('HTTP/1.1 301 Redirect\nX-Old: old\nHTTP/2 200\nX-New: one\n two\nSet-Cookie: a=1\nSet-Cookie: b=2');
ok(folded.headers.get('x-new')[0]==='one two' && folded.headers.get('set-cookie').length===2 && !folded.headers.has('x-old'),'folding and duplicates stay local to their response');
rejects("", /Paste the response headers/, "empty");
rejects("just some text", /No headers found/, "no headers");
rejects("A: " + "x".repeat(40000), /limit/, "oversized");

// Exercise the real page's default selection, switching and stale-result clearing.
const html=readFileSync('public/header-tools.html','utf8');
const node=()=>({value:'',textContent:'',dataset:{},hidden:false,children:[],
  append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},
  addEventListener(name,handler){this['on'+name]=handler;}});
const elements=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],node()]));
const ctx=vm.createContext({HeaderTools:window.HeaderTools,document:{getElementById:id=>elements[id],createElement:node,querySelectorAll:()=>[]}});
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
elements.hdrinput.value=good+'\n\nHTTP/2 200\nContent-Type: text/html';
elements.hdrform.onsubmit({preventDefault(){}});
ok(elements.hdrresponse.value==='1' && !elements.hdrresponsepanel.hidden,'page selects last response and shows selector');
ok(/Response 2 of 2 \(last pasted\)/.test(elements.hdrresult.textContent),'page labels last pasted response');
ok(elements.hdrlist.children.length===2 && elements.hdrlist.children[0].textContent==='Content-Type','display only contains the selected block');
elements.hdrresponse.value='0';elements.hdrresponse.onchange();
ok(/Response 1 of 2/.test(elements.hdrresult.textContent) && /0 to check/.test(elements.hdrresult.textContent),'switching shows the independently hardened response');
elements.hdrinput.oninput();
ok(elements.hdrresponsepanel.hidden && !elements.hdrfindings.children.length && !elements.hdrlist.children.length,'an edit removes stale response options and findings');
elements.hdrinput.value='not headers';elements.hdrform.onsubmit({preventDefault(){}});
ok(elements.hdrresponsepanel.hidden && elements.hdrresult.dataset.error==='true','parse failure leaves no old selector');

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("security headers OK — OWASP header and cookie rules, CSP, HSTS, CORS, leaks, secrets hidden");
