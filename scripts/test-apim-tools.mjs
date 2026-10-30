// Checks the API Management policy explainer. Run: node scripts/test-apim-tools.mjs
// Fake secrets are assembled from pieces, like the redactor's test, so no scanner stops this file.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["redact-tools.js", "apim-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { parse, analyze, LIMIT } = window.ApimPolicy;
const j = (...parts) => parts.join("");
const wrap = (inbound, rest = "<backend><base /></backend><outbound><base /></outbound><on-error><base /></on-error>") =>
  `<policies>\n<inbound>\n<base />\n${inbound}\n</inbound>\n${rest}\n</policies>`;
const where = (r, w) => r.findings.filter(f => f.where === w);
const levels = r => r.findings.map(f => `${f.level}:${f.where}`);

// Learn's own example: unescaped quotes inside a condition attribute, base after choose, http backends.
const learn = `<policies>
    <inbound>
        <choose>
            <when condition="@(context.Request.Url.Query.GetValueOrDefault("version") == "2013-05")">
                <set-backend-service base-url="http://contoso.com/api/8.2/" />
            </when>
            <when condition="@(context.Request.Url.Query.GetValueOrDefault("version") == "2014-03")">
                <set-backend-service base-url="http://contoso.com/api/9.1/" />
            </when>
        </choose>
        <base />
    </inbound>
    <outbound>
        <base />
    </outbound>
</policies>`;
const r1 = analyze(learn, "api");
assert.deepEqual(r1.sections.map(s => s.name), ["inbound", "outbound"]);
assert.equal(r1.sections[0].items[0].branches.length, 2);
assert.match(r1.sections[0].items[0].branches[0].label, /^when @\(context\.Request\.Url\.Query\.GetValueOrDefault\("version"\) == "2013-05"\)$/);
assert.deepEqual(where(r1, "set-backend-service").map(f => [f.level, f.line]), [["warn", 5], ["warn", 8]]);
assert.ok(where(r1, "inbound").some(f => f.level === "info" && /base comes after choose/.test(f.text)), "base not first is noted");
assert.ok(!r1.findings.some(f => /No <base \/>/.test(f.text)), "both sections inherit");

// Expressions are skipped as units: generics, verbatim strings with "" and ), char literals, comments.
const tricky = wrap(`<set-variable name="v" value="@(@"a "")"" b" + ')' + "\\")")" />
<set-body>@{
  // don't stop at this ) or this "
  var b = context.Request.Body.As<JObject>(preserveContent: true);
  return b.ToString();
}</set-body>`);
const r2 = analyze(tricky);
assert.deepEqual(r2.sections[0].items.map(s => s.name), ["base", "set-variable", "set-body"]);
assert.deepEqual(r2.findings, [], "preserveContent: true is fine, and an expression is not a secret");
const consumed = analyze(wrap(`<set-variable name="b" value="@(context.Request.Body.As<string>())" />\n<set-body>@(context.Response.Body.AsFormUrlEncodedContent(false).ToQueryString())</set-body>`));
assert.deepEqual(where(consumed, "expression").map(f => f.line), [4, 5]);

// Parse errors say where.
assert.throws(() => parse("<policies><inbound></policies>"), /Line 1: <\/policies> closes <inbound>/);
assert.throws(() => parse("<policies>\n<inbound>\n"), /Line 2: <inbound> is never closed/);
assert.throws(() => parse("<policies><inbound><set-header name=x /></inbound></policies>"), /not quoted/);
assert.throws(() => parse("<policies><value>a < b</value></policies>"), /does not start a tag/);
assert.throws(() => parse("hello <policies/>"), /text outside the root/);
assert.throws(() => parse("<policies/><policies/>"), /second root/);
assert.throws(() => parse('<policies><x>@(a("b")</x></policies>'), /never closes/);
assert.throws(() => analyze("<inbound/>"), /root is <inbound>/);
assert.throws(() => parse("<a/>" + " ".repeat(LIMIT)), /under 200,000/);
assert.equal(parse("<?xml version=\"1.0\"?>\n<!-- c -->\n<policies><![CDATA[x<y]]></policies>").root.text, "x<y");

// base: missing at a narrower scope, pointless at global.
const noBase = "<policies><inbound><rate-limit calls=\"5\" renewal-period=\"60\" /></inbound><backend><forward-request timeout=\"20\" /></backend></policies>";
assert.deepEqual(levels(analyze(noBase, "operation")), ["warn:inbound", "warn:backend"]);
assert.match(analyze(noBase, "product").findings[0].text, /from global, workspace scopes do not run here/);
assert.deepEqual(levels(analyze(noBase, "global")), []);
assert.deepEqual(levels(analyze(wrap(""), "global")).filter(l => l === "info:inbound").length, 1);
assert.throws(() => analyze(noBase, "tenant"), /Unknown scope/);

// Backend holds one policy; forward-request wants a timeout.
const back = analyze(wrap("", "<backend><base /><forward-request /></backend>"));
assert.deepEqual(levels(back), ["high:backend", "info:forward-request"]);

// CORS: wildcard, order, twice, wrong section.
const cors = analyze(wrap(`<rate-limit calls="1" renewal-period="1" />
<cors allow-credentials="true"><allowed-origins><origin>*</origin></allowed-origins><allowed-headers><header>*</header></allowed-headers></cors>
<cors><allowed-origins><origin>https://a.example</origin></allowed-origins><allowed-headers><header>x</header></allowed-headers></cors>`,
  "<outbound><base /><cors><allowed-origins><origin>https://b.example</origin></allowed-origins><allowed-headers><header>y</header></allowed-headers></cors></outbound>"));
assert.deepEqual(where(cors, "cors").map(f => f.level), ["high", "high", "warn", "warn"]);
assert.ok(where(cors, "cors").some(f => /allowed-origins, allowed-headers/.test(f.text)));
assert.ok(where(cors, "cors").some(f => /rate-limit runs before it/.test(f.text)));

// validate-jwt and client certificates.
const jwt = analyze(wrap(`<validate-jwt header-name="X-Token" require-scheme="Bearer" require-expiration-time="false" require-signed-tokens="False">
  <issuer-signing-keys><key>${j("c2VjcmV0", "LWtleQ==")}</key><key>{{jwt-signing-key}}</key><key certificate-id="rsa" /></issuer-signing-keys>
</validate-jwt>
<validate-client-certificate validate-trust="false" validate-revocation="true" />`));
assert.deepEqual(where(jwt, "validate-jwt").map(f => f.level), ["high", "high", "high", "warn", "warn"]);
assert.equal(where(jwt, "validate-jwt").filter(f => /key is written/.test(f.text)).length, 1, "only the literal key");
assert.match(where(jwt, "validate-client-certificate")[0].text, /^validate-trust turned off/);
const goodJwt = analyze(wrap(`<validate-jwt header-name="Authorization" require-scheme="Bearer"><openid-config url="https://login.microsoftonline.com/x/v2.0/.well-known/openid-configuration" /><audiences><audience>api://orders</audience></audiences></validate-jwt>`));
assert.deepEqual(goodJwt.findings, []);

// Secrets: headers (also inside send-request), URL keys, Basic passwords; named values and expressions pass.
const key = j("0f1e2d3c", "4b5a6978");
const sec = analyze(wrap(`<send-request mode="new" response-variable-name="r" timeout="20">
  <set-url>https://idp.example/introspect</set-url><set-method>POST</set-method>
  <set-header name="Authorization" exists-action="override"><value>basic ${j("dXNlcm5h", "bWU6cGFzc3dvcmQ=")}</value></set-header>
</send-request>
<set-header name="x-api-key" exists-action="override"><value>{{orders-key}}</value></set-header>
<set-header name="Ocp-Apim-Subscription-Key" exists-action="delete" />
<set-header name="x-functions-key" exists-action="override"><value>@(context.Variables.GetValueOrDefault<string>("k"))</value></set-header>
<set-query-parameter name="code" exists-action="override"><value>{{fn-code}}</value></set-query-parameter>
<authentication-basic username="svc" password="${j("Hun", "ter2!")}" />
<authentication-basic username="svc" password="{{svc-password}}" />
<validate-jwt token-value="@(context.Request.Headers.GetValueOrDefault("X-Token", ""))"><audiences><audience>a</audience></audiences></validate-jwt>
<set-header name="Ocp-Apim-Subscription-Key" exists-action="override"><value>${key}</value></set-header>`));
assert.deepEqual(where(sec, "set-header").map(f => f.line), [6, 15]);
assert.deepEqual(where(sec, "set-query-parameter").map(f => f.level), ["warn"]);
assert.deepEqual(where(sec, "secret").map(f => [f.line, f.text.split(" written")[0]]), [[12, "Secret value"]]);
const basic = sec.sections[0].items.find(s => s.name === "authentication-basic");
assert.deepEqual(basic.attrs, ['username="svc"', 'password="[REDACTED Secret value #1]"'], "a password is never shown");
assert.deepEqual(sec.named, ["orders-key", "fn-code", "svc-password"]);

// Fragments, containers, unknown names and other notes.
const frag = analyze(`<fragment>
  <ip-filter action="forbid"><address>10.0.0.1</address></ip-filter>
  <retry condition="@(context.Response.StatusCode >= 500)" count="3" interval="1"><forward-request timeout="10" /></retry>
  <include-fragment fragment-id="cors-defaults" />
  <mock-response status-code="200" />
  <rate-limt calls="5" />
</fragment>`);
assert.equal(frag.kind, "fragment");
assert.deepEqual(frag.sections[0].items[1].items.map(s => s.name), ["forward-request"]);
assert.deepEqual(levels(frag), ["info:ip-filter", "info:include-fragment", "info:mock-response", "info:rate-limt"]);
assert.equal(frag.sections[0].items[4].known, false);
assert.deepEqual(levels(analyze("<fragment><cors><allowed-origins><origin>https://a.example</origin></allowed-origins><allowed-headers><header>x</header></allowed-headers></cors></fragment>")), [],
  "a CORS fragment is not out of place: it runs wherever it is included");

// npm run links checks the reference pages the tool builds; every one is a Learn page, without anchors.
const built = window.ApimPolicy.links();
assert.ok(built.length > 70 && built.every(u => u.startsWith(window.ApimPolicy.LEARN) && !u.includes("#")), "links() lists the Learn pages");

// The page loads both scripts, the hub lists it, and it has a short address.
const html = readFileSync(new URL("../public/apim-tools.html", import.meta.url), "utf8");
assert.match(html, /redact-tools\.js\?v=[^"]+"><\/script>\s*<script src="apim-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="apim-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/apim +\/apim-tools +302$/m);

console.log("APIM policies OK — tolerant parsing of expressions, base inheritance by scope, backend and CORS rules, validate-jwt and certificates, secrets and named values, fragments.");
