// Checks the OpenAPI to API Management checker. Run: node scripts/test-openapi-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["actions-tools.js", "openapi-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, normalize } = OpenApiImport;
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const fixture = f => readFileSync(new URL(`./fixtures/openapi/${f}`, import.meta.url), "utf8");
const find = (out, w) => out.findings.find(f => f.where === w)?.text ?? "";
// A small OpenAPI 3.0 document as an object, serialised to JSON per test.
const base = (paths, extra = {}) => JSON.stringify({ openapi: "3.0.3", info: { title: "t", version: "1" }, servers: [{ url: "https://api.example.com/v1" }], paths, ...extra });
const ok = { responses: { 200: { description: "ok" } } };
const op = (id, more = {}) => ({ operationId: id, ...ok, ...more });

// Learn's normalization examples.
assert.equal(normalize("GET-/foo/{bar}?buzz={quix}"), "get-foo-bar-buzz-quix");
assert.equal(normalize("x".repeat(90)).length, 76);
assert.equal(normalize("Pets_List"), "pets-list");

// Real files (MIT; see scripts/fixtures/openapi/SOURCES.md). SimpleL7Proxy's was exported from API Management: TRACE is not
// supported, and its schemes are the export's subscription key. tsoa's Swagger 2.0 reuses RegisterUser for two operations.
let out = analyze(fixture("simplel7proxy-responses.yaml"));
assert.equal(out.version, "OpenAPI 3.0.1"); assert.equal(out.format, "yaml");
assert.equal(out.server, "https://nvmtr2apim.azure-api.net/resp");
assert.equal(out.rows.length, 8);
assert.deepEqual(where(out), ["warn trace", "info security"]);
assert.match(find(out, "security"), /names API Management's export gives its subscription key/);
out = analyze(fixture("tsoa-swagger.json"));
assert.equal(out.version, "Swagger 2.0"); assert.equal(out.format, "json");
assert.deepEqual(out.rows.map(r => `${r.method} ${r.path} ${r.name}`), ["POST /user/register registeruser", "POST /user/authenticate registeruser-1"]);
assert.deepEqual(where(out), ["warn security", "warn operationId"]);
assert.match(find(out, "operationId"), /POST \/user\/authenticate → registeruser-1/);

// A clean document has no findings, and the operation names follow the normalization.
out = analyze(base({ "/pets/{petId}": { get: op("Pets_Get", { parameters: [{ name: "petId", in: "path", required: true, schema: { type: "string" } }] }) } }));
assert.deepEqual(where(out), []);
assert.deepEqual(out.rows, [{ method: "GET", path: "/pets/{petId}", name: "pets-get", generated: false, display: "Pets_Get" }]);

// Versions: 3.1 import-only, 3.2 (ASP.NET Core 11's default) not listed, 3.0.4 beyond 3.0.3, Swagger 2.0 YAML.
assert.match(find(analyze(base({}).replace("3.0.3", "3.1.1")), "openapi"), /import-compatible only.*ASP\.NET Core 10 writes 3\.1/);
out = analyze(base({}).replace("3.0.3", "3.2.0"));
assert.equal(out.findings[0].level, "warn");
assert.match(find(out, "openapi"), /not a version API Management lists.*\.NET 11.*OpenApiSpecVersion\.OpenApi3_0/);
assert.match(out.findings[0].url, /openapi-version-default-3-2$/);
assert.match(find(analyze(base({}).replace("3.0.3", "3.0.4")), "openapi"), /up to version 3\.0\.3/);
out = analyze(`swagger: "2.0"\ninfo:\n  title: t\n  version: "1"\npaths: {}\n`);
assert.match(find(out, "swagger"), /limited to JSON format only/);
assert.deepEqual(where(analyze(`{"swagger":"2.0","info":{"title":"t","version":"1"},"paths":{}}`)), ["warn paths"]);

// Servers: first HTTPS wins; none HTTPS empties it; templates are not supported; per-path servers are not supported.
out = analyze(base({}, { servers: [{ url: "http://a.example" }, { url: "https://b.example" }, { url: "https://c.example" }] }));
assert.equal(out.server, "https://b.example"); assert.match(find(out, "servers"), /2 HTTPS servers.*https:\/\/b\.example/);
assert.match(find(analyze(base({}, { servers: [{ url: "http://a.example" }, { url: "/v1" }] })), "servers"), /server URL is empty.*relative URL/);
assert.match(find(analyze(base({}, { servers: [{ url: "https://{env}.example.com" }] })), "servers"), /has \{variables\}/);
assert.deepEqual(where(analyze(base({ "/a": { servers: [{ url: "https://x" }], get: op("a") } }))), ["warn servers"]);

// Security is ignored on import, whatever the scheme.
out = analyze(base({ "/a": { get: op("a") } }, { components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } } }, security: [{ bearer: [] }] }));
assert.deepEqual(where(out), ["warn security"]); assert.match(find(out, "security"), /schemes bearer.*validate-jwt/);
assert.deepEqual(where(analyze(base({ "/a": { get: op("a", { security: [{ k: [] }] }) } }))), ["warn security"], "operation security is the security finding, not repeated");

// operationId: missing (generated name, re-import deletes), duplicates after normalization, long summaries.
out = analyze(base({ "/pets/{id}": { get: { ...ok, parameters: [{ name: "id", in: "path", required: true }] } }, "/b": { get: op("Same.Name") }, "/c": { get: op("same-name") } }));
assert.deepEqual(out.rows.map(r => [r.name, r.generated]), [["get-pets-id", true], ["same-name", false], ["same-name-1", false]]);
assert.match(find(out, "operationId"), /no operationId.*All existing unmatched operations are deleted/);
assert.equal(out.findings.filter(f => f.where === "operationId").length, 2);
assert.match(find(analyze(base({ "/a": { get: op("a", { summary: "s".repeat(301) }) } })), "summary"), /over 300 characters/);
assert.deepEqual(where(analyze(base({ "/a": { get: op("a", { summary: "s".repeat(300) }) } }))), []);

// Parameters.
const p = (name, where, more = {}) => ({ name, in: where, ...more });
out = analyze(base({ "/items/{id}": { get: op("g", { parameters: [p("id", "path", { required: true }), p("ID", "query", { required: true })] }) } }));
assert.match(find(out, "parameters"), /unique within the entire URL template/);
assert.match(out.findings.find(f => f.level === "info").text, /required query parameter becomes part of the operation's URL template.*translateRequiredQueryParameters/);
out = analyze(base({ "/items/{id}": { parameters: [p("id", "path", { required: true })], get: op("g", { parameters: [p("q", "query", { style: "pipeDelimited" }), p("c", "cookie"), p("sort", "query", { explode: false })] }) } }));
assert.deepEqual(out.findings.filter(f => f.where === "parameters").map(f => f.text.split(" ").slice(0, 2).join(" ")), ["Cookie parameters", "Only the"]);
assert.match(find(out, "parameters") + out.findings.map(f => f.text).join(), /q: style pipeDelimited, explode false.*sort: style form, explode false/);
assert.deepEqual(where(analyze(base({ "/items/{id}": { parameters: [p("id", "path", { required: true })], get: op("g") } }))), [], "path item parameters count");
assert.match(find(analyze(base({ "/items/{id}": { get: op("g") } })), "parameters"), /no parameter defined: GET \/items\/\{id\} \(\{id\}\)/);
assert.match(find(analyze(base({ "/items": { get: op("g", { parameters: [p("id", "path", { required: true })] }) } })), "parameters"), /not in the path template/);
out = analyze(base({ "/items/{id}": { get: op("g", { parameters: [{ $ref: "#/components/parameters/Id" }] }) } }, { components: { parameters: { Id: p("id", "path", { required: true }) } } }));
assert.deepEqual(where(out), ["info document"], "a $ref parameter resolves");
assert.match(find(out, "document"), /components\.parameters.*still resolved/);
assert.match(find(analyze(`{"swagger":"2.0","info":{"title":"t","version":"1"},"paths":{"/f":{"post":{"operationId":"f","parameters":[{"name":"file","in":"formData","type":"file"}],"responses":{"200":{"description":"ok"}}}}}}`), "parameters"), /formData parameters "aren't supported"/);

// Request bodies on GET/HEAD/OPTIONS are discarded (3.x requestBody and 2.0 in: body).
assert.match(find(analyze(base({ "/a": { get: op("a", { requestBody: { content: { "application/json": { schema: { type: "string" } } } } }) } })), "requestBody"), /GET \/a has a request body.*discards/);
assert.match(find(analyze(`{"swagger":"2.0","info":{"title":"t","version":"1"},"paths":{"/a":{"head":{"operationId":"h","parameters":[{"name":"b","in":"body","schema":{"type":"string"}}],"responses":{"200":{"description":"ok"}}}}}}`), "requestBody"), /HEAD \/a/);
assert.deepEqual(where(analyze(base({ "/a": { post: op("a", { requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/A" } } } } }) } }, { components: { schemas: { A: { type: "object" } } } }))), []);

// Schemas: inline object bodies, recursion (direct and through another schema), external and dangling $refs.
assert.match(find(analyze(base({ "/a": { post: op("a", { requestBody: { content: { "application/json": { schema: { type: "object", properties: { x: { type: "string" } } } } } } }) } })), "schemas"), /define the schema under components\/schemas/);
out = analyze(base({}, { components: { schemas: { Node: { type: "object", properties: { children: { type: "array", items: { $ref: "#/components/schemas/Node" } } } }, A: { properties: { b: { $ref: "#/components/schemas/B" } } }, B: { properties: { a: { $ref: "#/components/schemas/A" } } }, C: { properties: { a: { $ref: "#/components/schemas/A" } } } } } }));
assert.match(find(out, "schemas"), /^3 schemas refer to themselves, directly or through others: Node, A, B\./);
assert.match(find(analyze(base({}, { components: { schemas: { Node: { properties: { n: { $ref: "#/components/schemas/Node" } } } } } })), "schemas"), /^A schema refers to itself/);
out = analyze(base({ "/a": { get: op("a", { responses: { 200: { $ref: "common.yaml#/responses/Ok" } } }) } }, { components: { schemas: { X: { $ref: "#/components/schemas/Missing" } } } }));
assert.deepEqual(where(out), ["warn $ref", "warn $ref"]);
assert.match(out.findings[0].text, /^A \$ref points to another file \("common\.yaml#\/responses\/Ok"\).*can't reference external files/);
assert.match(out.findings[1].text, /^A \$ref points to nothing in this document: #\/components\/schemas\/Missing/);

// TRACE, unsupported fields, custom extensions (x-ms-paths and x-servers are supported).
out = analyze(base({ "/a": { trace: op("t"), get: op("g", { deprecated: true, externalDocs: { url: "https://e" } }) } }, { externalDocs: { url: "https://e" }, "x-logo": {}, "x-ms-paths": {} }));
assert.deepEqual(where(out), ["warn trace", "info document", "info extensions"]);
assert.match(find(out, "document"), /operation externalDocs, operation deprecated, externalDocs/);
assert.match(find(out, "extensions"), /x-logo\. Only/);
assert.ok(!find(out, "extensions").includes("x-ms-paths:"));

// Size: over 4 MB inline.
const big = JSON.stringify({ openapi: "3.0.3", info: { title: "t", version: "1" }, paths: {}, "x-pad": "é".repeat(2200000) });
assert.match(find(analyze(big), "document"), /over 4 MB/);

// Refusals.
assert.throws(() => analyze(""), /Paste an OpenAPI document/);
assert.throws(() => analyze("{ nope"), /Not valid JSON/);
assert.throws(() => analyze("[1, 2]"), /top level is not an object/);
assert.throws(() => analyze(`{"name":"x"}`), /no openapi or swagger field/);
assert.throws(() => analyze("a: b\n  c: d\n"), /Not YAML this tool can read/);
assert.ok(OpenApiImport.links().every(u => u.startsWith("https://learn.microsoft.com/en-us/")));
console.log("OpenAPI import OK — real APIM export and tsoa files, versions incl. .NET 11's 3.2, servers, ignored security, operation names, parameters, bodies, schemas, $refs, extensions, size and refusals.");
