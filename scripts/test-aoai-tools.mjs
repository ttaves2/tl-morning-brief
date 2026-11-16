// Checks the Azure OpenAI deployments page and scripts/models.mjs. Run: node scripts/test-aoai-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { build } from "./models.mjs";

globalThis.window = globalThis;
new Function(readFileSync(new URL("../public/deadlines.js", import.meta.url), "utf8"))();
new Function(readFileSync(new URL("../public/aoai-tools.js", import.meta.url), "utf8"))();
const { analyze, links, read } = AoaiDeployments;
const fixture = f => readFileSync(new URL(`./fixtures/aoai/${f}`, import.meta.url), "utf8");

// scripts/models.mjs on the Learn page (trimmed, fetched 15 November 2026): every row, footnotes attached, changes refused.
const SCHEDULE = build(fixture("learn-schedule.html"), "2026-11-15T06:00:00Z");
assert.equal(SCHEDULE.models.length, 80);
assert.equal(SCHEDULE.pageUpdated, "2026-09-23T17:11:00Z");
assert.deepEqual(SCHEDULE.models.find(m => m.model === "o3"), { model: "o3", version: "2025-04-16", lifecycle: "Deprecated", retires: "2026-11-19", replacement: "gpt-5.6-sol", note: "" });
const g4o = SCHEDULE.models.find(m => m.model === "gpt-4o" && m.version === "2024-05-13");
assert.equal(g4o.retires, "2027-01-14", "the footnote marker is not part of the date");
assert.equal(g4o.replacement, "gpt-5.1 (2025-11-13)");
assert.match(g4o.note, /^All active customer-facing base-model inference offers for gpt-4o version 2024-05-13 .*Regional Standard deployments retired on March 31, 2026/);
assert.equal(SCHEDULE.models.filter(m => m.note).length, 5);
assert.equal(SCHEDULE.models.find(m => m.model === "codex-mini").replacement, "", "an em dash means none");
assert.throws(() => build("<html></html>", "x"), /no Azure OpenAI section/);
const html = fixture("learn-schedule.html");
assert.throws(() => build(html.replace("<table>", "<h3>Another provider</h3><table>"), "x"), /Missing Azure OpenAI table/);
assert.throws(() => build(html.replace("<td>codex-mini</td>", "<td></td>"), "x"), /Incomplete Azure OpenAI schedule row/);
assert.throws(() => build(html.replace("<p><sup>2</sup>", "<p><sup>9</sup>"), "x"), /Incomplete Azure OpenAI schedule row/);
assert.throws(() => build(fixture("learn-schedule.html").replace("<th>Lifecycle</th>", "<th>Stage</th>"), "x"), /Unexpected columns/);

const TODAY = new Date("2026-11-15T00:00:00Z");
const run = text => analyze(text, SCHEDULE, TODAY);
const at = out => out.findings.map(f => `${f.level} ${f.where}`);
const bicep = (props, sku = "GlobalStandard", account = "    disableLocalAuth: true\n    customSubDomainName: 'contoso'\n    publicNetworkAccess: 'Disabled'") => [
  "resource account 'Microsoft.CognitiveServices/accounts@2024-10-01' = {", "  name: 'contoso'", "  kind: 'OpenAI'", "  properties: {", account, "  }", "}",
  "resource chat 'Microsoft.CognitiveServices/accounts/deployments@2024-10-01' = {", "  parent: account", "  name: 'chat'", `  sku: { name: '${sku}', capacity: 10 }`,
  "  properties: {", ...props, "  }", "}"].join("\n");
const model = (name, version) => [`    model: { format: 'OpenAI', name: '${name}', version: '${version}' }`];

// A locked-down account and a current model: nothing to report.
let out = run(bicep(model("gpt-5.6-sol", "2026-07-09")));
assert.deepEqual(at(out), []);
assert.deepEqual(out.deployments.map(d => [d.deployment, d.model, d.version, d.sku, d.upgrade, d.status]),
  [["chat", "gpt-5.6-sol", "2026-07-09", "GlobalStandard", "not set (OnceCurrentVersionExpired)", "GA, retires 11 January 2028"]]);

// Retirement: retired, NoAutoUpgrade, provisioned, and the auto-upgrading options by distance.
assert.match(run(bicep(model("gpt-5-chat", "2025-10-03"))).findings[0].text, /^gpt-5-chat 2025-10-03 retired on 13 May 2026\. .* Microsoft names gpt-chat-latest as the replacement\./);
out = run(bicep([...model("o3", "2025-04-16"), "    versionUpgradeOption: 'NoAutoUpgrade'"]));
assert.deepEqual(at(out), ["high line 15 · chat"]);
assert.match(out.findings[0].text, /retires on 19 November 2026, in 4 days\. This deployment is NoAutoUpgrade: "Once the retirement date is reached the model deployment stops working\."/);
out = run(bicep(model("gpt-4o", "2024-11-20"), "ProvisionedManaged"));
assert.deepEqual(at(out), ["high line 15 · chat"]);
assert.match(out.findings[0].text, /provisioned deployment \(ProvisionedManaged\).*Learn: April 14, 2027 applies/);
assert.equal(run(bicep(model("text-embedding-3-large", "1"), "DataZoneProvisionedManaged")).findings[0].level, "info", "more than a year away");
assert.equal(run(bicep(model("gpt-4o", "2024-05-13"))).findings[0].level, "warn", "60 days, upgrades at retirement");
const regional = run(bicep(model("gpt-4o", "2024-05-13"), "Standard"));
assert.match(regional.deployments[0].status, /Regional Standard retirement note/);
assert.match(regional.findings[0].text, /Regional Standard deployments retired on March 31, 2026/);
assert.equal(run(bicep(model("gpt-4.1", "2025-04-14"))).findings[0].level, "info", "150 days");
assert.match(run(bicep([...model("gpt-4.1", "2025-04-14"), "    versionUpgradeOption: 'OnceNewDefaultVersionAvailable'"])).findings[0].text, /follows the default version/);
assert.deepEqual(at(run(bicep(model("gpt-5.6-luna", "2026-07-09")))), [], "over a year away and upgrades itself");
const expiring = model("o3", "2025-04-16");
for (const text of [
  bicep(expiring, "GlobalBatch"),
  bicep(expiring).replace("'GlobalStandard'", "deploymentSku"),
  bicep([...expiring, "    versionUpgradeOption: upgradePolicy"]),
  bicep([...expiring, "    versionUpgradeOption: 'UnknownOption'"])
]) assert.match(run(text).findings[0].text, /Check the deployed type and upgrade policy/);
assert.match(run(bicep([...expiring, "    versionUpgradeOption: null"])).findings[0].text, /moves to the default version/);
for (const [stamp, expected] of [
  ["2026-11-18T23:59:59Z", /in 1 day\./], ["2026-11-19T23:59:59Z", /today\./], ["2026-11-20T00:00:00Z", /retired on/]
]) assert.match(analyze(bicep(expiring), SCHEDULE, new Date(stamp)).findings[0].text, expected);
assert.match(run(bicep([...model("gpt-5.4", "2026-03-05"), "    versionUpgradeOption: 'NoAutoUpgrade'"], "GlobalProvisionedManaged")).findings.map(f => f.text).join(" "), /versionUpgradeOption has no effect here/);
// Learn lists gpt-realtime-mini 2025-10-06 twice (2027-04-06 and 2026-09-21): the earlier date counts.
assert.match(run(bicep(model("gpt-realtime-mini", "2025-10-06"))).findings[0].text, /retired on 21 September 2026/);
// Not on the schedule: an old Azure OpenAI model, an unknown version, another provider's model, an expression.
assert.match(run(bicep(model("gpt-35-turbo", "0613"))).findings[0].text, /not in the Azure OpenAI table .*If it is an older Azure OpenAI model, it has been retired/);
assert.match(run(bicep(model("gpt-4o", "2099-01-01"))).findings[0].text, /lists 2024-05-13, 2024-08-06, 2024-11-20/);
assert.deepEqual(at(run(bicep(["    model: { format: 'Meta', name: 'Llama-4', version: '1' }"]))), []);
assert.deepEqual(at(run(bicep(["    model: { format: 'Meta', name: 'o3', version: '2025-04-16' }"]))), []);
assert.equal(run(bicep(["    model: { format: 'OpenAI', name: 'o3', version: modelVersion }"])).deployments[0].status, "version is an expression");
assert.equal(run(bicep(["    model: deployment.model"])).deployments.length, 0, "a model given as an expression is not a model block");
assert.equal(run(bicep(["    model: { format: 'OpenAI', name: modelName, version: modelVersion }"])).deployments[0].status, "model is an expression");

// Account: keys, custom subdomain, network. Defaults count; expressions are not judged; commented-out settings are not settings.
const tagged = run(JSON.stringify({ type: "Microsoft.CognitiveServices/accounts", kind: "OpenAI",
  tags: { publicNetworkAccess: "Disabled", customSubDomainName: "placeholder" },
  properties: { disableLocalAuth: true, publicNetworkAccess: "Enabled" } }));
assert.ok(tagged.findings.some(f => f.text.includes("no custom subdomain")));
assert.ok(tagged.findings.some(f => f.text.includes("Reachable from any network")));
assert.deepEqual(at(run(bicep(model("gpt-5.6-sol", "2026-07-09"), "GlobalStandard", "    customSubDomainName: 'contoso'"))), ["warn line 1 · contoso", "info line 1 · contoso"]);
assert.match(run(bicep(model("gpt-5.6-sol", "2026-07-09"), "GlobalStandard", "    disableLocalAuth: true\n    publicNetworkAccess: 'Disabled'")).findings[0].text, /no custom subdomain/);
assert.deepEqual(at(run(bicep(model("gpt-5.6-sol", "2026-07-09"), "GlobalStandard", "    disableLocalAuth: disableKeys\n    customSubDomainName: name\n    networkAcls: { defaultAction: 'Deny' }"))), []);
assert.deepEqual(at(run(bicep(model("gpt-5.6-sol", "2026-07-09"), "GlobalStandard", "    // disableLocalAuth: true\n    customSubDomainName: 'c'\n    publicNetworkAccess: 'Disabled'"))), ["warn line 1 · contoso"]);
assert.match(run(bicep(model("gpt-5.6-sol", "2026-07-09"), "GlobalStandard", "    versionUpgradeOption: 'NoAutoUpgrade' | 'OnceCurrentVersionExpired'\n    disableLocalAuth: true\n    customSubDomainName: 'c'\n    publicNetworkAccess: 'Disabled'")).deployments[0].upgrade, /^not set/);

// Every input shape: the four real examples (scripts/fixtures/aoai/SOURCES.md), plus az output and an azd deployments array.
out = run(fixture("openaiworkshop.openai.bicep"));
assert.deepEqual(out.deployments.map(d => `${d.deployment} ${d.status}`), ["gpt-5-chat retired 13 May 2026", "text-embedding-ada-002 GA, retires 9 February 2028"]);
assert.deepEqual(at(out), ["high line 14 · gpt-5-chat", "warn line 40 · account", "info line 40 · account"]);
out = run(fixture("finagentsk.macae-dev.bicep"));
assert.deepEqual(at(out), ["high line 42 · gpt-4o", "warn line 24 · account", "info line 24 · account"]);
out = run(fixture("copilot-studio-lab.main.tf"));
assert.deepEqual(out.deployments.map(d => `${d.deployment} ${d.model} ${d.version} ${d.sku}`), ["gpt4o gpt-4o 2024-05-13 GlobalStandard", "text-embedding-ada-002 text-embedding-ada-002 2 GlobalStandard"]);
assert.match(out.findings.find(f => f.level === "warn" && /Keys/.test(f.text)).text, /local_auth_enabled = false/);
out = run(fixture("sql-vector-search.openai.json"));
assert.deepEqual(out.deployments.map(d => d.upgrade), ["OnceNewDefaultVersionAvailable", "NoAutoUpgrade"]);
out = run(JSON.stringify([{ name: "chat", sku: { name: "Standard", capacity: 10 }, type: "Microsoft.CognitiveServices/accounts/deployments",
  properties: { model: { format: "OpenAI", name: "o4-mini", version: "2025-04-16" }, versionUpgradeOption: "OnceNewDefaultVersionAvailable" } }], null, 2));
assert.deepEqual(at(out), ["warn line 10 · chat"], "az cognitiveservices account deployment list");
out = run("param deployments array = [\n  {\n    name: 'chat'\n    model: {\n      format: 'OpenAI'\n      name: 'o3-mini'\n      version: '2025-01-31'\n    }\n    sku: {\n      name: 'GlobalStandard'\n    }\n  }\n]");
assert.deepEqual(out.deployments.map(d => `${d.deployment} ${d.sku} ${d.status}`), ["chat GlobalStandard Deprecated, retires 19 November 2026"]);
assert.equal(read('{"type": "Microsoft.CognitiveServices/accounts/projects", "kind": "AIServices", "properties": {}}').accounts.length, 0, "a Foundry project is not an account");

// Refusals and limits.
assert.throws(() => run("{ \"a\": 1 }"), /No Azure OpenAI account or model deployment found/);
assert.throws(() => run(" "), /Paste a Bicep file/);
assert.throws(() => analyze("x", { models: [] }), /no rows to check against/);
assert.throws(() => run("x".repeat(500001)), /under 500,000/);

// The schedule the page really loads is one the page can read.
const live = JSON.parse(readFileSync(new URL("../public/models.json", import.meta.url), "utf8"));
assert.ok(analyze(fixture("openaiworkshop.openai.bicep"), live).deployments.length === 2);

// Links, page and hub wiring.
assert.ok(links().every(u => u.startsWith("https://learn.microsoft.com/")));
const page = readFileSync(new URL("../public/aoai-tools.html", import.meta.url), "utf8");
assert.match(page, /aoai-tools\.js\?v=/); assert.match(page, /fetch\("models\.json"/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="aoai-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/aoai +\/aoai-tools +302$/m);

console.log("Azure OpenAI deployments OK — Learn's schedule parsed, retirement by upgrade option and deployment type, keys, subdomain and network, Bicep, ARM, az, Terraform and refusals.");
