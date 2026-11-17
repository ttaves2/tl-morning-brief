// Checks the Entra app registrations page. Run: node scripts/test-entra-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["jsonc.js", "deadlines.js", "graph-permissions.js", "entra-tools.js"])
  new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links, permission } = EntraApps;
const fixture = f => readFileSync(new URL(`./fixtures/entra/${f}`, import.meta.url), "utf8");
const NOW = Date.parse("2026-11-17T12:00:00Z");
const run = (app, now = NOW) => analyze(JSON.stringify(app), now);
const has = (r, level, re) => r.findings.some(f => f.level === level && re.test(f.text));
const count = (r, level) => r.findings.filter(f => f.level === level).length;
const GRAPH = "00000003-0000-0000-c000-000000000000";
const role = id => ({ resourceAppId: GRAPH, resourceAccess: [{ id, type: "Role" }] });

// The Graph permission table: both kinds, by ID and (Teams Toolkit) by name.
assert.ok(Object.keys(GRAPH_PERMISSIONS).length > 1500);
assert.equal(permission(GRAPH, "9e3f62cf-ca93-4989-b6ce-bf83c28f9fe8", "Role").name, "RoleManagement.ReadWrite.Directory");
assert.equal(permission(GRAPH, "E1FE6DD8-BA31-4D61-89E7-88639DA4683D", "Scope").name, "User.Read", "IDs are case-insensitive");
assert.deepEqual(permission(GRAPH, "user.read", "Scope"), { name: "User.Read", known: true });
assert.deepEqual(permission(GRAPH, "465a38f9-76ea-45b9-9f6f-4297fe7c17f8", "Scope"), { name: "465a38f9-76ea-45b9-9f6f-4297fe7c17f8", known: false }, "a mistyped Calendars.Read seen in real manifests");
for (const name of Object.keys(EntraApps.ESCALATE)) assert.ok(permission(GRAPH, name, "Role").known, `${name} is a real application permission`);

// az ad app show, written to carry every kind of finding.
const show = analyze(fixture("az-ad-app-show.json"), NOW);
assert.deepEqual(show.rows, [{ app: "orders-automation", audience: "AzureADMultipleOrgs", redirects: "3 Web, 2 SPA", credentials: "2 secrets, 0 certs; next expires 1 December 2026", permissions: "3 application, 2 delegated" }]);
const summary = show.findings.map(f => `${f.level} ${f.where.split(" · ")[1]}`);
assert.deepEqual(summary, [
  "high web.redirectUris[1]", "high web.redirectUris[2]", "high requiredResourceAccess[0]",
  "warn web.implicitGrantSettings", "warn isFallbackPublicClient", "warn passwordCredentials[0]", "warn api.requestedAccessTokenVersion",
  "warn requiredResourceAccess[0]", "warn requiredResourceAccess[1]",
  "info web.redirectUris[0]", "info redirect URIs", "info spa.redirectUris[1]", "info web.implicitGrantSettings", "info passwordCredentials[1]",
  "info passwordCredentials", "info signInAudience", "info requiredResourceAccess"]);
assert.ok(has(show, "high", /^http:\/\/orders\.contoso\.com\/signin-oidc uses http/));
assert.ok(has(show, "high", /^Wildcard redirect URI https:\/\/\*\.orders/));
assert.ok(has(show, "high", /^Application permission RoleManagement\.ReadWrite\.Directory: .*Global Administrator/));
assert.ok(has(show, "warn", /^Application permission Group\.ReadWrite\.All/));
assert.ok(has(show, "info", /^Application permissions \(no signed-in user\): User\.Read\.All\./));
assert.ok(has(show, "warn", /"release pipeline" expires on 1 December 2026, in 14 days/));
assert.ok(has(show, "info", /"old laptop" expired on 30 June 2026/));
assert.ok(has(show, "warn", /Azure AD Graph was fully retired on 31 August 2025/));
assert.ok(has(show, "info", /localhost:4200\/ and http:\/\/localhost:4300\/ differ only by port/));
assert.ok(has(show, "info", /orders-staging\.azurewebsites\.net is on a shared hosting domain/));
assert.deepEqual(show.grants.map(g => `${g.api} ${g.permission} ${g.type}`), [
  "Microsoft Graph RoleManagement.ReadWrite.Directory Application", "Microsoft Graph Group.ReadWrite.All Application",
  "Microsoft Graph User.Read.All Application", "Microsoft Graph User.Read Delegated", "Azure AD Graph 311a71cc-e848-46a1-bdf8-97ff7156d8e6 Delegated"]);
assert.ok(show.findings.every(f => f.url.startsWith("https://learn.microsoft.com/")));

// Real Teams Toolkit manifest in the older Azure AD Graph format: placeholders everywhere, permissions as GUIDs.
const teams = analyze(fixture("teams-membership-notification.aad.manifest.json"), NOW);
assert.equal(teams.rows.length, 1);
assert.equal(teams.rows[0].permissions, "8 application, 1 delegated");
assert.equal(count(teams, "high"), 0);
assert.deepEqual(teams.findings.filter(f => f.level === "warn").map(f => f.text.split(":")[0]), ["Application permission Directory.ReadWrite.All", "Application permission Group.ReadWrite.All", "Application permission TeamSettings.ReadWrite.All"]);
assert.ok(has(teams, "info", /^Multitenant \(AzureADMultipleOrgs\)/));
assert.ok(!teams.findings.some(f => /\$\{\{/.test(f.text)), "Teams Toolkit placeholders are not judged");

// Real Copilot connector manifest: OwnedBy permissions are limited to what the app created.
const connector = analyze(fixture("copilot-connector.aad.manifest.json"), NOW);
assert.ok(has(connector, "warn", /^Application permission ExternalItem\.ReadWrite\.All/));
assert.ok(has(connector, "info", /no signed-in user\): ExternalConnection\.ReadWrite\.OwnedBy\./));
assert.ok(!has(connector, "warn", /OwnedBy/));

// Redirect URIs.
const uris = (web, extra = {}) => run({ displayName: "a", web: { redirectUris: web }, ...extra });
assert.equal(count(uris(["https://app.contoso.com/signin-oidc", "http://localhost/cb", "http://127.0.0.1:5000/cb", "https://localhost:44300/x"]), "high"), 0, "http is fine on loopback");
assert.ok(has(uris(["http://127.0.0.1.nip.io/cb"]), "high", /uses http/), "a name that starts with 127.0.0.1 is not loopback");
assert.equal(count(uris(["https://api.contoso.com/***************/cb", "https://${{TAB_DOMAIN}}/auth-end.html", "https://<your-app>.azurewebsites.net/x"]), "high") + count(uris(["https://<your-app>.azurewebsites.net/x"]), "info"), 0, "masked values and placeholders are not judged");
assert.ok(has(uris(["urn:ietf:wg:oauth:2.0:oob"]), "warn", /^URN redirect URI/));
assert.ok(has(uris(["https://kxql-3978.uks1.devtunnels.ms/auth"]), "warn", /tunnel address/));
assert.ok(has(uris(["https://ab12.ngrok-free.app/auth"]), "warn", /tunnel address/));
assert.ok(!has(uris(["http://localhost:3000/a", "http://localhost:3001/b"]), "info", /differ only by port/), "different paths are different URIs");
const legacy = run({ displayName: "old", replyUrlsWithType: [{ url: "https://*.contoso.com", type: "Web" }, { url: "http://localhost", type: "InstalledClient" }], replyUrls: ["http://ignored.example"] });
assert.equal(legacy.rows[0].redirects, "1 Web, 1 Public client");
assert.equal(count(legacy, "high"), 1, "replyUrls is the older copy of replyUrlsWithType and is read only when that is missing");
assert.ok(has(run({ displayName: "older", replyUrls: ["http://app.contoso.com/"] }), "high", /uses http/));

// Implicit grant, public client flows, audience.
assert.deepEqual(run({ displayName: "a", oauth2AllowImplicitFlow: true, oauth2AllowIdTokenImplicitFlow: "true" }).findings.map(f => f.level), ["warn", "info"]);
assert.equal(run({ displayName: "a", web: { redirectUris: [], implicitGrantSettings: { enableAccessTokenIssuance: false, enableIdTokenIssuance: false } } }).findings.length, 0);
assert.ok(has(run({ displayName: "a", isFallbackPublicClient: true }), "info", /^Public client flows are on: device code/));
assert.ok(has(run({ displayName: "a", allowPublicClient: true, keyCredentials: [{ endDate: "2030-01-01T00:00:00Z" }] }), "warn", /and the app has credentials/));
assert.ok(has(run({ displayName: "a", availableToOtherTenants: true }), "info", /^Multitenant \(AzureADMultipleOrgs\)/));
assert.ok(has(run({ displayName: "a", signInAudience: "AzureADandPersonalMicrosoftAccount" }), "info", /any personal Microsoft account/));
assert.equal(run({ displayName: "a", signInAudience: "AzureADMyOrg" }).findings.length, 0);

// Credentials: expiry by the instant, days by UTC calendar day, and a secret's value is never repeated.
const cred = (end, extra = {}) => run({ displayName: "a", keyCredentials: [{ displayName: "c", endDateTime: end, ...extra }] });
assert.ok(has(cred("2026-11-17T18:00:00Z"), "warn", /expires today/));
assert.ok(has(cred("2026-11-17T06:00:00Z"), "info", /expired on 17 November 2026/));
assert.ok(has(cred("2026-12-17T00:00:00Z"), "warn", /in 30 days/));
assert.equal(cred("2026-12-18T00:00:00Z").findings.length, 0, "31 days out is not flagged");
assert.equal(cred("${{EXPIRY}}").findings.length, 0);
const leaked = run({ displayName: "a", passwordCredentials: [{ hint: "abc", secretText: "abc8Q~not-a-real-secret-value", endDateTime: "2027-01-01T00:00:00Z" }] });
assert.ok(has(leaked, "high", /contains the secret's value \(starts abc\)/));
assert.ok(!JSON.stringify(leaked).includes("not-a-real-secret-value"), "the value never reaches the output");
assert.equal(count(run({ displayName: "a", passwordCredentials: [{ value: "{auto}" }, { value: "${appSecret}" }, { secretText: null }] }), "high"), 0, "placeholders are not secrets");

// Identifier URIs and the access token version.
const ids = (uris, version, appId = "11111111-2222-3333-4444-555555555555") => run({ displayName: "a", appId, identifierUris: uris, api: { requestedAccessTokenVersion: version } });
assert.equal(ids(["api://11111111-2222-3333-4444-555555555555", "api://aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/11111111-2222-3333-4444-555555555555"], null).findings.length, 0, "the default formats are fine on v1");
assert.ok(has(ids(["https://contoso.com/orders"], null), "warn", /custom identifier URI with v1\.0/));
assert.equal(ids(["https://contoso.com/orders"], 2).findings.length, 0);
assert.ok(has(ids(["api://contoso.com/orders/"], 2), "warn", /ends with "\/"/));
assert.ok(has(ids(["api://*.contoso.com"], 2), "high", /^Wildcard identifier URI/));
assert.equal(run({ displayName: "a", id: "99999999-8888-7777-6666-555555555555", identifierUris: ["api://11111111-2222-3333-4444-555555555555"] }).findings.length, 0,
  "the object id is not the app ID: without appId a URI is not called custom");
assert.ok(has(run({ displayName: "a", appId: "x", identifierUris: ["https://contoso.com/a"], accessTokenAcceptedVersion: 1 }), "warn", /custom identifier URI with v1\.0/));

// Permissions.
assert.ok(has(run({ displayName: "a", requiredResourceAccess: [role("Application.ReadWrite.All")] }), "high", /add a secret to a more privileged one/), "Teams Toolkit names work for application permissions too");
assert.ok(has(run({ displayName: "a", requiredResourceAccess: [{ resourceAppId: "Microsoft Graph", resourceAccess: [{ id: "RoleManagement.ReadWrite.Directory", type: "Scope" }] }] }), "info", /^Delegated RoleManagement\.ReadWrite\.Directory: when an administrator signs in/));
assert.ok(has(run({ displayName: "a", requiredResourceAccess: [role("b633e1c5-b582-4048-a93e-9f11b44c7e96")] }), "warn", /^Application permission Mail\.Send/));
assert.ok(has(run({ displayName: "a", requiredResourceAccess: [role("00000000-0000-4000-8000-000000000a01")] }), "info", /not in the permissions reference/));
const other = run({ displayName: "a", requiredResourceAccess: [{ resourceAppId: "797f4846-ba00-4fd7-ba43-dac1f8f63013", resourceAccess: [{ id: "41094075-9dad-400e-a0bd-54e686782033", type: "Scope" }] }] });
assert.equal(other.findings.length, 0, "other APIs are listed, not judged");
assert.deepEqual(other.grants, [{ app: "a", api: "797f4846-ba00-4fd7-ba43-dac1f8f63013", permission: "41094075-9dad-400e-a0bd-54e686782033", type: "Delegated" }]);

// Input shapes: az ad app list, a Graph response, comments, and refusals.
const list = analyze(JSON.stringify([{ displayName: "same", signInAudience: "AzureADMyOrg" }, { displayName: "same", signInAudience: "AzureADMyOrg" }]), NOW);
assert.deepEqual(list.rows.map(r => r.app), ["same", "same (2)"]);
assert.equal(analyze(JSON.stringify({ "@odata.context": "x", value: [{ appId: "a1", web: { redirectUris: ["https://a"] } }] }), NOW).rows[0].app, "a1");
assert.equal(analyze('{ // exported\n "displayName": "c", "signInAudience": "AzureADMyOrg", }', NOW).rows[0].app, "c");
assert.equal(analyze(String.fromCharCode(0xFEFF) + '{ "displayName": "bom", "signInAudience": "AzureADMyOrg" }', NOW).rows[0].app, "bom", "a byte order mark (5 real files) is not an error");
assert.throws(() => analyze("displayName: x", NOW), /^Error: Not JSON/);
assert.throws(() => analyze('{ "web": { "homePageUrl": "x" } }', NOW), /No app registration found/);

// The page's examples are the fixtures, and the page, hub and redirect are wired.
const page = readFileSync(new URL("../public/entra-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
for (const f of ["graph-permissions.js", "entra-tools.js", "jsonc.js", "deadlines.js"]) assert.match(page, new RegExp(`${f.replace(".", "\\.")}\\?v=`));
assert.ok(links().every(u => u.startsWith("https://learn.microsoft.com/")));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="entra-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/entra +\/entra-tools +302$/m);

console.log("Entra app registrations OK — redirect URIs, implicit grant, public client flows, credentials, identifier URIs, Graph permissions by ID and name, both manifest formats, az and Graph output and refusals.");
