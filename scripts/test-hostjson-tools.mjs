// Checks the Azure Functions host.json checker. Run: node scripts/test-hostjson-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["jsonc.js", "appsettings-tools.js", "hostjson-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { parseTimeSpan, bundleRange, analyze, links, PLANS } = window.HostJson;
const what = out => out.findings.map(f => `${f.level}:${f.what}`);
const has = (out, level, re) => out.findings.some(f => f.level === level && re.test(f.text));

// functionTimeout as .NET's TimeSpan.Parse reads it (each value tried in PowerShell): Learn's [d.]hh:mm:ss plus the
// other forms, which come back with `form`. -1 is unbounded.
assert.deepEqual(parseTimeSpan("00:05:00"), { seconds: 300 });
assert.deepEqual(parseTimeSpan("1.00:00:00"), { seconds: 86400 });
assert.deepEqual(parseTimeSpan("23:59:59"), { seconds: 86399 });
assert.deepEqual(parseTimeSpan("00:00:30.5"), { seconds: 30 });
assert.deepEqual(parseTimeSpan(" 00:05:00 "), { seconds: 300 });
assert.ok(parseTimeSpan("-1").unbounded);
assert.deepEqual(parseTimeSpan("24:00:00"), { seconds: 24 * 86400, form: "d:hh:mm" }, "TimeSpan.Parse: 24.00:00:00");
assert.deepEqual(parseTimeSpan("100:00:00"), { seconds: 100 * 86400, form: "d:hh:mm" });
assert.deepEqual(parseTimeSpan("00:05"), { seconds: 300, form: "hh:mm" });
assert.deepEqual(parseTimeSpan("1.2:3"), { seconds: 86400 + 7380, form: "hh:mm" });
assert.deepEqual(parseTimeSpan("10"), { seconds: 10 * 86400, form: "days" });
assert.deepEqual(parseTimeSpan("2:03:04:05"), { seconds: 2 * 86400 + 3 * 3600 + 4 * 60 + 5, form: "d:hh:mm:ss" });
for (const bad of ["24:30:00", "24:00", "23:75", "00:61:00", "1.24:00:00", "0:0:0:0:0", "10m"]) assert.ok(parseTimeSpan(bad).error, `${bad}: OverflowException or FormatException in .NET`);

// Bundle ranges in NuGet interval notation: the highest major the host can take.
assert.deepEqual(bundleRange("[4.0.0, 5.0.0)"), { low: 4, high: 4, exact: false });
assert.deepEqual(bundleRange("[4.*, 5.0.0)"), { low: 4, high: 4, exact: false });
assert.deepEqual(bundleRange("[3.3.0, 4.0.0)"), { low: 3, high: 3, exact: false });
assert.deepEqual(bundleRange("[3.*, 5.0.0)"), { low: 3, high: 4, exact: false }, "the host takes the highest the range allows");
assert.deepEqual(bundleRange("[4.0.0, 4.20.0]"), { low: 4, high: 4, exact: false });
assert.deepEqual(bundleRange("[4.16.0]"), { low: 4, high: 4, exact: true });
assert.equal(bundleRange("4.0.0").high, Infinity, "a bare version is a minimum");
assert.equal(bundleRange("[4.0.0, )").high, Infinity);
assert.equal(bundleRange("4.x"), null);
assert.equal(bundleRange("[5.0.0, 4.0.0)"), null);

// The new-project template: clean apart from notes.
const template = `{ "version": "2.0", "logging": { "applicationInsights": { "samplingSettings": { "isEnabled": true, "excludedTypes": "Request" } } },
  "extensionBundle": { "id": "Microsoft.Azure.Functions.ExtensionBundle", "version": "[4.*, 5.0.0)" } }`;
let out = analyze(template, "flex");
assert.ok(out.findings.every(f => f.level === "info"), what(out).join(", "));
assert.deepEqual(out.summary, ["schema 2.0", "timeout 30 minutes (the Flex Consumption default)", "bundle up to 4.x", "sampling on (20/s per host)"]);
assert.ok(has(out, "info", /230 seconds/), "a 30-minute default is over the HTTP limit");
assert.ok(!out.findings.some(f => f.what === "samplingSettings"), "requests are excluded from sampling");
assert.deepEqual(out.settings.find(s => s.key === "extensionBundle:version"), { key: "extensionBundle:version", value: "[4.*, 5.0.0)", name: "AzureFunctionsJobHost__extensionBundle__version" });
assert.equal(out.settings.find(s => s.key.endsWith("excludedTypes")).name, "AzureFunctionsJobHost__logging__applicationInsights__samplingSettings__excludedTypes");

// Consumption: a 30-minute timeout, file logging always, bundle 3.x.
out = analyze(`{ "version": "2.0", // nightly
  "functionTimeout": "00:30:00", "logging": { "fileLoggingMode": "always" },
  "extensionBundle": { "id": "Microsoft.Azure.Functions.ExtensionBundle", "version": "[3.3.0, 4.0.0)" } }`, "consumption");
assert.equal(out.findings[0].level, "high");
assert.match(out.findings[0].text, /over the Consumption \(legacy\) plan's maximum of 10 minutes/);
assert.ok(has(out, "warn", /bundle 3\.x, which is deprecated/));
assert.ok(has(out, "warn", /cold start and throughput/));
assert.ok(has(out, "info", /retiring on 30 September 2028/));
assert.ok(has(out, "info", /requests are sampled/), "sampling is on by default and Request is not excluded");
// The same file with no plan chosen: a Check, not a Risk.
out = analyze(`{ "version": "2.0", "functionTimeout": "00:30:00" }`);
assert.ok(has(out, "warn", /over the Consumption plan's maximum of 10 minutes/));
assert.ok(!out.findings.some(f => f.level === "high"));
assert.ok(analyze(`{ "version": "2.0", "functionTimeout": "00:10:00" }`, "consumption").findings.every(f => f.level !== "high"), "10 minutes is the maximum, allowed");
assert.equal(analyze(`{ "version": "2.0", "functionTimeout": "-1" }`, "consumption").findings[0].level, "high");
assert.ok(has(analyze(`{ "version": "2.0", "functionTimeout": "-1" }`, "dedicated"), "warn", /Always On/));
assert.ok(has(analyze(`{ "version": "2.0", "functionTimeout": "02:00:00" }`, "premium"), "info", /60 minutes' grace/));
assert.ok(!has(analyze(`{ "version": "2.0", "functionTimeout": "00:03:00" }`, "flex"), "info", /230 seconds/), "three minutes fits inside the HTTP limit");
out = analyze(`{ "version": "2.0", "functionTimeout": "00:05" }`, "consumption");
assert.ok(!out.findings.some(f => f.level === "high"), "hh:mm parses in .NET: five minutes, not an error");
assert.ok(has(out, "info", /reads "00:05" as 5 minutes \(hh:mm\)/));
out = analyze(`{ "version": "2.0", "functionTimeout": "10" }`, "consumption");
assert.ok(has(out, "warn", /"10" is 10 days/) && has(out, "high", /over the Consumption \(legacy\) plan's maximum/));

// Carried over from 1.x: no version, 24:00:00, top-level bindings, functions list, retry. Keys without case.
out = analyze(`{ "functionTimeout": "24:00:00", "HTTP": { "routePrefix": "api" }, "queues": {}, "functions": ["ProcessOrders"],
  "retry": { "strategy": "fixedDelay" }, "watchDirectories": ["Shared"], "loging": {} }`, "premium");
assert.deepEqual(what(out).filter(w => !w.startsWith("info")), ["high:version", "high:functionTimeout", "warn:retry", "warn:HTTP, queues", "warn:functions"]);
assert.ok(has(out, "high", /reads "24:00:00" as 24 days, not hours/));
assert.ok(has(out, "warn", /inside "extensions"/));
assert.ok(has(out, "info", /loging is not on Learn's host.json reference/), "a misspelt key is a note; watchDirectories is known");
assert.ok(has(out, "warn", /AzureWebJobs\.<name>\.Disabled/));

// Bundles: open range, preview, exact pin, unknown id, invalid range, none.
const bundle = (id, version) => analyze(JSON.stringify({ version: "2.0", extensionBundle: { id, version } }), "flex");
assert.ok(has(bundle("Microsoft.Azure.Functions.ExtensionBundle", "[4.0.0, )"), "warn", /no upper bound/));
assert.ok(has(bundle("Microsoft.Azure.Functions.ExtensionBundle.Preview", "[4.29.0]"), "warn", /preview bundle/));
assert.ok(!has(bundle("Microsoft.Azure.Functions.ExtensionBundle.Preview", "[4.29.0]"), "info", /exact bundle version gets no fixes/), "pinning is what Learn asks for with the preview bundle");
assert.ok(has(bundle("Microsoft.Azure.Functions.ExtensionBundle", "[4.16.0]"), "info", /exact bundle version gets no fixes/));
assert.ok(has(bundle("Microsoft.Azure.Functions.ExtensionBundle", "[4.0.0, 4.30.0)"), "info", /custom range/));
assert.ok(has(bundle("Contoso.Bundle", "[4.0.0, 5.0.0)"), "warn", /not a bundle id Learn lists/));
assert.equal(bundle("Microsoft.Azure.Functions.ExtensionBundle", "4.x").findings[0].level, "high");
assert.ok(analyze(`{ "version": "2.0" }`, "flex").summary.includes("no extension bundle"));

// Logging details.
out = analyze(`{ "version": "2.0", "logging": { "applicationInsights": { "samplingSettings": { "isEnabled": false },
  "dependencyTrackingOptions": { "enableSqlCommandTextInstrumentation": true } } }, "managedDependency": { "enabled": true }, "telemetryMode": "OpenTelemetry" }`, "flex");
assert.ok(out.summary.includes("sampling off"));
assert.ok(has(out, "warn", /full text of SQL commands/));
assert.ok(has(out, "info", /only for PowerShell/));
assert.ok(has(out, "info", /OpenTelemetry output is in preview/));

// Refusals.
assert.throws(() => analyze("   "), /Paste a host.json/);
assert.throws(() => analyze("{ nope"), /Not valid JSON/);
assert.throws(() => analyze("[]"), /must be a JSON object/);
assert.equal(analyze(`{ "version": "1.0" }`).findings[0].level, "high");
assert.equal(Object.keys(PLANS).length, 5);

// Wiring.
assert.equal(links().length, 4);
assert.match(readFileSync(new URL("../public/hostjson-tools.html", import.meta.url), "utf8"), /hostjson-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="hostjson-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/hostjson +\/hostjson-tools +302$/m);

console.log("host.json checker OK — timeouts per plan, bundle ranges and support state, 1.x leftovers, logging and override names.");
