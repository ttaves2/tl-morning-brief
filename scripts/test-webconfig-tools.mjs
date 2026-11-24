// Checks the web.config checker. Run: node scripts/test-webconfig-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["deadlines.js", "apim-tools.js", "webconfig-tools.js"])
  new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links } = WebConfig;
const fixture = f => readFileSync(new URL(`./fixtures/webconfig/${f}`, import.meta.url), "utf8");
const NOW = Date.parse("2026-11-20T12:00:00Z");
const RADAR = [{ name: ".NET Framework 4.6.2", eol: "2027-01-12" }, { name: ".NET 10", eol: "2028-11-14" }];
const run = (xml, now = NOW, radar = RADAR) => analyze(xml, radar, now);
const web = inner => run(`<configuration><system.web>${inner}</system.web></configuration>`);
const iis = inner => run(`<configuration><system.webServer>${inner}</system.webServer></configuration>`);
const has = (r, level, re) => r.findings.some(f => f.level === level && re.test(f.text));
const levels = r => r.findings.map(f => `${f.level} ${f.where}`);

// Real Web API on .NET Framework (machine key values replaced in the fixture).
const api = run(fixture("easyhttpclient.web.config"));
assert.deepEqual(levels(api), ["high system.web/machineKey", "warn system.web/compilation", "warn system.web/customErrors", "info system.web/httpRuntime", "info system.webServer"]);
assert.ok(has(api, "high", /^Fixed validationKey and decryptionKey in the file \(values not shown\)/));
assert.ok(!JSON.stringify(api).includes("0123456789ABCDEF"), "key values never reach the output");
assert.ok(has(api, "info", /^Targets 4\.5\.1, whose runtime lost support on 12 January 2016/));
assert.ok(!has(api, "info", /X-AspNet-Version/), "enableVersionHeader=\"false\" is set");
assert.deepEqual(api.facts, [["Kind", "ASP.NET on .NET Framework"], ["Target framework", ".NET Framework 4.5.1"]]);
assert.equal(api.findings[0].line, 21);

// Real ASP.NET Core project web.config: Development ships with it.
const core = run(fixture("ifs.web.config"));
assert.deepEqual(levels(core), ["high system.webServer/aspNetCore/environmentVariables/environmentVariable", "info system.webServer"]);
assert.ok(has(core, "high", /ASPNETCORE_ENVIRONMENT=Development.*%LAUNCHER_PATH%.*this variable included\.$/));
assert.deepEqual(core.facts, [["Kind", "ASP.NET Core on IIS"], ["ASP.NET Core Module", "InProcess, %LAUNCHER_PATH%"]]);

// Written Web Forms app: every other rule, the radar's 4.6.2 date, a placeholder left alone.
const forms = run(fixture("webforms.web.config"));
assert.deepEqual(forms.findings.map(f => f.level[0]).join(""), "hh" + "w".repeat(8) + "i");
assert.ok(has(forms, "warn", /^Targets 4\.6\.2\. Servers still on the 4\.6\.2 runtime lose support on 12 January 2027, in 53 days/));
assert.ok(has(forms, "warn", /^Connection string "Orders" has a Password/));
assert.ok(!has(forms, "warn", /"Reports"/), "integrated security has no password");
assert.ok(has(forms, "warn", /^App setting "PaymentApiKey"/) && !has(forms, "warn", /SmtpPassword/), "#{…}# is filled in at deployment");
assert.ok(!JSON.stringify(forms).includes("Spring2019") && !JSON.stringify(forms).includes("demo-key"), "secret values never reach the output");
assert.ok(!has(forms, "info", /X-Powered-By/), "removed under customHeaders");

// Debug, errors, trace.
assert.equal(web('<compilation debug="false" />').findings.length, 1, "only the version-header note");
assert.ok(has(web('<compilation debug="True" />'), "warn", /^debug="true"/));
assert.ok(!has(web('<customErrors mode="RemoteOnly" />'), "warn", /mode=/));
assert.ok(has(web('<trace enabled="true" />'), "warn", /viewer is local only \(the default\)/));
assert.ok(has(web('<trace enabled="true" localOnly="false" />'), "high", /trace\.axd/));
assert.equal(web('<trace enabled="false" localOnly="false" />').findings.filter(f => /trac/i.test(f.text)).length, 0);
assert.ok(!has(run('<configuration><system.diagnostics><trace enabled="true" /></system.diagnostics></configuration>'), "warn", /Tracing/), "system.diagnostics/trace is .NET tracing, not ASP.NET's");

// Machine keys: placeholders and AutoGenerate are not fixed keys.
assert.ok(has(web('<machineKey validationKey="ABCDEF0123456789" decryptionKey="AutoGenerate,IsolateApps" />'), "high", /^Fixed validationKey in the file/));
for (const v of ["AutoGenerate,IsolateApps", "#{ValidationKey}#", "$(ValidationKey)", "__ValidationKey__", "[ValidationKey]"])
  assert.ok(!has(web(`<machineKey validationKey="${v}" decryptionKey="${v}" />`), "high", /Fixed/), v);
assert.ok(has(web('<pages enableViewStateMac="false" />'), "high", /never safe/));
assert.ok(!has(web('<pages enableViewStateMac="true" />'), "high", /never safe/));

// Forms authentication and sessions.
const f = attrs => web(`<authentication mode="Forms"><forms ${attrs} /></authentication>`);
assert.deepEqual(f('requireSSL="true" cookieless="UseCookies"').findings.filter(x => /Forms|cookieless/.test(x.text)), []);
assert.ok(has(f(""), "warn", /without requireSSL/) && has(f(""), "info", /cookieless is not set/));
assert.ok(has(f('requireSSL="true" cookieless="UseUri"'), "warn", /cookieless="UseUri"/));
const creds = fmt => web(`<authentication mode="Forms"><forms requireSSL="true" cookieless="UseCookies"><credentials ${fmt}><user name="admin" password="hunter2!" /></credentials></forms></authentication>`);
assert.ok(has(creds(""), "high", /in clear text \(passwordFormat Clear is the default\)/));
assert.ok(has(creds('passwordFormat="SHA1"'), "warn", /SHA1 hashes/));
assert.ok(!JSON.stringify(creds("")).includes("hunter2"));
assert.ok(has(web('<sessionState cookieless="true" />'), "warn", /session IDs/));
assert.ok(!has(web('<sessionState cookieless="UseCookies" />'), "warn", /session IDs/));
assert.ok(has(web('<httpCookies httpOnlyCookies="false" />'), "warn", /page scripts can read/));

// Target framework: retired, near the radar's date, far from it, unknown to the radar, no radar at all.
const target = (v, now = NOW, radar = RADAR) => run(`<configuration><system.web><httpRuntime targetFramework="${v}" enableVersionHeader="false" /></system.web></configuration>`, now, radar);
assert.ok(has(target("4.6.1"), "info", /lost support on 26 April 2022/));
assert.ok(has(target("4.0"), "info", /lost support on 12 January 2016/));
assert.ok(has(target("4.6.2", Date.parse("2026-06-01T00:00:00Z")), "info", /in 225 days/), "a year out: a note");
assert.equal(target("4.6.2", Date.parse("2025-11-01T00:00:00Z")).findings.length, 0, "over a year out: nothing yet");
assert.equal(target("4.8").findings.length, 0);
assert.equal(target("4.6.2", NOW, []).findings.length, 0, "no radar, no date claim");
assert.deepEqual(target("4.8").facts, [["Kind", "ASP.NET on .NET Framework"], ["Target framework", ".NET Framework 4.8"]]);

// ASP.NET Core Module and IIS.
const anc = (attrs, vars = "") => iis(`<aspNetCore processPath="dotnet" arguments=".\\App.dll" ${attrs}><environmentVariables>${vars}</environmentVariables></aspNetCore><httpProtocol><customHeaders><remove name="X-Powered-By" /></customHeaders></httpProtocol>`);
assert.equal(anc('stdoutLogEnabled="false"').findings.length, 0);
assert.ok(has(anc('stdoutLogEnabled="true"'), "warn", /no limit on the log's size/));
assert.ok(has(anc("", '<environmentVariable name="DOTNET_ENVIRONMENT" value="development" />'), "high", /DOTNET_ENVIRONMENT=Development/));
assert.ok(!has(anc("", '<environmentVariable name="ASPNETCORE_ENVIRONMENT" value="Development" />'), "high", /LAUNCHER_PATH/), "only the project's own file gets the publishing note");
assert.equal(anc("", '<environmentVariable name="ASPNETCORE_ENVIRONMENT" value="Production" />').findings.length, 0);
assert.ok(has(anc("", '<environmentVariable name="ASPNETCORE_DETAILEDERRORS" value="1" />'), "warn", /detailed exceptions/));
assert.ok(has(iis('<directoryBrowse enabled="true" />'), "warn", /Directory browsing/));
assert.ok(has(iis('<httpErrors errorMode="Detailed" />'), "warn", /every browser/));
assert.ok(!has(iis('<httpErrors errorMode="DetailedLocalOnly" />'), "warn", /every browser/));
assert.ok(has(iis('<httpProtocol><customHeaders><add name="X-Powered-By" value="Fancy" /></customHeaders></httpProtocol>'), "info", /^Adds an X-Powered-By/));

// Secrets: key names alone are not enough, and values are never shown.
const setting = (k, v) => run(`<configuration><appSettings><add key="${k}" value="${v}" /></appSettings></configuration>`);
assert.ok(has(setting("Stripe:SecretKey", "abcd1234efgh"), "warn", /"Stripe:SecretKey"/));
for (const [k, v] of [["TokenLifetimeMinutes", "60"], ["RequirePassword", "true"], ["ApiKeyHeader", "X-Api-Key"], ["AuthTokenUrl", "https://login.example.com/token"], ["ClientSecret", "${CLIENT_SECRET}"], ["Password", "changeme"]])
  assert.equal(setting(k, v).findings.length, 0, `${k}=${v}`);
const cs = s => run(`<configuration><connectionStrings><add name="db" connectionString="${s}" /></connectionStrings></configuration>`);
assert.ok(has(cs("Server=x;User Id=a;pwd=s3cret"), "warn", /has a pwd/));
assert.ok(has(cs("DefaultEndpointsProtocol=https;AccountName=a;AccountKey=abc123=="), "warn", /AccountKey/));
assert.equal(cs("Server=x;Password=;").findings.length + cs("Server=x;Password=#{DbPassword}#").findings.length, 0);

// Transforms: what a transform removes is not judged; nothing is assumed about the base file.
const xdt = run(`<configuration xmlns:xdt="http://schemas.microsoft.com/XML-Document-Transform"><system.web>
  <compilation xdt:Transform="RemoveAttributes(debug)" /><customErrors mode="Off" xdt:Transform="Replace" /></system.web>
  <system.webServer><directoryBrowse enabled="true" xdt:Transform="Remove" /></system.webServer></configuration>`);
assert.deepEqual(levels(xdt), ["warn system.web/customErrors"]);
assert.equal(xdt.facts[0][1], "ASP.NET on .NET Framework");
assert.ok(xdt.facts.some(([k, v]) => k === "File" && /transform/.test(v)));
assert.ok(!xdt.findings.some(f => /X-AspNet-Version/.test(f.text)), "review 2026-11-23: a transform says nothing about headers the base file sets");

// Input shapes and refusals.
assert.ok(has(run('<system.web><customErrors mode="Off" /></system.web>'), "warn", /mode="Off"/), "a pasted section");
assert.ok(has(run(String.fromCharCode(0xFEFF) + '<configuration><system.web><compilation debug="true"/></system.web></configuration>'), "warn", /debug/), "byte order mark");
assert.ok(has(run('<configuration><location path="admin"><system.web><customErrors mode="Off" /></system.web></location></configuration>'), "warn", /mode="Off"/), "inside location");
assert.equal(run("<configuration><runtime /></configuration>").findings.length, 0);
assert.throws(() => run(""), /Paste a web\.config file/);
assert.throws(() => run("<appSettings><add key='a'></appSettings>"), /Not XML this tool can read: Line 1/);
assert.throws(() => run("<project />"), /root element is <project>/);

// The page's examples are the fixtures, and the page, hub and redirect are wired.
const page = readFileSync(new URL("../public/webconfig-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  // As Python's json.dumps writes it: non-ASCII (the real file's byte order mark) as a \u escape, "</" as "<\/".
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/[\x7f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
for (const f of ["deadlines.js", "apim-tools.js", "webconfig-tools.js"]) assert.match(page, new RegExp(`${f.replace(".", "\\.")}\\?v=`));
assert.ok(links().every(u => /^https:\/\/(learn\.microsoft\.com|cheatsheetseries\.owasp\.org|www\.microsoft\.com|devblogs\.microsoft\.com)\//.test(u)));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="webconfig-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/webconfig +\/webconfig-tools +302$/m);

console.log("web.config OK — debug, errors, trace, machine keys, ViewState MAC, Forms and session cookies, target framework and the radar, ASP.NET Core Module, IIS, secrets, transforms and refusals.");
