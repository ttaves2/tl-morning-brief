// Checks the structured outputs schema checker. Run: node scripts/test-schema-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["jsonc.js", "schema-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links } = StructuredOutputs;
const fixture = f => readFileSync(new URL(`./fixtures/schema/${f}`, import.meta.url), "utf8");
const run = v => analyze(typeof v === "string" ? v : JSON.stringify(v));
const has = (r, level, re) => r.findings.some(f => f.level === level && re.test(f.text));
const highs = r => r.findings.filter(f => f.level === "high").map(f => f.where.replace(/^.* · /, ""));
const obj = (properties, extra = {}) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false, ...extra });

// Every example on Learn's page is inside the subset, by Learn's own account.
const learn = JSON.parse(fixture("learn-examples.json"));
assert.equal(learn.length, 7);
for (const [i, s] of learn.entries()) assert.deepEqual(run(s).findings, [], `Learn example ${i + 1}`);

// Real MIT schemas: one clean, one with two patterns.
assert.deepEqual(run(fixture("chronominer.price_list_entries.json")).findings, []);
const crash = run(fixture("roaddanger.crash_analyzer.json"));
assert.deepEqual(highs(crash), ["/properties/language", "/properties/location/properties/country_code"]);
assert.ok(crash.findings.every(f => /^pattern is not supported on string/.test(f.text)));
assert.deepEqual(crash.rows, [{ label: "json_schema crash_data", strict: "true", properties: 20, depth: 3, definitions: 0 }]);

// The written request: two strict tools and the parallel call default.
const req = run(fixture("tool-request.json"));
assert.deepEqual(req.findings.map(f => `${f.level} ${f.where}`), [
  "high tool refund_order · (root)", "high tool refund_order · /properties/order_id", "high tool refund_order · /properties/amount",
  "high tool notify_customer · (root)", "high tool notify_customer · /properties/channel", "high tool notify_customer · /properties/lines",
  "high tool notify_customer · /properties/customer", "warn request · parallel_tool_calls"]);
assert.ok(has(req, "high", /^Not in required: amount, note\./));
assert.ok(!has(run({ ...JSON.parse(fixture("tool-request.json")), parallel_tool_calls: false }), "warn", /parallel/));

// Shapes: bare schema, json_schema block, Responses text.format and function tools, a lone function, JSONC.
const s = obj({ a: { type: "string" } });
assert.equal(run(s).rows[0].label, "schema");
assert.equal(run({ name: "x", strict: true, schema: s }).rows[0].label, "json_schema x");
assert.equal(run({ model: "m", text: { format: { type: "json_schema", name: "out", strict: true, schema: s } } }).rows[0].label, "text.format out");
assert.equal(run({ model: "m", input: "hi", tools: [{ type: "function", name: "f", strict: true, parameters: s }], parallel_tool_calls: false }).rows[0].label, "tool f");
assert.equal(run({ name: "f", strict: true, parameters: s }).rows[0].label, "function f");
assert.equal(analyze('{ // a comment\n "type": "object", "properties": {}, "required": [], "additionalProperties": false, }').findings.length, 0);
assert.ok(has(run({ name: "x", schema: s }), "info", /strict is not true/));
assert.throws(() => analyze("{ nope"), /^Error: Not JSON/);
assert.throws(() => run({ id: "chatcmpl-1", object: "chat.completion" }), /No schema found/);

// The root.
assert.ok(has(run({ anyOf: [s, s] }), "high", /root is an anyOf/));
assert.ok(has(run({ type: "array", items: s }), "high", /root is type "array"/));
assert.ok(has(run({ type: ["object", "null"], properties: {}, required: [], additionalProperties: false }), "high", /root is type/));

// Objects: required and additionalProperties, nullable optionals, required names that do not exist.
assert.deepEqual(run(obj({ a: { type: ["string", "null"] } })).findings, [], "nullable instead of optional");
assert.ok(has(run({ ...s, required: [] }), "high", /^Not in required: a\./));
assert.ok(has(run({ ...s, additionalProperties: true }), "high", /additionalProperties is true/));
assert.ok(has(run({ type: "object", properties: {}, required: [] }), "high", /additionalProperties is not set/));
assert.ok(has(run({ ...s, required: ["a", "b"] }), "warn", /required lists b/));
assert.ok(has(run(obj({ inner: { type: "object", properties: { x: { type: "string" } } } })), "high", /additionalProperties is not set/), "nested objects too");

// Keywords by type, and by keyword when a property has no type.
assert.ok(has(run(obj({ a: { type: "string", format: "date-time", maxLength: 9 } })), "high", /^maxLength, format are not supported on string/));
assert.ok(has(run(obj({ a: { type: "integer", multipleOf: 5 } })), "high", /multipleOf is not supported on integer/));
assert.ok(has(run(obj({ a: { type: "array", items: { type: "string" }, uniqueItems: true } })), "high", /uniqueItems/));
assert.ok(has(run(obj({ a: { minLength: 1 } })), "high", /^minLength is not supported\./));
assert.ok(has(run(obj({ a: { type: "object", properties: {}, required: [], additionalProperties: false, propertyNames: { pattern: "^x" } } })), "high", /propertyNames/));
assert.ok(has(run(obj({ a: { type: "date" } })), "high", /"date" is not a JSON Schema type/));
assert.ok(has(run(obj({ a: { allOf: [{ type: "string" }] } })), "high", /allOf is outside/));
assert.ok(has(run(obj({ a: { type: "array", prefixItems: [{ type: "string" }] } })), "high", /prefixItems/));
assert.ok(has(run(obj({ a: { type: "array", items: [{ type: "string" }, { type: "number" }] } })), "high", /^items as an array \(a tuple\)/), "review 2026-11-23: the older tuple form");
assert.deepEqual(run(obj({ a: { anyOf: [{ type: "string" }, { type: "null" }] } })).findings, [], "anyOf in a property is fine");
assert.ok(has(run(obj({ a: { anyOf: [{ type: "string", pattern: "x" }, { type: "null" }] } })), "high", /pattern/), "inside anyOf the subset still applies");

// References and definitions.
const withDefs = (ref, defs) => ({ ...obj({ a: { $ref: ref } }), $defs: defs });
assert.deepEqual(run(withDefs("#/$defs/item", { item: obj({ n: { type: "string" } }) })).findings, []);
assert.deepEqual(run(withDefs("#", {})).findings, [], "root recursion");
assert.ok(has(run(withDefs("#/$defs/missing", {})), "high", /not in \$defs/));
assert.ok(has(run(withDefs("other.json#/x", {})), "high", /points outside/));
assert.ok(has(run(withDefs("#/$defs/item", { item: { type: "object", properties: { n: { type: "string" } } } })), "high", /additionalProperties is not set/), "definitions are checked too");
assert.equal(run({ ...obj({ a: { $ref: "#/definitions/d" } }), definitions: { d: { type: "string" } } }).findings.length, 0, "the older definitions keyword");

// Limits: five object levels, 100 properties.
let deep = { type: "string" };
for (let i = 0; i < 5; i++) deep = obj({ next: deep });
assert.deepEqual(run(deep).findings, [], "five levels");
assert.equal(run(deep).rows[0].depth, 5);
const six = obj({ next: deep });
assert.ok(has(run(six), "high", /nested 6 levels deep/));
assert.equal(run(six).findings.length, 1, "reported once, at the first object too deep");
const many = n => obj(Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, { type: "string" }])));
assert.deepEqual(run(many(100)).findings, []);
assert.ok(has(run(many(101)), "high", /^101 object properties in total; Learn allows up to 100/));

// Links and wiring.
const page = readFileSync(new URL("../public/schema-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
assert.ok(links().every(u => u.startsWith("https://learn.microsoft.com/")));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="schema-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/schema +\/schema-tools +302$/m);

console.log("Structured outputs OK — Learn's own examples, the root, required and additionalProperties, keywords by type, combinators, $ref and $defs, five levels, 100 properties, request shapes and parallel tool calls.");
