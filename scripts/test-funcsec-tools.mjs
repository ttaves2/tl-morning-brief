// Checks the function app security settings checker. Run: node scripts/test-funcsec-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["jsonc.js", "funcsec-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze } = FuncSecurity;
const at = out => out.findings.map(f => `${f.level} ${f.where.split(" · ")[1]}`);
const find = (out, re) => out.findings.find(f => re.test(f.text));
const site = (props = {}, extra = {}) => ({ type: "Microsoft.Web/sites", name: "fn", kind: "functionapp", identity: { type: "SystemAssigned" }, properties: { httpsOnly: true, functionsRuntimeAdminIsolationEnabled: true, ...props }, ...extra });
const tpl = (...resources) => JSON.stringify({ $schema: "https://schema.management.azure.com/schemas/2019-04-01/deploymentTemplate.json#", resources });
const policies = allow => ["ftp", "scm"].map(p => ({ type: "Microsoft.Web/sites/basicPublishingCredentialsPolicies", name: `fn/${p}`, properties: { allow } }));
const CLEAN = { siteConfig: { minTlsVersion: "1.2", ftpsState: "Disabled", ipSecurityRestrictions: [{ ipAddress: "10.0.0.0/8", action: "Allow" }], scmIpSecurityRestrictionsUseMain: true } };

// A hardened template reports nothing.
assert.deepEqual(at(analyze(tpl(site(CLEAN), ...policies(false)))), []);

// Transport.
let out = analyze(tpl(site({ httpsOnly: false, siteConfig: { ...CLEAN.siteConfig, minTlsVersion: "1.1", scmMinTlsVersion: "1.0", ftpsState: "AllAllowed" } }), ...policies(false)));
assert.deepEqual(at(out), ["high httpsOnly", "high minTlsVersion", "high scmMinTlsVersion", "high ftpsState"]);
assert.match(out.findings[1].text, /no longer considered secure/);
// Review fix (2026-11-14): a version written as a JSON number (5 real templates write 1.2) is read as one; 1.0 parses to 1.
out = analyze(tpl(site({ httpsOnly: true, siteConfig: { ...CLEAN.siteConfig, minTlsVersion: 1.0, scmMinTlsVersion: 1.2 } }), ...policies(false)));
assert.deepEqual(at(out), ["high minTlsVersion"]); assert.equal(out.rows[0].minTls, "1.0");
assert.match(find(analyze(tpl(site({ httpsOnly: undefined, siteConfig: CLEAN.siteConfig }), ...policies(false))), /httpsOnly/).text, /^httpsOnly is not set \(false\)/);
assert.equal(find(analyze(tpl(site({ siteConfig: { ...CLEAN.siteConfig, ftpsState: undefined } }), ...policies(false))), /ftpsState is not set/).level, "warn");
assert.deepEqual(at(analyze(tpl(site({ httpsOnly: "true", siteConfig: { ...CLEAN.siteConfig, remoteDebuggingEnabled: "false" } }), ...policies("false")))), [], "booleans written as strings");
assert.ok(find(analyze(tpl(site({ httpsOnly: "False", siteConfig: CLEAN.siteConfig }), ...policies(false))), /^httpsOnly is false/));
assert.deepEqual(at(analyze(tpl(site({ httpsOnly: "[parameters('httpsOnly')]", siteConfig: { ...CLEAN.siteConfig, minTlsVersion: "[parameters('tls')]" } }), ...policies(false)))), [], "ARM expressions are not judged");

// Deployment credentials, debugging, admin endpoints, CORS, network, identity.
out = analyze(tpl(site({ functionsRuntimeAdminIsolationEnabled: undefined, siteConfig: { ...CLEAN.siteConfig, remoteDebuggingEnabled: true, cors: { allowedOrigins: ["https://app.example.com", "*"], supportCredentials: true } } }), ...policies(true)));
assert.deepEqual(at(out).sort(), ["info functionsRuntimeAdminIsolationEnabled", "warn basicPublishingCredentialsPolicies/ftp", "warn basicPublishingCredentialsPolicies/scm", "warn cors.allowedOrigins", "warn remoteDebuggingEnabled"].sort());
assert.match(find(out, /CORS allows/).text, /defeats the purpose of CORS.*supportCredentials is true/);
assert.ok(find(analyze(tpl(site(CLEAN))), /does not set basicPublishingCredentialsPolicies/));
assert.ok(find(analyze(tpl(site({ siteConfig: { ...CLEAN.siteConfig, ipSecurityRestrictions: [] } }), ...policies(false))), /accepts traffic from any address/));
assert.ok(!find(analyze(tpl(site({ publicNetworkAccess: "Disabled", siteConfig: { ...CLEAN.siteConfig, ipSecurityRestrictions: [] } }), ...policies(false))), /accepts traffic/));
assert.ok(find(analyze(tpl(site({ siteConfig: { ...CLEAN.siteConfig, scmIpSecurityRestrictionsUseMain: false } }), ...policies(false))), /scm \(Kudu\) site has none/));
assert.ok(find(analyze(tpl(site(CLEAN, { identity: { type: "None" } }), ...policies(false))), /No managed identity/));

// App settings: versions, worker runtime, storage keys, secrets (never shown), SAS package URLs, Key Vault references.
const settings = list => tpl(site({ siteConfig: { ...CLEAN.siteConfig, appSettings: list } }), ...policies(false));
out = analyze(settings([{ name: "FUNCTIONS_EXTENSION_VERSION", value: "~3" }, { name: "FUNCTIONS_WORKER_RUNTIME", value: "dotnet" },
  { name: "AzureWebJobsStorage", value: "[concat('DefaultEndpointsProtocol=https;AccountName=', variables('sa'), ';AccountKey=', listKeys(variables('id'), '2023-01-01').keys[0].value)]" },
  { name: "Sql", value: "Server=tcp:x;Password=Hunter2!" }, { name: "Bus", value: "@Microsoft.KeyVault(SecretUri=https://kv.vault.azure.net/secrets/bus/)" },
  { name: "WEBSITE_RUN_FROM_PACKAGE", value: "https://sa.blob.core.windows.net/p/app.zip?sv=2024&sig=abc" }]));
assert.deepEqual(at(out).sort(), ["high FUNCTIONS_EXTENSION_VERSION", "info AzureWebJobsStorage", "info WEBSITE_RUN_FROM_PACKAGE", "warn FUNCTIONS_WORKER_RUNTIME", "warn app settings"].sort());
assert.match(find(out, /holds a key/).text, /^Sql holds/);
assert.ok(!out.findings.some(f => /Hunter2|sig=abc/.test(f.text)), "secret values never appear");
assert.match(find(out, /FUNCTIONS_EXTENSION_VERSION/).text, /December 13, 2022/);

// Other input shapes: az functionapp show, az functionapp config show, az functionapp config appsettings list, nested child resources.
assert.equal(analyze(JSON.stringify({ name: "fn", kind: "functionapp,linux", httpsOnly: false, identity: null, siteConfig: { minTlsVersion: "1.2", ftpsState: "FtpsOnly" } })).rows[0].httpsOnly, "false");
assert.deepEqual(at(analyze(JSON.stringify({ name: "web", minTlsVersion: "1.0", ftpsState: "AllAllowed", remoteDebuggingEnabled: false }))), ["high minTlsVersion", "high ftpsState"]);
assert.deepEqual(at(analyze(JSON.stringify([{ name: "FUNCTIONS_EXTENSION_VERSION", value: "~4", slotSetting: false }, { name: "AzureWebJobsStorage", value: "DefaultEndpointsProtocol=https;AccountName=a;AccountKey=k==" }]))), ["info AzureWebJobsStorage"]);
out = analyze(tpl({ ...site(CLEAN), resources: [{ type: "config", name: "web", properties: { ftpsState: "AllAllowed" } }, { type: "config", name: "appsettings", properties: { FUNCTIONS_EXTENSION_VERSION: "~2" } }, ...policies(false).map(p => ({ ...p, type: "basicPublishingCredentialsPolicies", name: p.name.split("/")[1] }))] }));
assert.deepEqual(at(out).sort(), ["high FUNCTIONS_EXTENSION_VERSION", "high ftpsState"]);

// Bicep's compiled form (symbolic resource names) and a nested deployment.
assert.equal(analyze(JSON.stringify({ languageVersion: "2.0", resources: { fn: site({ httpsOnly: false, siteConfig: CLEAN.siteConfig }), ftp: policies(false)[0], scm: policies(false)[1] } })).findings[0].text.startsWith("httpsOnly is false"), true);
assert.equal(analyze(tpl({ type: "Microsoft.Resources/deployments", name: "inner", properties: { template: { resources: [site({ siteConfig: { ...CLEAN.siteConfig, minTlsVersion: "1.0" } }), ...policies(false)] } } })).findings[0].where, "fn · minTlsVersion");

// Real templates (MIT; SOURCES.md).
const fixture = f => analyze(readFileSync(new URL(`./fixtures/funcsec/${f}`, import.meta.url), "utf8"));
out = fixture("quickstart-front-door.json");
assert.equal(out.rows.length, 2);
assert.deepEqual(at(out), ["warn scmIpSecurityRestrictions", "warn scmIpSecurityRestrictions", "info basicPublishingCredentialsPolicies", "info basicPublishingCredentialsPolicies"]);
out = fixture("power-skills-helloworld.json");
assert.deepEqual(at(out), ["high FUNCTIONS_EXTENSION_VERSION", "warn ftpsState", "info basicPublishingCredentialsPolicies", "info functionsRuntimeAdminIsolationEnabled", "info access restrictions", "info identity", "info AzureWebJobsStorage"]);
assert.match(find(out, /FUNCTIONS_EXTENSION_VERSION is/).text, /is ~2:/);
out = fixture("jfk-files.json");
assert.deepEqual(at(out).filter(a => !a.startsWith("info")), ["high httpsOnly", "high FUNCTIONS_EXTENSION_VERSION", "warn ftpsState", "warn ftpsState"]);
assert.equal(out.rows.length, 2);

// Refusals.
assert.throws(() => analyze(""), /Paste an ARM template/);
assert.throws(() => analyze("param name string"), /Bicep is not read/);
assert.throws(() => analyze(tpl({ type: "Microsoft.Storage/storageAccounts", name: "sa" })), /no Microsoft\.Web\/sites resource/);
assert.throws(() => analyze("[1, 2]"), /app settings/);
assert.throws(() => analyze("{}"), /no Microsoft\.Web\/sites resource, site properties or site config/);
assert.ok(FuncSecurity.links().every(u => u.startsWith("https://learn.microsoft.com/")));
console.log("function app security OK — a hardened template, transport, deployment credentials, debugging, admin, CORS, network, identity, app settings without showing secrets, four input shapes, real templates and refusals.");
