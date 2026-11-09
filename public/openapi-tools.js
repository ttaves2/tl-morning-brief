// OpenAPI to API Management: what an import does with an OpenAPI document, from Microsoft Learn's "API import restrictions and
// known issues" (MicrosoftDocs/azure-docs 4a74bf2, read 2026-11-09). JSON is read with JSON.parse; YAML by the Actions
// checker's parser (actions-tools.js, ActionsWorkflow.parse), loaded rather than copied. Nothing is fetched: external $refs
// are reported, never followed.
window.OpenApiImport = (() => {
  const DOC = "https://learn.microsoft.com/en-us/azure/api-management/api-management-api-import-restrictions";
  const SRC = {
    during: DOC + "#api-management-during-openapi-import", general: DOC + "#open-api-general", v2: DOC + "#open-api-v2",
    v3: DOC + "#open-api-v3", add: DOC + "#add-new-api-via-openapi-import", update: DOC + "#update-an-existing-api-via-openapi-import",
    policies: "https://learn.microsoft.com/en-us/azure/api-management/validate-jwt-policy",
    aspnet: "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/aspnetcore-openapi#customize-the-openapi-version-of-a-generated-document",
    aspnet32: "https://learn.microsoft.com/en-us/aspnet/core/breaking-changes/11/openapi-version-default-3-2"
  };
  const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
  const NO_BODY = new Set(["get", "head", "options"]);
  const UNSUPPORTED_COMPONENTS = ["responses", "parameters", "examples", "requestBodies", "headers", "links", "callbacks"];
  const UNSUPPORTED_OP = ["externalDocs", "callbacks", "servers", "deprecated"];
  const UNSUPPORTED_PARAM = ["allowEmptyValue", "allowReserved", "deprecated"];
  const SUPPORTED_X = new Set(["x-ms-paths", "x-servers"]);
  const INLINE_LIMIT = 4 * 1024 * 1024;
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const truthy = v => v === true || String(v).toLowerCase() === "true";
  const list = (a, n = 5) => a.length <= n ? a.join(", ") : `${a.slice(0, n).join(", ")} and ${a.length - n} more`;
  const plural = (n, w, ws = w + "s") => `${n} ${n === 1 ? w : ws}`;

  // API Management's operationId normalization, as Learn states it: lower case, each run of non-alphanumerics to one dash,
  // dashes trimmed, truncated to 76 characters (the last four of 80 are kept for a -1 … -999 suffix).
  const normalize = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 76);

  function parse(text) {
    const src = String(text || "");
    if (!src.trim()) throw new Error("Paste an OpenAPI document (JSON or YAML).");
    if (/^\s*[{[]/.test(src)) {
      try { return { doc: JSON.parse(src), format: "json" }; }
      catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
    }
    try { return { doc: window.ActionsWorkflow.parse(src), format: "yaml" }; }
    catch (e) { throw new Error(`Not YAML this tool can read: ${e.message.replace("Paste a workflow", "Paste a document")}`); }
  }

  function analyze(text) {
    const { doc, format } = parse(text);
    if (!isObj(doc)) throw new Error("This is not an OpenAPI document: the top level is not an object.");
    const v2 = doc.swagger != null, version = String(v2 ? doc.swagger : doc.openapi ?? "");
    if (!version || doc.paths === undefined && !v2 && !doc.openapi) throw new Error("This is not an OpenAPI document: there is no openapi or swagger field.");
    const findings = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });

    // ---- Version and size.
    if (v2) {
      if (!/^2(\.0)?$/.test(version)) add("warn", "swagger", `swagger is "${version}"; the only version 2 is "2.0".`, SRC.v2);
      if (format === "yaml") add("warn", "swagger", "API Management's \"OpenAPI version 2 support is limited to JSON format only\": convert this YAML to JSON before importing, or move to OpenAPI 3.0.", SRC.v2);
    } else {
      const m = /^3\.(\d+)\.(\d+)/.exec(version);
      if (!m || +m[1] > 1) add("warn", "openapi", `openapi ${version} is not a version API Management lists: it supports 2.0, 3.0.x up to 3.0.3, and 3.1 for import only.${m && m[1] === "2"
        ? " ASP.NET Core writes 3.2 by default from .NET 11; set options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_0 in AddOpenApi for the document you import." : ""}`, m && m[1] === "2" ? SRC.aspnet32 : SRC.general);
      else if (m[1] === "1") add("info", "openapi", `OpenAPI ${version} is "import-compatible only, not feature-compatible": most 3.1-specific constructs "are not processed or enforced", and are ignored, downgraded to 3.0 behaviour or removed. For full fidelity Learn suggests 2.0 or 3.0.x. ASP.NET Core 10 writes 3.1 by default; options.OpenApiVersion = OpenApiSpecVersion.OpenApi3_0 in AddOpenApi writes 3.0.`, SRC.aspnet);
      else if (+m[2] > 3) add("info", "openapi", `API Management supports 3.0.x "up to version 3.0.3"; this is ${version}.`, SRC.general);
    }
    if (text.length > INLINE_LIMIT / 4 && new TextEncoder().encode(text).length > INLINE_LIMIT)
      add("warn", "document", "The document is over 4 MB, API Management's limit for an inline import. Import it from a URL API Management can reach instead.", SRC.general);

    // ---- $refs: local ones resolve; external files cannot be imported.
    const external = new Set();
    const lookup = ref => {
      if (typeof ref !== "string" || !ref.startsWith("#/")) return undefined;
      let node = doc;
      for (const part of ref.slice(2).split("/").map(p => decodeURIComponent(p).replace(/~1/g, "/").replace(/~0/g, "~"))) {
        if (node == null || typeof node !== "object") return undefined;
        node = node[part];
      }
      return node;
    };
    const deref = v => { for (let i = 0; i < 20 && isObj(v) && typeof v.$ref === "string"; i++) { const r = lookup(v.$ref); if (r === undefined) break; v = r; } return v; };
    const xUsed = new Set(), unresolved = new Set();
    let visited = 0;
    (function walk(v, depth) {
      if (++visited > 200000 || depth > 60) return;
      if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
      if (!isObj(v)) return;
      for (const [k, x] of Object.entries(v)) {
        if (k === "$ref" && typeof x === "string") {
          if (!x.startsWith("#")) external.add(x);
          else if (lookup(x) === undefined) unresolved.add(x);
        } else if (k.startsWith("x-") && depth < 12 && k !== "x-ms-paths" && k !== "x-servers") xUsed.add(k);
        else if (SUPPORTED_X.has(k)) xUsed.add(k);
        walk(x, depth + 1);
      }
    })(doc, 0);
    if (external.size) add("warn", "$ref", `${external.size === 1 ? "A $ref points" : `${external.size} $refs point`} to another file (${list([...external].map(r => `"${r}"`), 3)}). API Management's import "can't reference external files": bundle the document into one file first.`, SRC.general);
    if (unresolved.size) add("warn", "$ref", `${unresolved.size === 1 ? "A $ref points" : `${unresolved.size} $refs point`} to nothing in this document: ${list([...unresolved], 3)}.`, SRC.general);

    // ---- Schemas that refer to themselves, directly or through others.
    const schemas = v2 ? (isObj(doc.definitions) ? doc.definitions : {}) : (isObj(doc.components?.schemas) ? doc.components.schemas : {});
    const prefix = v2 ? "#/definitions/" : "#/components/schemas/";
    const edges = new Map();
    for (const [name, s] of Object.entries(schemas)) {
      const out = new Set();
      (function refs(v, d) {
        if (d > 40) return;
        if (Array.isArray(v)) v.forEach(x => refs(x, d + 1));
        else if (isObj(v)) for (const [k, x] of Object.entries(v)) {
          if (k === "$ref" && typeof x === "string" && x.startsWith(prefix)) out.add(decodeURIComponent(x.slice(prefix.length)).replace(/~1/g, "/").replace(/~0/g, "~"));
          else refs(x, d + 1);
        }
      })(s, 0);
      edges.set(name, out);
    }
    const recursive = new Set();
    for (const start of edges.keys()) {
      // Is start reachable from itself?
      const seen = new Set(), stack = [...edges.get(start)];
      while (stack.length) {
        const n = stack.pop();
        if (n === start) { recursive.add(start); break; }
        if (seen.has(n) || !edges.has(n)) continue;
        seen.add(n); stack.push(...edges.get(n));
      }
    }
    if (recursive.size) add("warn", "schemas", `${recursive.size === 1 ? "A schema refers to itself" : `${recursive.size} schemas refer to themselves`}, directly or through others: ${list([...recursive])}. API Management "doesn't support definitions defined recursively". Microsoft's own Document Intelligence spec has such cycles and still imports, so check how these schemas look after import, and break the cycle (children as an array of IDs, say) if a validate-content policy or the developer portal needs them.`, SRC.general);

    // ---- Servers.
    let server = "";
    if (!v2) {
      const servers = Array.isArray(doc.servers) ? doc.servers.filter(isObj).map(s => String(s.url ?? "")) : [];
      const https = servers.filter(u => /^https:\/\//i.test(u));
      server = https[0] || "";
      if (servers.length && !https.length) add("warn", "servers", `No server URL is HTTPS (${list(servers.map(u => `"${u}"`), 3)}). Learn: "If there aren't any HTTPS URLs, the server URL is empty", so set the backend's web service URL by hand after importing.${servers.some(u => u.startsWith("/")) ? " A relative URL is only completed when the document is imported from a URL." : ""}`, SRC.v3);
      else if (https.length > 1) add("info", "servers", `${https.length} HTTPS servers: API Management "uses the first HTTPS URL it finds", ${https[0]}. The others are dropped.`, SRC.v3);
      if (/\{[^}]+\}/.test(server)) add("warn", "servers", `The server URL API Management would use, ${server}, has {variables}; server templating is not supported, so the backend URL is imported with the braces in it.`, SRC.v3);
    }

    // ---- Security: documented, but not enforced by API Management.
    const schemeMap = v2 ? (isObj(doc.securityDefinitions) ? doc.securityDefinitions : {}) : (isObj(doc.components?.securitySchemes) ? doc.components.securitySchemes : {});
    const schemes = Object.keys(schemeMap);
    // API Management's own export names its subscription key apiKeyHeader and apiKeyQuery.
    const apimExport = schemes.length > 0 && schemes.every(k => (k === "apiKeyHeader" || k === "apiKeyQuery") && isObj(schemeMap[k]) && schemeMap[k].type === "apiKey");
    const anySecurity = Array.isArray(doc.security) && doc.security.length > 0;

    // ---- Operations.
    const rows = [], names = new Map();
    const bodyOnRead = [], cookie = [], form = [], queryStyle = [], requiredQuery = [], clash = [], undeclared = [], unused = [],
      longSummary = [], noId = [], inline = [], traceOps = [], opServers = [], opFields = new Set(), paramFields = new Set();
    let opSecurity = false;
    const paths = isObj(doc.paths) ? doc.paths : {};
    for (const [path, rawItem] of Object.entries(paths)) {
      const item = deref(rawItem);
      if (!isObj(item)) continue;
      if (Array.isArray(item.servers) && item.servers.length) opServers.push(path);
      const shared = Array.isArray(item.parameters) ? item.parameters : [];
      const template = [...path.matchAll(/\{([^}]+)\}/g)].map(m => m[1]);
      for (const method of METHODS) {
        const op = item[method];
        if (!isObj(op)) continue;
        const label = `${method.toUpperCase()} ${path}`;
        if (method === "trace") traceOps.push(label);
        for (const f of UNSUPPORTED_OP) if (op[f] !== undefined) { opFields.add(f); if (f === "servers") opServers.push(label); }
        if (op.security !== undefined) opSecurity = true;
        const id = op.operationId != null && String(op.operationId).trim() ? String(op.operationId) : "";
        const name = normalize(id || `${method}-${path}`);
        if (!id) noId.push(label);
        if (op.summary != null && String(op.summary).length > 300) longSummary.push(label);
        // Parameters: the operation's override the path item's with the same name and location.
        const params = new Map();
        for (const p of [...shared, ...(Array.isArray(op.parameters) ? op.parameters : [])].map(deref)) {
          if (!isObj(p)) continue;
          params.set(`${p.in}:${p.name}`, p);
        }
        const urlNames = new Map();
        for (const p of params.values()) {
          const where = String(p.in), pname = String(p.name);
          for (const f of UNSUPPORTED_PARAM) if (p[f] !== undefined) paramFields.add(f);
          if (where === "cookie") cookie.push(`${label} (${pname})`);
          if (where === "formData") form.push(`${label} (${pname})`);
          if (where === "body" && NO_BODY.has(method)) bodyOnRead.push(label);
          if (where === "query") {
            const style = p.style ?? "form", explode = p.explode ?? (style === "form");
            if (!v2 && (style !== "form" || !truthy(explode))) queryStyle.push(`${label} (${pname}: style ${style}, explode ${explode})`);
            if (truthy(p.required)) requiredQuery.push(`${label} (${pname})`);
          }
          if (where === "path" || (where === "query" && truthy(p.required))) {
            const k = pname.toLowerCase();
            if (urlNames.has(k) && urlNames.get(k) !== where) clash.push(`${label} (${pname})`);
            urlNames.set(k, where);
          }
          if (where === "path" && !template.includes(pname)) unused.push(`${label} (${pname})`);
        }
        for (const t of template) if (!params.has(`path:${t}`)) undeclared.push(`${label} ({${t}})`);
        if (!v2 && op.requestBody !== undefined && NO_BODY.has(method)) bodyOnRead.push(label);
        // Inline object schemas in request or response bodies.
        const bodies = [];
        if (!v2) {
          const rb = deref(op.requestBody);
          if (isObj(rb?.content)) bodies.push(...Object.values(rb.content));
          for (const r of Object.values(isObj(op.responses) ? op.responses : {})) { const rr = deref(r); if (isObj(rr?.content)) bodies.push(...Object.values(rr.content)); }
        } else {
          for (const p of params.values()) if (p.in === "body") bodies.push(p);
          for (const r of Object.values(isObj(op.responses) ? op.responses : {})) { const rr = deref(r); if (isObj(rr)) bodies.push(rr); }
        }
        const inlineObject = s => isObj(s) && !s.$ref && (isObj(s.properties) || (s.type === "array" && isObj(s.items) && !s.items.$ref && isObj(s.items.properties)));
        if (bodies.some(b => isObj(b) && inlineObject(b.schema))) inline.push(label);
        rows.push({ method: method.toUpperCase(), path, name, generated: !id, display: String(op.summary ?? "").trim() || id || name });
        if (!names.has(name)) names.set(name, []);
        names.get(name).push(rows[rows.length - 1]);
      }
    }
    // Duplicate resource names get -1, -2 … in import order.
    const renamed = [];
    for (const [name, rs] of names) if (rs.length > 1) rs.slice(1).forEach((r, i) => { r.name = `${name}-${i + 1}`; renamed.push(`${r.method} ${r.path} → ${r.name}`); });

    if (!rows.length) add("warn", "paths", "There are no operations under paths, so the import creates an API with nothing in it.", SRC.add);
    if (apimExport)
      add("info", "security", `apiKeyHeader and apiKeyQuery are the names API Management's export gives its subscription key, so this document probably came from API Management. The import ignores them ("Security definitions are ignored"); whether calls need a subscription key is the API's own setting. Learn: an exported definition is "Not intended to be imported into the same or different API Management service".`, SRC.v3.split("#")[0] + "#open-import-export-general");
    else if (schemes.length || anySecurity || opSecurity)
      add("warn", "security", `The document describes authentication (${schemes.length ? `schemes ${list(schemes, 4)}` : "security requirements"}), but API Management ignores it: "Security definitions are ignored". Importing does not make the gateway check any token or key. Enforce it with a validate-jwt or validate-azure-ad-token policy, subscription keys, or the backend itself.`, SRC.policies);
    if (noId.length) add("warn", "operationId", `${plural(noId.length, "operation has", "operations have")} no operationId (${list(noId, 3)}), so API Management names ${noId.length === 1 ? "it" : "them"} from the method and path. A later import matches existing operations by operationId, creates new ones for what does not match, and "All existing unmatched operations are deleted". Learn's guidance: "Specify operationId property for every operation" and never change it.`, SRC.update);
    if (renamed.length) add("warn", "operationId", `${plural(renamed.length, "operation gets", "operations get")} a -1, -2 … suffix because ${renamed.length === 1 ? "its" : "their"} normalized name is already taken: ${list(renamed, 3)}. Which one gets the suffix depends on import order, so make operationIds unique after lower-casing and replacing punctuation with dashes.`, SRC.add);
    if (longSummary.length) add("warn", "summary", `${plural(longSummary.length, "summary is", "summaries are")} over 300 characters (${list(longSummary, 3)}); the display name "is limited to 300 characters".`, SRC.add);
    if (bodyOnRead.length) add("warn", "requestBody", `${list(bodyOnRead, 3)} ${bodyOnRead.length === 1 ? "has" : "have"} a request body. "For GET, HEAD, and OPTIONS operations, API Management discards a request body parameter".`, SRC.during);
    if (clash.length) add("warn", "parameters", `A path and a required query parameter share a name (${list(clash, 3)}). API Management requires names "to be unique within the entire URL template", case-insensitively: rename one.`, SRC.general);
    if (unused.length) add("warn", "parameters", `Path parameters that are not in the path template: ${list(unused, 3)}. A defined URL parameter "Must be part of the URL template".`, SRC.general);
    if (undeclared.length) add("warn", "parameters", `Path template variables with no parameter defined: ${list(undeclared, 3)}. OpenAPI requires every path variable to be declared, with required: true.`, SRC.general);
    if (cookie.length) add("warn", "parameters", `Cookie parameters "aren't supported" and are dropped: ${list(cookie, 3)}. A policy can still read and validate the cookie.`, SRC.general);
    if (form.length) add("warn", "parameters", `formData parameters "aren't supported" in OpenAPI 2: ${list(form, 3)}. A policy can still validate the form body.`, SRC.v2);
    if (queryStyle.length) add("warn", "parameters", `Only the default query serialization (style: form, explode: true) is supported: ${list(queryStyle, 3)}.`, SRC.general);
    if (opServers.length) add("warn", "servers", `servers on a path or operation (${list(opServers, 3)}) are not supported; every operation goes to the API's one backend URL.`, SRC.v3);
    if (traceOps.length) add("warn", "trace", `TRACE operations are not supported: ${list(traceOps, 3)}.`, SRC.v3);
    if (requiredQuery.length) add("info", "parameters", `${plural(requiredQuery.length, "required query parameter becomes", "required query parameters become")} part of the operation's URL template by default (${list(requiredQuery, 3)}), so a request without ${requiredQuery.length === 1 ? "it" : "them"} matches no operation and gets 404. Turn off "Include query parameters in operation templates" (translateRequiredQueryParameters: query) to keep them as query parameters.`, SRC.during);
    if (inline.length) add("info", "schemas", `${plural(inline.length, "operation defines", "operations define")} a body schema inline (${list(inline, 3)}). Learn: "Inline schema definitions for API operations aren't supported"; define the schema under ${v2 ? "definitions" : "components/schemas"} and $ref it, so it is kept for validation policies.`, SRC.general);
    const comp = isObj(doc.components) ? UNSUPPORTED_COMPONENTS.filter(k => isObj(doc.components[k]) && Object.keys(doc.components[k]).length) : [];
    const ignored = [
      ...comp.map(k => `components.${k}`), ...[...opFields].filter(f => f !== "servers").map(f => `operation ${f}`),
      ...[...paramFields].map(f => `parameter ${f}`), ...(doc.externalDocs !== undefined ? ["externalDocs"] : []),
      ...(isObj(doc.info) && doc.info.summary !== undefined ? ["info.summary"] : [])
    ];
    if (!v2 && ignored.length) add("info", "document", `Fields API Management lists as not supported, which the import ignores or drops: ${list(ignored, 6)}.${comp.includes("parameters") || comp.includes("responses") ? " Shared parameters and responses are still resolved where operations $ref them." : ""}`, SRC.v3);
    const custom = [...xUsed].filter(k => !SUPPORTED_X.has(k));
    if (custom.length) add("info", "extensions", `Custom extensions are "ignored on import" and not kept for export: ${list(custom, 5)}. Only x-ms-paths and x-servers are supported.`, SRC.general);

    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level]);
    return { version: v2 ? `Swagger ${version}` : `OpenAPI ${version}`, format, title: String(doc.info?.title ?? ""), server, rows, findings };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, normalize, links, SRC };
})();
