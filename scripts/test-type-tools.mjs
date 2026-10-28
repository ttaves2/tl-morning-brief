// Checks the JSON → C# / TypeScript generator. Run: node scripts/test-type-tools.mjs
// The C# it produces was also compiled with the .NET 10 SDK (warnings as errors) and round-tripped
// through System.Text.Json when this was written; this gate is Node-only so it runs anywhere.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/type-tools.js", import.meta.url), "utf8"))();
const { generate, pascal } = globalThis.window.TypeTools;

let failed = 0;
const ok = (cond, label) => { if (!cond) { failed++; console.error(`FAIL ${label}`); } };
const is = (got, want, label) => ok(JSON.stringify(got) === JSON.stringify(want), `${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const has = (text, line, label) => ok(text.split("\n").some(l => l.trim() === line), `${label}: no line "${line}" in\n${text}`);
const throws = (fn, re, label) => { try { fn(); ok(false, `${label}: did not throw`); } catch (e) { ok(re.test(e.message), `${label}: message "${e.message}"`); } };

// --- names -------------------------------------------------------------------------------
is(["first_name", "firstName", "first-name", "2fa", "", "café", "a.b c"].map(pascal),
   ["FirstName", "FirstName", "FirstName", "_2fa", "Property", "Café", "ABC"], "PascalCase from any key style");

// --- numbers come from their source text --------------------------------------------------
let r = generate('{"a":10.0,"b":10,"c":2147483647,"d":2147483648,"e":-2147483649,"f":1e3,"g":9223372036854775808,"h":12345678901234567890123}');
ok(r.exact, "Node exposes number source text");
has(r.csharp, "public double A { get; set; }", "10.0 is a double, not an int");
has(r.csharp, "public int B { get; set; }", "10 is an int");
has(r.csharp, "public int C { get; set; }", "int.MaxValue is still int");
has(r.csharp, "public long D { get; set; }", "one past int.MaxValue is long");
has(r.csharp, "public long E { get; set; }", "below int.MinValue is long");
has(r.csharp, "public double F { get; set; }", "an exponent is a double");
has(r.csharp, "public double G { get; set; }", "past long.MaxValue is double");
has(r.csharp, "public double H { get; set; }", "a huge integer is double, without losing the raw parse");

// --- merging array elements ---------------------------------------------------------------
r = generate('[{"id":1,"qty":1,"tag":"a"},{"id":2,"qty":2.5,"note":null},{"id":3,"qty":3,"tag":7}]');
has(r.csharp, "// Deserialize: JsonSerializer.Deserialize<List<Root>>(json)", "a top-level array deserializes as a list");
has(r.csharp, "public int Id { get; set; }", "present everywhere, never null: plain int");
has(r.csharp, "public double Qty { get; set; }", "int and double merge to double");
has(r.csharp, "public JsonElement? Tag { get; set; }", "string vs number is not guessed; missing once makes it nullable");
has(r.csharp, "public JsonElement? Note { get; set; }", "only ever null: JsonElement?");
has(r.typescript, "id: number;", "TS required field");
has(r.typescript, "tag?: unknown;", "TS optional mixed field");
has(r.typescript, "note?: unknown;", "TS optional null-only field");
ok(r.csharp.startsWith("using System.Text.Json;\nusing System.Text.Json.Serialization;\n"), "usings only for what is used (both here)");

r = generate('{"scores":[1,null],"words":["a",null],"empty":[],"grid":[[1,2],[3]],"maybe":[{"a":1},null]}');
has(r.csharp, "public List<int?> Scores { get; set; } = [];", "a null element makes the element type nullable");
has(r.csharp, "public List<string?> Words { get; set; } = [];", "same for reference types");
has(r.csharp, "public List<JsonElement> Empty { get; set; } = [];", "an empty array has no element type to infer");
has(r.csharp, "public List<List<int>> Grid { get; set; } = [];", "nested arrays");
has(r.csharp, "public List<MaybeItem?> Maybe { get; set; } = [];", "nullable object elements");
has(r.typescript, "scores: (number | null)[];", "TS nullable element is parenthesised");
has(r.typescript, "grid: number[][];", "TS nested array");

// --- members, attributes and collisions ---------------------------------------------------
r = generate('{"root":1,"Name":"x","first_name":"a","firstName":"b","jsonElement":{"a":1},"list":[{"b":true}],"user":{"id":1},"owner":{"user":{"id":2}}}');
has(r.csharp, "public int RootValue { get; set; }", "a member may not share its class's name");
{
  // Found in the 2026-10-28 code review: these compiled with CS0108, an error under -warnaserror.
  const o = generate('{"toString":"a","equals":true,"getHashCode":1,"getType":"x"}').csharp;
  for (const n of ["ToStringValue", "EqualsValue", "GetHashCodeValue", "GetTypeValue"])
    ok(new RegExp(`public \\S+ ${n} \\{`).test(o), `a key that would hide object.${n.replace("Value", "")} gets a suffix`);
}
ok(!/\[JsonPropertyName\("Name"\)\]/.test(r.csharp), "no attribute when the name already equals the key");
has(r.csharp, '[JsonPropertyName("first_name")]', "attribute when the name differs");
has(r.csharp, "public string FirstName2 { get; set; } = \"\";", "colliding member names get a suffix");
has(r.csharp, "public JsonElement2 JsonElement { get; set; } = new();", "a type never shadows System.Text.Json.JsonElement");
has(r.csharp, "public List<ListItem> List { get; set; } = [];", "array element types are named after the key");
has(r.csharp, "public sealed class User2", "a second type with the same name gets a suffix");
r = generate('{"first-name":"a","ok":true}');
has(r.typescript, '"first-name": string;', "TS quotes keys that are not identifiers");
has(r.typescript, "ok: boolean;", "TS leaves identifiers bare");
ok(!r.csharp.includes("using System.Text.Json;\n"), "no JsonElement, no System.Text.Json using");

r = generate('{"a":1}', "OrderResponse");
has(r.csharp, "public sealed class OrderResponse", "custom root name");
has(r.typescript, "export interface OrderResponse {", "custom root name in TS");
r = generate('{"a":1}', "not a name!");
has(r.csharp, "public sealed class Root", "an invalid root name falls back to Root");

// --- refusals ------------------------------------------------------------------------------
throws(() => generate("   "), /Paste a JSON sample/, "empty input");
throws(() => generate("{oops"), /^Not valid JSON/, "invalid JSON");
throws(() => generate("42"), /object, or an array of objects/, "a bare value has no fields");
throws(() => generate("[1,2]"), /object, or an array of objects/, "an array of numbers has no fields");
throws(() => generate(`{"a":"${"x".repeat(1000001)}"}`), /1,000,000/, "oversized input");
throws(() => generate("[".repeat(200000) + "]".repeat(200000)), /nested too deeply|object, or an array/, "very deep nesting is a message, not a crash");
ok(generate('{"x":"<script>alert(1)</script>"}').csharp.includes("public string X"), "values never reach the output, only shapes");

if (failed) { console.error(`${failed} type-tools check(s) failed`); process.exit(1); }
console.log("JSON to types OK — numbers from source text, merging, nullability, names, collisions, refusals");
