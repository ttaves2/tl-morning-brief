// Structured outputs schema checker: a JSON Schema meant for Azure OpenAI structured outputs (response_format json_schema,
// the Responses API's text.format, or a function's parameters with strict: true) checked against the subset Microsoft Learn
// documents: "How to use structured outputs" (updated 2026-08-24, read 2026-11-23), section "JSON Schema support and
// limitations". Reads a bare schema, a json_schema block, a function definition, or a whole Chat Completions or Responses
// request. JSON with comments is accepted (jsonc.js).
window.StructuredOutputs = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/structured-outputs";
  const SRC = {
    types: `${LEARN}#supported-types`,
    required: `${LEARN}#all-fields-must-be-required`,
    nesting: `${LEARN}#nesting-depth`,
    additional: `${LEARN}#always-set-additionalproperties-false-in-objects`,
    keywords: `${LEARN}#unsupported-type-specific-keywords`,
    anyOf: `${LEARN}#nested-schemas-using-anyof-must-adhere-to-the-overall-json-schema-subset`,
    defs: `${LEARN}#definitions-are-supported`,
    functions: `${LEARN}#function-calling-with-structured-outputs`,
    api: `${LEARN}#api-support`
  };
  const MAX_PROPERTIES = 100, MAX_DEPTH = 5;
  const TYPES = new Set(["string", "number", "boolean", "integer", "object", "array", "null"]);
  const UNSUPPORTED = {
    string: ["minLength", "maxLength", "pattern", "format"],
    number: ["minimum", "maximum", "multipleOf"],
    integer: ["minimum", "maximum", "multipleOf"],
    object: ["patternProperties", "unevaluatedProperties", "propertyNames", "minProperties", "maxProperties"],
    array: ["unevaluatedItems", "contains", "minContains", "maxContains", "minItems", "maxItems", "uniqueItems"]
  };
  // Combinators and conditionals outside the documented subset (Learn lists anyOf as the one supported).
  const OTHER_COMBINATORS = ["allOf", "oneOf", "not", "if", "then", "else", "dependentRequired", "dependentSchemas"];
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const typesOf = s => Array.isArray(s.type) ? s.type : s.type !== undefined ? [s.type] : [];
  const pointer = parts => parts.length ? "/" + parts.map(p => String(p).replace(/~/g, "~0").replace(/\//g, "~1")).join("/") : "(root)";

  // Find the schemas in whatever was pasted: [{ label, schema, strict }], plus request-level facts.
  function schemasIn(doc) {
    const found = [], notes = [];
    const fnDef = (f, label) => isObj(f) && isObj(f.parameters) ? found.push({ label: `${label} ${f.name || "(unnamed)"}`, schema: f.parameters, strict: f.strict === true, kind: "function" }) : 0;
    const jsonSchema = (j, label) => isObj(j) && isObj(j.schema) ? found.push({ label: `${label} ${j.name || "(unnamed)"}`, schema: j.schema, strict: j.strict === true, kind: "response" }) : 0;
    if (!isObj(doc)) return { found, notes };
    if (isObj(doc.response_format) && doc.response_format.type === "json_schema") jsonSchema(doc.response_format.json_schema, "response_format");
    if (isObj(doc.text) && isObj(doc.text.format) && doc.text.format.type === "json_schema") jsonSchema(doc.text.format, "text.format");
    if (Array.isArray(doc.tools)) doc.tools.forEach(t => isObj(t) && (isObj(t.function) ? fnDef(t.function, "tool") : t.type === "function" ? fnDef(t, "tool") : 0));
    if (Array.isArray(doc.functions)) doc.functions.forEach(f => fnDef(f, "function"));
    const request = found.length > 0;
    if (!request) {
      if (isObj(doc.json_schema)) jsonSchema(doc.json_schema, "json_schema");
      else if (isObj(doc.schema) && (doc.name !== undefined || doc.strict !== undefined)) jsonSchema(doc, "json_schema");
      else if (isObj(doc.parameters) && (doc.name !== undefined || doc.strict !== undefined)) fnDef(doc, "function");
      else if (isObj(doc.function) && isObj(doc.function.parameters)) fnDef(doc.function, "tool");
      else if ("type" in doc || "properties" in doc || "anyOf" in doc || "$defs" in doc || "$schema" in doc) found.push({ label: "schema", schema: doc, strict: true, kind: "bare" });
    }
    return { found, notes, request };
  }

  function analyze(text) {
    let doc;
    try { doc = JSON.parse(window.Jsonc ? Jsonc.strict(String(text ?? "").replace(/^\uFEFF/, "")) : text); }
    catch (e) { throw new Error(`Not JSON: ${e.message}. Paste a JSON Schema, a json_schema block, a function definition or a request body.`); }
    const { found, request } = schemasIn(doc);
    if (!found.length) throw new Error("No schema found. Paste a JSON Schema, response_format.json_schema, text.format, a function definition with parameters, or a whole request.");
    const findings = [], rows = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });

    for (const { label, schema, strict, kind } of found) {
      const at = parts => `${label} · ${pointer(parts)}`;
      if (!strict && kind !== "bare")
        add("info", at([]), `strict is not true, so the model treats this schema as guidance and can return JSON that does not match it. Set "strict": true to get structured outputs.`, kind === "function" ? SRC.functions : SRC.required);
      const rootTypes = typesOf(schema);
      if (schema.anyOf && !rootTypes.length) add("high", at([]), `The root is an anyOf. Learn: root objects can't be the anyOf type; wrap the choice in an object property.`, SRC.types);
      else if (!rootTypes.includes("object") || rootTypes.length > 1) add("high", at([]), `The root is ${rootTypes.length ? `type ${JSON.stringify(schema.type)}` : "untyped"}; structured outputs need an object at the root.`, SRC.types);
      const defs = { ...(isObj(schema.definitions) ? schema.definitions : {}), ...(isObj(schema.$defs) ? schema.$defs : {}) };
      let properties = 0, deepest = 0;

      // depth counts objects: the root object is level 1, an object property of it level 2, and so on.
      const walk = (s, parts, depth) => {
        if (!isObj(s)) return;
        if (typeof s.$ref === "string") {
          const ref = s.$ref;
          const m = /^#\/(\$defs|definitions)\/(.+)$/.exec(ref);
          if (ref !== "#" && !m) add("high", at(parts), `$ref "${ref}" points outside the schema. Only internal references (#, #/$defs/…) can be used.`, SRC.defs);
          else if (m && !(m[2].replace(/~1/g, "/").replace(/~0/g, "~") in defs)) add("high", at(parts), `$ref "${ref}" names a definition that is not in $defs.`, SRC.defs);
          return;   // recursion is supported; a reference is checked where it is defined
        }
        const types = typesOf(s);
        for (const t of types) if (!TYPES.has(t)) add("high", at(parts), `"${t}" is not a JSON Schema type. Use string, number, integer, boolean, object, array or null.`, SRC.types);
        for (const k of OTHER_COMBINATORS) if (k in s) add("high", at(parts), `${k} is outside the supported subset; Learn lists anyOf as the combinator to use.`, SRC.types);
        // Keywords by type: a property with no type is judged by the keywords it carries.
        const kinds = types.length ? types : Object.keys(UNSUPPORTED).filter(t => UNSUPPORTED[t].some(k => k in s));
        const bad = [...new Set(kinds.flatMap(t => (UNSUPPORTED[t] || []).filter(k => k in s)))];
        if (bad.length) add("high", at(parts), `${bad.join(", ")} ${bad.length === 1 ? "is" : "are"} not supported${types.length ? ` on ${types.filter(t => UNSUPPORTED[t]).join("/")}` : ""}. Move the rule into the description, and check it in code after the response arrives.`, SRC.keywords);
        const isObject = types.includes("object") || (!types.length && isObj(s.properties));
        if (isObject) {
          const level = depth + 1;
          deepest = Math.max(deepest, level);
          if (level === MAX_DEPTH + 1) add("high", at(parts), `This object is nested ${level} levels deep (the root object is level 1). Learn allows up to ${MAX_DEPTH}.`, SRC.nesting);
          const props = isObj(s.properties) ? Object.keys(s.properties) : [];
          properties += props.length;
          if (s.additionalProperties !== false)
            add("high", at(parts), `additionalProperties is ${s.additionalProperties === undefined ? "not set" : JSON.stringify(s.additionalProperties)}; every object must say "additionalProperties": false.`, SRC.additional);
          const req = Array.isArray(s.required) ? s.required : [];
          const missing = props.filter(p => !req.includes(p));
          if (missing.length)
            add("high", at(parts), `Not in required: ${missing.join(", ")}. Every property must be required; make an optional one nullable instead ("type": ["string", "null"]).`, SRC.required);
          const extra = req.filter(r => !props.includes(r));
          if (extra.length) add("warn", at(parts), `required lists ${extra.join(", ")}, which ${extra.length === 1 ? "is" : "are"} not in properties.`, SRC.required);
          for (const p of props) walk(s.properties[p], [...parts, "properties", p], level);
        }
        if (s.items !== undefined) walk(Array.isArray(s.items) ? null : s.items, [...parts, "items"], depth);
        // Tuples, in the 2020-12 form (prefixItems) or the older one (items as an array).
        if (Array.isArray(s.prefixItems) || Array.isArray(s.items)) add("high", at(parts), `${Array.isArray(s.items) ? "items as an array" : "prefixItems"} (a tuple) is outside the supported subset. Use an object with named properties.`, SRC.types);
        if (Array.isArray(s.anyOf)) s.anyOf.forEach((x, i) => walk(x, [...parts, "anyOf", i], depth));
        if (s.enum !== undefined && !Array.isArray(s.enum)) add("high", at(parts), `enum must be an array of values.`, SRC.types);
      };
      walk(schema, [], 0);
      for (const [name, d] of Object.entries(defs)) walk(d, [schema.$defs && name in schema.$defs ? "$defs" : "definitions", name], 0);
      if (properties > MAX_PROPERTIES) add("high", at([]), `${properties} object properties in total; Learn allows up to ${MAX_PROPERTIES}.`, SRC.nesting);
      rows.push({ label, strict: kind === "bare" ? "(not shown)" : strict ? "true" : "false", properties, depth: deepest, definitions: Object.keys(defs).length });
    }

    if (request && found.some(f => f.kind === "function" && f.strict) && doc.parallel_tool_calls !== false)
      add("warn", "request · parallel_tool_calls", `Strict functions with parallel_tool_calls ${doc.parallel_tool_calls === undefined ? "left at its default" : JSON.stringify(doc.parallel_tool_calls)}. Learn: structured outputs are not supported with parallel function calls; set "parallel_tool_calls": false.`, SRC.functions);

    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level]);
    return { rows, findings };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, MAX_PROPERTIES, MAX_DEPTH };
})();
