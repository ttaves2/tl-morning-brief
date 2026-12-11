// Checks the storage account security checker. Run: node scripts/test-storage-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["jsonc.js", "storage-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links } = StorageAccounts;
const fixture = f => readFileSync(new URL(`./fixtures/storage/${f}`, import.meta.url), "utf8");
const run = v => analyze(typeof v === "string" ? v : JSON.stringify(v));
const has = (r, level, re) => r.findings.some(f => f.level === level && re.test(f.where + " " + f.text));
const wheres = r => r.findings.map(f => `${f.level} ${f.where.replace(/^.* · /, "")}`);

// az storage account show: every account-level rule, with az's own property names.
const show = run(fixture("az-storage-account-show.json"));
assert.deepEqual(wheres(show), ["high allowBlobPublicAccess", "high enableHttpsTrafficOnly", "warn minimumTlsVersion", "warn allowSharedKeyAccess",
  "warn allowCrossTenantReplication", "info sasPolicy", "info networkRuleSet"]);
assert.ok(has(show, "warn", /minimumTlsVersion is TLS1_0\. Learn: Azure Storage now supports TLS 1\.2 and 1\.3 only/));
assert.ok(has(show, "warn", /allowSharedKeyAccess is not set, which Azure treats as allowed/));
assert.deepEqual(show.rows, [{ name: "ordersexports", https: "false", tls: "TLS1_0", sharedKey: "not set (allowed)", anonymous: "true", network: "any network" }]);

// An older account where nothing was ever set: az shows null, which Learn's audit counts as not disallowing anonymous access.
const unset = run({ name: "legacy", primaryEndpoints: {}, allowBlobPublicAccess: null, minimumTlsVersion: null, enableHttpsTrafficOnly: null, allowSharedKeyAccess: null });
assert.ok(has(unset, "warn", /allowBlobPublicAccess is not set \(null\)/));
assert.deepEqual(unset.rows, [{ name: "legacy", https: "not set", tls: "not set", sharedKey: "not set (allowed)", anonymous: "not set", network: "any network" }]);
// Absent from a template is a new account's default, which is off: no finding.
assert.ok(!run({ type: "Microsoft.Storage/storageAccounts", name: "n", properties: { minimumTlsVersion: "TLS1_2" } }).findings.some(f => /allowBlobPublicAccess/.test(f.where)));

// Real templates: a well-configured Flex Consumption account, and Logic Apps' with a container asking for anonymous access.
const flex = run(fixture("flex-consumption.azuredeploy.json"));
assert.deepEqual(wheres(flex), ["info publicNetworkAccess", "info blobServices.deleteRetentionPolicy", "info blobServices.containerDeleteRetentionPolicy"]);
assert.equal(flex.rows[0].sharedKey, "false");
const logic = run(fixture("logicapps.connectors-template.json"));
assert.deepEqual(wheres(logic), ["warn allowSharedKeyAccess", "info containers/blobs", "info sasPolicy", "info networkAcls"]);
assert.ok(has(logic, "info", /Container "blobs" asks for anonymous container access; while the account disallows anonymous access \(the default\) it has no effect/));

// Building blocks.
const acct = (props, extra = {}) => ({ type: "Microsoft.Storage/storageAccounts", name: "st", kind: "StorageV2", properties: props, ...extra });
const strict = { allowSharedKeyAccess: false, publicNetworkAccess: "Disabled", minimumTlsVersion: "TLS1_2", supportsHttpsTrafficOnly: true, allowBlobPublicAccess: false };
assert.deepEqual(run(acct(strict)).findings, [], "a locked-down account has nothing to report");
assert.deepEqual(run({ resources: [acct(strict)] }).findings, [], "the same as a template");
assert.deepEqual(run({ resources: { st: acct(strict) } }).findings, [], "languageVersion 2.0 symbolic resources");
assert.deepEqual(run(acct({ ...strict, publicNetworkAccess: undefined, networkAcls: { defaultAction: "Deny" } })).findings, [], "default action Deny is restricted");

// Defaults and expressions.
assert.ok(has(run(acct({ ...strict, allowSharedKeyAccess: undefined })), "warn", /not set, which Azure treats as allowed/));
assert.equal(run(acct({ ...strict, allowSharedKeyAccess: true, sasPolicy: { sasExpirationPeriod: "1.00:00:00", expirationAction: "Log" } })).findings.filter(f => /sasPolicy/.test(f.where)).length, 0, "an expiration policy is there");
assert.equal(run(acct({ ...strict, supportsHttpsTrafficOnly: undefined, allowBlobPublicAccess: undefined, minimumTlsVersion: undefined })).findings.length, 0, "secure defaults are not reported");
assert.equal(run(acct({ ...strict, allowBlobPublicAccess: "[parameters('anon')]", allowSharedKeyAccess: "[parameters('keys')]", publicNetworkAccess: "[parameters('pna')]" })).findings.length, 0, "expressions are not judged");
assert.ok(has(run(acct({ ...strict, minimumTlsVersion: "TLS1_1" })), "warn", /TLS1_1/));
assert.ok(has(run(acct({ ...strict, allowCrossTenantReplication: "true" })), "warn", /other Microsoft Entra tenants/), "a string true counts");

// Containers and the blob service, attached to their account.
const tpl = (anon, access, blobProps) => ({ resources: [acct({ ...strict, allowBlobPublicAccess: anon }),
  { type: "Microsoft.Storage/storageAccounts/blobServices", name: "st/default", properties: blobProps || { deleteRetentionPolicy: { enabled: true, days: 7 }, containerDeleteRetentionPolicy: { enabled: true, days: 7 } } },
  { type: "Microsoft.Storage/storageAccounts/blobServices/containers", name: "[concat(parameters('n'), '/default/reports')]", properties: { publicAccess: access } }] });
assert.ok(has(run(tpl(true, "Container")), "high", /Container "reports" allows anonymous listing and reading/));
assert.ok(has(run(tpl(false, "Blob")), "info", /has no effect/));
assert.deepEqual(run(tpl(false, "None")).findings, []);
assert.ok(has(run(tpl(false, "None", { deleteRetentionPolicy: { enabled: false } })), "info", /Blob soft delete is not turned on here, so/));
assert.ok(has(run(tpl(false, "None", {})), "info", /\(the property is absent\)/));
// Two accounts: children go to the one their literal name starts with.
const two = run({ resources: [acct(strict, { name: "a" }), acct(strict, { name: "b" }),
  { type: "Microsoft.Storage/storageAccounts/blobServices/containers", name: "b/default/pub", properties: { publicAccess: "Blob" } }] });
assert.deepEqual(two.findings.map(f => f.where), ["b · containers/pub"]);

// Lists and refusals.
assert.equal(run([{ ...strict, name: "x", primaryEndpoints: {} }, { ...strict, name: "y", primaryEndpoints: {} }]).rows.length, 2, "az storage account list");
assert.throws(() => run({ resources: [{ type: "Microsoft.Web/sites", name: "s" }] }), /no Microsoft\.Storage\/storageAccounts/);
assert.throws(() => run({ hello: 1 }), /No storage account found/);
assert.throws(() => analyze("param x string"), /Not JSON.*az bicep build/);

// Wiring.
const page = readFileSync(new URL("../public/storage-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/[\x7f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
assert.ok(links().every(u => u.startsWith("https://learn.microsoft.com/en-us/azure/storage/")));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="storage-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/storage +\/storage-tools +302$/m);

console.log("Storage accounts OK — anonymous access and containers, HTTPS, TLS, Shared Key and SAS policy, cross-tenant replication, network, soft delete, defaults, expressions, templates and az output.");
