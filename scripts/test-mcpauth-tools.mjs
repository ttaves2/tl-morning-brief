// Checks the MCP authorization discovery checker. Run: node scripts/test-mcpauth-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
new Function(readFileSync(new URL("../public/mcpauth-tools.js", import.meta.url), "utf8"))();
const { analyze, parseChallenge, prmUrls, asUrls } = McpAuthCheck;
const live = name => { const d = JSON.parse(readFileSync(new URL(`./fixtures/mcpauth/${name}.json`, import.meta.url), "utf8")); return { endpoint: d.endpoint, header: d.header, prm: JSON.stringify(d.prm), as: JSON.stringify(d.as) }; };
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const find = (out, re) => out.findings.find(f => re.test(f.text));
const PRM = { resource: "https://mcp.example.com/mcp", authorization_servers: ["https://auth.example.com"], scopes_supported: ["mcp:tools"], bearer_methods_supported: ["header"] };
const AS = { issuer: "https://auth.example.com", authorization_endpoint: "https://auth.example.com/authorize", token_endpoint: "https://auth.example.com/token",
  response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
  client_id_metadata_document_supported: true, registration_endpoint: "https://auth.example.com/register", authorization_response_iss_parameter_supported: true };
const HDR = 'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp", scope="mcp:tools"';
const run = (o = {}) => analyze({ endpoint: "https://mcp.example.com/mcp", header: HDR, prm: JSON.stringify({ ...PRM, ...o.prm }), as: JSON.stringify({ ...AS, ...o.as }), ...o.raw });

// Discovery URLs, as the specification orders them.
assert.deepEqual(prmUrls("https://example.com/public/mcp"), ["https://example.com/.well-known/oauth-protected-resource/public/mcp", "https://example.com/.well-known/oauth-protected-resource"]);
assert.deepEqual(prmUrls("https://example.com"), ["https://example.com/.well-known/oauth-protected-resource"]);
assert.deepEqual(asUrls("https://auth.example.com/tenant1"), ["https://auth.example.com/.well-known/oauth-authorization-server/tenant1", "https://auth.example.com/.well-known/openid-configuration/tenant1", "https://auth.example.com/tenant1/.well-known/openid-configuration"]);
assert.deepEqual(asUrls("https://auth.example.com"), ["https://auth.example.com/.well-known/oauth-authorization-server", "https://auth.example.com/.well-known/openid-configuration"]);
// WWW-Authenticate parsing: quoted and token values, an optional header name, escaped quotes.
assert.deepEqual(parseChallenge('WWW-Authenticate: Bearer realm="OAuth", resource_metadata="https://a/b", scope="read write", error=invalid_token'),
  { scheme: "Bearer", params: { realm: "OAuth", resource_metadata: "https://a/b", scope: "read write", error: "invalid_token" } });
assert.equal(parseChallenge('Bearer error_description="say \\"hi\\""').params.error_description, 'say "hi"');

// Live documents (fetched 2026-11-11). Linear is clean; Asana's resource is the host while its endpoint is /sse; GitHub accepts only
// clients registered in advance.
let out = analyze(live("linear"));
assert.deepEqual(where(out), []);
assert.deepEqual(out.steps.map(s => s.urls[0]), ["https://mcp.linear.app/.well-known/oauth-protected-resource/mcp", "https://mcp.linear.app/.well-known/oauth-authorization-server"]);
out = analyze(live("asana"));
assert.deepEqual(where(out), ["warn resource", "info WWW-Authenticate", "info code_challenge_methods_supported", "info client registration", "info authorization_response_iss_parameter_supported"]);
assert.match(out.findings[0].text, /resource is https:\/\/mcp\.asana\.com but the client called https:\/\/mcp\.asana\.com\/sse\. .*MUST be identical to the URL that the client used/);
out = analyze(live("github"));
assert.deepEqual(where(out), ["warn client registration", "info WWW-Authenticate"]);
assert.match(out.findings[0].text, /client ID registered in advance/);
assert.deepEqual(out.steps[1].urls, ["https://github.com/.well-known/oauth-authorization-server/login/oauth", "https://github.com/.well-known/openid-configuration/login/oauth", "https://github.com/login/oauth/.well-known/openid-configuration"]);

// A clean configuration reports nothing; each departure is caught.
assert.deepEqual(where(run()), []);
assert.match(find(run({ prm: { resource: "https://mcp.example.com/mcp/" } }), /trailing slash/).text, /only the trailing slash|difference is only the trailing slash/);
out = run({ raw: { header: "" } , prm: { resource: "https://mcp.example.com" } });
assert.match(find(out, /host root/).text, /validates only for a client that fell back to the root well-known URL/);
assert.equal(out.findings.find(f => f.where === "resource").level, "info", "without resource_metadata the root document is acceptable");
assert.equal(run({ prm: { resource: undefined } }).findings[0].text.startsWith("resource is missing"), true);
assert.ok(find(run({ prm: { resource: "http://mcp.example.com/mcp" } }), /resource is not https/));
assert.ok(find(run({ prm: { authorization_servers: [] } }), /authorization_servers is missing or empty/));
assert.ok(find(run({ prm: { authorization_servers: ["http://auth.example.com"] }, as: { issuer: "http://auth.example.com" } }), /is not https: all authorization server endpoints MUST/));
assert.ok(find(run({ prm: { bearer_methods_supported: ["header", "query"] } }), /MUST NOT be sent in the URI query string/));
assert.ok(find(run({ prm: { scopes_supported: ["mcp:tools", "offline_access"] } }), /lists offline_access/));
assert.ok(find(run({ raw: { header: 'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp", scope="offline_access mcp:tools"' } }), /challenge asks for offline_access/));
assert.ok(find(run({ raw: { header: 'Bearer realm="x"' } }), /No resource_metadata parameter/));
assert.match(find(run({ as: { issuer: "https://auth.example.com/" } }), /not identical to any entry/).text, /trailing slash/);
assert.ok(find(run({ as: { code_challenge_methods_supported: undefined } }), /cannot confirm PKCE support and MUST refuse/));
assert.ok(find(run({ as: { code_challenge_methods_supported: undefined, subject_types_supported: ["public"] } }), /OpenID Connect discovery, which must include it/));
assert.ok(find(run({ as: { code_challenge_methods_supported: ["plain"] } }), /without S256/));
assert.ok(find(run({ as: { token_endpoint: "http://auth.example.com/token" } }), /token_endpoint .* is not an https URL/));
assert.ok(find(run({ as: { grant_types_supported: ["authorization_code", "implicit", "password"] } }), /implicit and password, which OAuth 2\.1 removes/));
assert.ok(find(run({ as: { client_id_metadata_document_supported: false } }), /Only Dynamic Client Registration/));
assert.ok(find(run({ as: { authorization_response_iss_parameter_supported: undefined } }), /RFC 9207/));
assert.ok(find(run({ as: { protected_resources: ["https://other.example.com"] } }), /protected_resources does not list/));
assert.ok(find(analyze({ endpoint: "http://mcp.example.com/mcp" }), /not https/));
assert.deepEqual(where(analyze({ endpoint: "http://localhost:3000/mcp" })), [], "localhost development servers are not told to use https");

// Refusals and swapped boxes.
assert.throws(() => analyze({}), /Enter the MCP server URL/);
assert.throws(() => analyze({ endpoint: "mcp.example.com" }), /not an absolute URL/);
assert.throws(() => analyze({ prm: "{ nope" }), /Protected resource metadata: not valid JSON/);
assert.throws(() => analyze({ prm: JSON.stringify(AS) }), /holds authorization server metadata/);
assert.throws(() => analyze({ as: JSON.stringify(PRM) }), /holds protected resource metadata/);
assert.throws(() => analyze({ header: "=" }), /could not be read/);
assert.ok(McpAuthCheck.links().every(u => u.startsWith("https://")));
console.log("MCP authorization OK — discovery URL order, challenge parsing, three live services, RFC 9728 resource matching, issuer, PKCE, HTTPS, scopes, registration, iss and refusals.");
