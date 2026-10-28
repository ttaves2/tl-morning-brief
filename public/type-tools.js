// JSON sample → C# classes for System.Text.Json and TypeScript interfaces.
//
// Everything is inferred from ONE sample, so the output is a starting point: a field that is
// absent from the sample does not exist here, and a field that was null only says "nullable".
// The rules that matter for not getting it wrong:
// - Numbers are typed from their source text where the browser exposes it (JSON.parse source
//   access), so 10.0 is a double, not an int. Integers outside int range become long.
// - Arrays of objects merge every element: a key missing from some elements is optional.
// - Incompatible types (a number in one element, a string in another) become JsonElement /
//   unknown rather than a guess.
// - A C# member gets [JsonPropertyName] whenever its name differs from the JSON key. The
//   attribute overrides any naming policy, so the output is right with default options and
//   with ASP.NET Core's web defaults alike.
window.TypeTools = (() => {
  const INT_MAX = 2147483647n, INT_MIN = -2147483648n;
  const LONG_MAX = 9223372036854775807n, LONG_MIN = -9223372036854775808n;
  const NUM = Symbol("number");

  function parse(text) {
    if (!text.trim()) throw new Error("Paste a JSON sample first.");
    if (text.length > 1000000) throw new Error("That sample is over 1,000,000 characters. Trim it to a representative piece.");
    // The reviver sees each number's source text (context.source) where supported; keep it.
    return JSON.parse(text, (key, value, context) =>
      typeof value === "number" ? { [NUM]: true, value, raw: context && typeof context.source === "string" ? context.source : null } : value);
  }

  function numberKind(n) {
    if (n.raw !== null) {
      if (/[.eE]/.test(n.raw)) return "double";
      const big = BigInt(n.raw);
      return big >= INT_MIN && big <= INT_MAX ? "int" : big >= LONG_MIN && big <= LONG_MAX ? "long" : "double";
    }
    // No source text (older browsers): 10.0 has already become 10 and reads as an integer.
    if (!Number.isInteger(n.value)) return "double";
    return Math.abs(n.value) <= 2147483647 ? "int" : Number.isSafeInteger(n.value) ? "long" : "double";
  }

  // Type descriptors: {k:"int"|"long"|"double"|"string"|"bool"|"null"|"unknown"|"mixed"},
  // {k:"array", of}, {k:"object", fields: Map(key → {t, optional})}; any may carry nullable.
  function infer(v) {
    if (v === null) return { k: "null" };
    if (v && v[NUM]) return { k: numberKind(v) };
    if (typeof v === "string") return { k: "string" };
    if (typeof v === "boolean") return { k: "bool" };
    if (Array.isArray(v)) return { k: "array", of: v.map(infer).reduce(merge, { k: "unknown" }) };
    const fields = new Map();
    for (const [key, value] of Object.entries(v)) fields.set(key, { t: infer(value), optional: false });
    return { k: "object", fields };
  }

  const NUMERIC = ["int", "long", "double"];
  function merge(a, b) {
    if (a.k === "unknown") return b;
    if (b.k === "unknown") return a;
    if (a.k === "null" || b.k === "null") {
      const other = a.k === "null" ? b : a;
      return other.k === "null" ? other : { ...other, nullable: true };
    }
    const nullable = a.nullable || b.nullable ? { nullable: true } : {};
    if (NUMERIC.includes(a.k) && NUMERIC.includes(b.k))
      return { k: NUMERIC[Math.max(NUMERIC.indexOf(a.k), NUMERIC.indexOf(b.k))], ...nullable };
    if (a.k !== b.k) return { k: "mixed", ...nullable };
    if (a.k === "array") return { k: "array", of: merge(a.of, b.of), ...nullable };
    if (a.k === "object") {
      const fields = new Map();
      for (const key of new Set([...a.fields.keys(), ...b.fields.keys()])) {
        const x = a.fields.get(key), y = b.fields.get(key);
        fields.set(key, x && y ? { t: merge(x.t, y.t), optional: x.optional || y.optional }
                               : { t: (x || y).t, optional: true });
      }
      return { k: "object", fields, ...nullable };
    }
    return { k: a.k, ...nullable };
  }

  // "first_name", "firstName", "first-name" → "FirstName". Leading digits get an underscore.
  function pascal(key) {
    const words = String(key).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    let name = words.map(w => w[0].toUpperCase() + w.slice(1)).join("");
    if (!name) name = "Property";
    return /^\p{N}/u.test(name) ? "_" + name : name;
  }

  // Walk the tree once, naming every object type. Names are unique across the output.
  function collect(root, rootName) {
    // Names the generated code itself refers to, or that would shadow a built-in type.
    const types = [], used = new Set(["List", "JsonElement", "JsonSerializer", "JsonPropertyName",
      "Array", "Object", "String", "Number", "Boolean", "Date", "Map", "Set", "Record", "Promise"]);
    const unique = base => { let n = base, i = 2; while (used.has(n)) n = base + i++; used.add(n); return n; };
    function visit(t, base) {
      if (t.k === "array") return visit(t.of, base);
      if (t.k !== "object") return;
      t.name = unique(base);
      types.push(t);
      for (const [key, f] of t.fields) visit(f.t, pascal(key) + (f.t.k === "array" ? "Item" : ""));
    }
    visit(root, pascal(rootName || "Root"));
    return types;
  }

  const csBase = t => ({ int: "int", long: "long", double: "double", string: "string", bool: "bool",
                         null: "JsonElement", unknown: "JsonElement", mixed: "JsonElement" }[t.k]
    ?? (t.k === "array" ? `List<${csBase(t.of)}${t.of.nullable || t.of.k === "null" ? "?" : ""}>` : t.name));
  const OBJECT_MEMBERS = ["ToString", "Equals", "GetHashCode", "GetType", "MemberwiseClone", "Finalize", "ReferenceEquals"];
  function csharp(types, rootIsArray) {
    let needsJson = false, needsAttr = false;
    const blocks = types.map(type => {
      const members = new Set([type.name]);           // a member may not share its class's name (CS0542)
      const lines = [];
      for (const [key, f] of type.fields) {
        let name = pascal(key);
        // Its class's own name is CS0542; object's members would be hidden (CS0108, an error
        // under TreatWarningsAsErrors). "toString" and "equals" do turn up as JSON keys.
        if (name === type.name || OBJECT_MEMBERS.includes(name)) name += "Value";
        for (let base = name, i = 2; members.has(name);) name = base + i++;
        members.add(name);
        const t = f.t, type0 = csBase(t);
        if (/JsonElement/.test(type0)) needsJson = true;
        const nullable = f.optional || t.nullable || t.k === "null";
        const init = nullable ? "" : t.k === "string" ? ' = "";' : t.k === "array" ? " = [];" : t.k === "object" ? " = new();" : "";
        if (name !== key) { needsAttr = true; lines.push(`    [JsonPropertyName(${JSON.stringify(key)})]`); }
        lines.push(`    public ${type0}${nullable ? "?" : ""} ${name} { get; set; }${init}`);
      }
      return `public sealed class ${type.name}\n{\n${lines.join("\n")}${lines.length ? "\n" : ""}}`;
    });
    const usings = [needsJson && "using System.Text.Json;", needsAttr && "using System.Text.Json.Serialization;"].filter(Boolean);
    const head = usings.length ? usings.join("\n") + "\n\n" : "";
    const hint = `// Deserialize: JsonSerializer.Deserialize<${rootIsArray ? `List<${types[0].name}>` : types[0].name}>(json)\n`;
    return head + hint + blocks.join("\n\n") + "\n";
  }

  function tsType(t) {
    const base = { int: "number", long: "number", double: "number", string: "string", bool: "boolean",
                   null: "unknown", unknown: "unknown", mixed: "unknown" }[t.k]
      ?? (t.k === "array" ? `${wrap(tsType(t.of))}[]` : t.name);
    return t.nullable && base !== "unknown" ? `${base} | null` : base;
  }
  const wrap = s => (/[ |]/.test(s) ? `(${s})` : s);
  function typescript(types, rootIsArray) {
    const blocks = types.map(type => {
      const lines = [...type.fields].map(([key, f]) =>
        `  ${/^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}${f.optional ? "?" : ""}: ${tsType(f.t)};`);
      return `export interface ${type.name} {\n${lines.join("\n")}${lines.length ? "\n" : ""}}`;
    });
    const hint = `// const data = (await response.json()) as ${rootIsArray ? `${types[0].name}[]` : types[0].name};\n`;
    return hint + blocks.join("\n\n") + "\n";
  }

  // → { csharp, typescript, types: n, exact: bool }
  function generate(text, rootName = "Root") {
    try { return build(text, rootName); }
    catch (e) {
      if (e instanceof SyntaxError) throw new Error(`Not valid JSON: ${e.message}`);
      if (e instanceof RangeError) throw new Error("That JSON is nested too deeply to walk.");
      throw e;
    }
  }
  function build(text, rootName) {
    const root = infer(parse(text));
    const rootIsArray = root.k === "array";
    const shape = rootIsArray ? root.of : root;
    if (shape.k !== "object") throw new Error("Paste a JSON object, or an array of objects: there are no fields to type in this sample.");
    const name = /^[\p{L}_][\p{L}\p{N}_]*$/u.test(rootName) ? rootName : "Root";
    const types = collect(root, name);
    let exact = true;
    JSON.parse(text, (k, v, c) => { if (typeof v === "number" && !(c && typeof c.source === "string")) exact = false; return v; });
    return { csharp: csharp(types, rootIsArray), typescript: typescript(types, rootIsArray), types: types.length, exact };
  }

  return { generate, pascal };
})();
