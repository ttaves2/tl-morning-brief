// Checks the project checker. Run: node scripts/test-project-tools.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
for (const f of ["deadlines.js", "project-tools.js"])
  new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { scan, angularMajor } = globalThis.window.ProjectTools;

let failed = 0;
const ok = (cond, label, got) => { if (!cond) { failed++; console.error(`FAIL ${label}${got === undefined ? "" : ": " + JSON.stringify(got)}`); } };
const rejects = (input, re, label) => {
  try { scan(input, runtimes, now); failed++; console.error(`FAIL ${label}: accepted`); }
  catch (e) { if (!re.test(e.message)) { failed++; console.error(`FAIL ${label}: "${e.message}"`); } }
};
const find = (r, re) => r.findings.find(f => re.test(`${f.subject} ${f.text}`));
const level = (r, re) => find(r, re)?.level;

// Fixed rows and a fixed day, so the test does not depend on when it runs or on today's radar.
const now = Date.parse("2026-10-27T08:00:00Z");
const row = (stack, name, eol) => ({ stack, name, eol, url: `https://example.org/${encodeURIComponent(name)}` });
const runtimes = [
  row("dotnet", ".NET 10", "2028-11-14"), row("dotnet", ".NET 9", "2026-11-10"), row("dotnet", ".NET 8", "2026-11-10"),
  row("angular", "Angular 22", "2028-06-30"), row("angular", "Angular 21", "2027-06-30"), row("angular", "Angular 20", "2026-11-28"),
  row("azure", "Functions .NET in-process", "2026-11-10"), row("azure", "Service Bus legacy SDKs + SBMP", "2026-09-30"),
  row("azure", "Front Door (classic)", "2027-03-31")
];

// An in-process Functions app on .NET 8 that still uses the old Service Bus SDK.
const functionsApp = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <AzureFunctionsVersion>v4</AzureFunctionsVersion>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.NET.Sdk.Functions" Version="4.5.0" />
    <PackageReference Version="5.2.0" Include="Microsoft.Azure.ServiceBus" />
  </ItemGroup>
</Project>`;
let r = scan(functionsApp, runtimes, now);
ok(level(r, /net8\.0/) === "warn" && /in 14 days/.test(find(r, /net8\.0/).text), "net8.0 ends in 14 days", find(r, /net8\.0/));
ok(level(r, /in-process.*Microsoft\.NET\.Sdk\.Functions/) === "warn", "in-process Functions flagged by its package");
ok(/isolated worker/.test(find(r, /in-process/).text), "in-process names the isolated worker fix");
ok(level(r, /Service Bus SDK \(Microsoft\.Azure\.ServiceBus\)/) === "high", "retired Service Bus SDK is high, attribute order irrelevant");
ok(/Azure\.Messaging\.ServiceBus/.test(find(r, /Service Bus/).text), "Service Bus names its replacement");
ok(r.findings[0].level === "high", "most serious first", r.findings.map(f => f.level));
ok(find(r, /net8\.0/).url === runtimes[2].url, "finding links its radar row");
ok(find(r, /net8\.0/).guide === undefined, "no guide on the row, none on the finding");
{
  const guided = runtimes.map(x => ({ ...x, guide: `https://example.org/move/${encodeURIComponent(x.name)}` }));
  const g = scan(functionsApp, guided, now);
  ok(find(g, /net8\.0/).guide === guided[2].guide, "a TFM finding carries its row's migration guide");
  ok(find(g, /in-process/).guide === guided[6].guide, "a retirement finding carries its row's migration guide");
}

// Multi-targeting, OS-specific TFMs, .NET Core, .NET Framework, netstandard, a preview and a property.
r = scan(`<TargetFrameworks>net10.0;net9.0-windows;netcoreapp3.1;net48;netstandard2.0;net11.0;$(LibTargets)</TargetFrameworks>`, runtimes, now);
ok(level(r, /net10\.0/) === "ok", "net10.0 supported");
ok(level(r, /net9\.0-windows/) === "warn", "OS suffix stripped");
ok(level(r, /netcoreapp3\.1/) === "high" && !/\.NET 3\b/.test(find(r, /netcoreapp/).text), "netcoreapp out of support, no '.NET 3'");
ok(level(r, /net48/) === "info" && /Windows/.test(find(r, /net48/).text), ".NET Framework is info, not a date");
ok(level(r, /netstandard2\.0/) === "info", "netstandard is a contract");
ok(level(r, /net11\.0/) === "info" && /preview or release candidate/.test(find(r, /net11\.0/).text), "newer than radar is a preview");
ok(r.read.some(([k, v]) => k === "Not resolved" && v.includes("$(LibTargets)")), "property references reported, not guessed");
r = scan("<TargetFramework>net6.0</TargetFramework>", runtimes, now);
ok(level(r, /net6\.0/) === "high" && /\.NET 10 is current/.test(find(r, /net6/).text), "net6.0 older than the radar");

// Central package management and packages.config.
r = scan(`<Project><ItemGroup><PackageVersion Include="WindowsAzure.ServiceBus" Version="7.0.1" /></ItemGroup></Project>`, runtimes, now);
ok(/SBMP/.test(find(r, /WindowsAzure\.ServiceBus/)?.text), "WindowsAzure.ServiceBus explains SBMP");
r = scan(`<?xml version="1.0"?><packages><package id="windowsazure.servicebus" version="6.0.0" targetFramework="net48" /></packages>`, runtimes, now);
ok(level(r, /windowsazure\.servicebus/) === "high", "packages.config, NuGet ids case-insensitive");
r = scan(`<PackageReference Include="Azure.Messaging.ServiceBus" Version="7.18.0" />`, runtimes, now);
ok(r.findings.length === 0 && r.found.includes("NuGet packages"), "the modern SDK is not flagged", r.findings);

// Infrastructure: Front Door classic in Bicep and Terraform, not Standard/Premium or their WAF.
r = scan(`resource fd 'Microsoft.Network/frontDoors@2021-06-01' = {`, runtimes, now);
ok(level(r, /Front Door \(classic\)/) === "warn" && /Retires 2027-03-31/.test(find(r, /classic/).text), "classic retirement is warn, never OK");
r = scan(`resource "azurerm_frontdoor" "main" {`, runtimes, now);
ok(level(r, /azurerm_frontdoor/) === "warn", "Terraform classic resource");
rejects(`resource "azurerm_cdn_frontdoor_profile" "p" {}\nresource waf 'Microsoft.Network/FrontDoorWebApplicationFirewallPolicies@2022-05-01'`, /No target frameworks/, "Standard/Premium and WAF policies are not classic");

// package.json and global.json.
r = scan(JSON.stringify({ dependencies: { "@angular/core": "^20.3.0" } }), runtimes, now);
ok(level(r, /@angular\/core/) === "warn" && /Angular 20/.test(find(r, /angular/).text), "Angular 20 ends in a month");
r = scan(JSON.stringify({ devDependencies: { "@angular/core": "~19.2.1" } }), runtimes, now);
ok(level(r, /@angular\/core/) === "high", "Angular 19 older than the radar");
r = scan(JSON.stringify({ dependencies: { "@angular/core": ">=19 <23" } }), runtimes, now);
ok(level(r, /@angular\/core/) === "info", "a range is not guessed");
r = scan(JSON.stringify({ sdk: { version: "9.0.306", rollForward: "latestFeature" } }), runtimes, now);
ok(level(r, /SDK 9\.0\.306/) === "warn", "global.json SDK major");
ok(angularMajor("22.2.3") === 22 && angularMajor("v21.x") === 21 && angularMajor("latest") === null && angularMajor("20 || 21") === null, "angularMajor");

// Without its radar row a retirement still reports, rather than going quiet.
r = scan(functionsApp, runtimes.filter(x => !/Service Bus/.test(x.name)), now);
ok(level(r, /Service Bus/) === "high", "dropped radar row still flags");

// Pasted text is data: it comes back in fields the page renders with textContent.
r = scan(JSON.stringify({ dependencies: { "@angular/core": "<img src=x onerror=alert(1)>" } }), runtimes, now);
ok(level(r, /@angular\/core/) === "info", "markup in a version is just an unreadable version");

rejects("", /Paste a project file/, "empty");
rejects("hello world", /No target frameworks/, "nothing recognised");
rejects("x".repeat(200001), /limit/, "oversized");

if (failed) { console.error(`${failed} project checker test(s) failed`); process.exit(1); }
console.log("project checker OK — frameworks, packages, Angular, global.json, Front Door classic, ordering");
