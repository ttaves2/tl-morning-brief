// Checks the appsettings.json converter. Run: node scripts/test-appsettings-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["redact-tools.js", "jsonc.js", "appsettings-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { flatten, analyze, FORMATS, links, LIMIT } = window.AppSettings;
const at = (r, key) => r.findings.filter(f => f.where === key).map(f => f.level);

// Flattening as JsonConfigurationFileParser does: comments, trailing commas, raw numbers, arrays, empty containers.
const flat = flatten(`{
  // a comment, "with quotes"
  "Logging": { "LogLevel": { "Default": "Information", "Microsoft.Hosting.Lifetime": "Warning", }, },
  /* block
     comment */ "Retry": { "Count": 3, "Delay": 2.50, "Enabled": true, "Url": "https://x.example/a//b" },
  "Hosts": [ "a", { "Name": "b" } ],
  "Empty": {}, "None": [], "Nothing": null, "Esc": "tab\\tquote\\"",
}`);
assert.deepEqual(flat.map(e => [e.key, e.value, e.line]), [
  ["Logging:LogLevel:Default", "Information", 3], ["Logging:LogLevel:Microsoft.Hosting.Lifetime", "Warning", 3],
  ["Retry:Count", "3", 5], ["Retry:Delay", "2.50", 5], ["Retry:Enabled", "true", 5], ["Retry:Url", "https://x.example/a//b", 5],
  ["Hosts:0", "a", 6], ["Hosts:1:Name", "b", 6], ["Empty", null, 7], ["None", "", 7], ["Nothing", null, 7], ["Esc", "tab\tquote\"", 7]
]);
assert.throws(() => flatten("[1]"), /Top-level JSON element must be an object/);
assert.throws(() => flatten("{ \"a\": }"), /Not valid JSON/);
assert.throws(() => flatten("{ /* open"), /never closed/);
assert.throws(() => flatten(" ".repeat(LIMIT + 1)), /under 500,000/);
assert.equal(flatten("﻿{\"a\":1}")[0].key, "a", "a byte-order mark is skipped");

// A clean file: names, values and no findings beyond the notes it earns.
const clean = analyze(`{ "Logging": { "LogLevel": { "Default": "Warning" } }, "AzureAd": { "TenantId": "contoso.onmicrosoft.com", "ClientId": "00000000-0000-0000-0000-000000000000" },
  "Storage": { "AccountKey": "@Microsoft.KeyVault(SecretUri=https://v.vault.azure.net/secrets/k/)" } }`);
assert.deepEqual(clean.findings, []);
assert.deepEqual(clean.settings.map(s => s.name), ["Logging__LogLevel__Default", "AzureAd__TenantId", "AzureAd__ClientId", "Storage__AccountKey"]);

// Findings.
const r = analyze(`{
  "Logging": { "LogLevel": { "Microsoft.AspNetCore": "Warning" } },
  "Feature-Flags": { "Beta": true },
  "Odd__Key": "x",
  "ConnectionStrings": { "Db": "Server=tcp:s.database.windows.net;Database=d;User ID=app;Password=Sup3rSecret!;" },
  "OpenAI": { "ApiKey": "sk-proj-${"A".repeat(24)}" },
  "Hosts": ["a", "b"],
  "Cache": null,
  "connectionstrings": { "db": "dup" }
}`);
assert.deepEqual(at(r, "Logging:LogLevel:Microsoft.AspNetCore"), ["warn"], "a period: Linux reads a different key");
assert.deepEqual(at(r, "Feature-Flags:Beta"), ["high"], "a hyphen: App Service refuses the name");
assert.deepEqual(at(r, "Odd__Key"), ["warn"], "__ in a key reads back as a colon");
assert.deepEqual(at(r, "ConnectionStrings:Db"), ["high"], "a password in a connection string");
assert.deepEqual(at(r, "OpenAI:ApiKey"), ["high"]);
assert.deepEqual(at(r, "arrays"), ["info"]);
assert.deepEqual(at(r, "Cache"), ["info"]);
assert.deepEqual(at(r, "ConnectionStrings"), ["info"]);
assert.deepEqual(at(r, "connectionstrings:db"), ["high"], "keys are compared without case: .NET refuses the file");
assert.match(r.findings.find(f => f.where === "connectionstrings:db").text, /line 5/);
assert.ok(!r.settings.some(s => s.key === "connectionstrings:db"), "the duplicate is not written");
assert.ok(!r.settings.some(s => s.key === "Feature-Flags:Beta"), "nor a name App Service refuses");
assert.equal(r.settings.length, 6);
assert.ok(r.findings.every((f, k, a) => !k || "hwi".indexOf(a[k - 1].level[0]) <= "hwi".indexOf(f.level[0])), "most severe first");

// Formats: every one escapes for its target, and leaves out names App Service refuses.
const tricky = analyze(`{ "A": { "B": "it's a \\\\ \${x}\\nline" }, "Bad-Name": "1", "Dot.Name": "2" }`).settings;
assert.deepEqual(JSON.parse(FORMATS.appservice.write(tricky)), [{ name: "A__B", value: "it's a \\ ${x}\nline", slotSetting: false }, { name: "Dot.Name", value: "2", slotSetting: false }]);
assert.equal(FORMATS.bicep.write(tricky), "appSettings: [\n  {\n    name: 'A__B'\n    value: 'it\\'s a \\\\ \\${x}\\nline'\n  }\n  {\n    name: 'Dot.Name'\n    value: '2'\n  }\n]");
assert.equal(FORMATS.bash.write(tricky), "export A__B='it'\\''s a \\ ${x}\nline'\n# bash cannot export Dot.Name (a period in the name); run: env 'Dot.Name=…' dotnet run");
assert.equal(FORMATS.powershell.write(tricky), "${env:A__B} = 'it''s a \\ ${x}\nline'\n${env:Dot.Name} = '2'");

// Wiring.
assert.ok(links().length >= 4 && links().every(u => u.startsWith("https://") && !u.includes("#")));
assert.match(readFileSync(new URL("../public/appsettings-tools.html", import.meta.url), "utf8"), /appsettings-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="appsettings-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/appsettings +\/appsettings-tools +302$/m);

console.log("App settings OK — .NET's flattening (comments, trailing commas, raw numbers, empty containers), names, periods, duplicates, secrets and four escaped formats.");
