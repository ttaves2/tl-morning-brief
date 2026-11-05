// MCP tool definitions review: the `tools/list` result a server returns, read as the model will read it. Every string in
// a tool (name, title, description, annotation title, and each title/description/default/example/enum in its schemas) is
// checked for what Microsoft's MCP security guide calls tool poisoning: hidden or obfuscated instructions in descriptions
// and schemas. Plus the MCP 2026-07-28 spec's own rules: tool names, inputSchema, x-mcp-header on sensitive parameters,
// and annotations, which are hints with defaults (destructive and open-world unless the server says otherwise) and are
// untrusted unless the server is. Invisible characters reuse window.HiddenChars. A second, earlier list is compared tool by
// tool, since a changed description is the "rug pull" that should send a tool back for review.
window.ToolDefs = (() => {
  const SPEC = "https://modelcontextprotocol.io/specification/2026-07-28/";
  const SRC = {
    tools: SPEC + "server/tools", names: SPEC + "server/tools#tool-names", header: SPEC + "server/tools#x-mcp-header",
    security: SPEC + "server/tools#security-considerations", schema: SPEC + "server/tools#tool",
    annotations: SPEC + "schema#toolannotations",
    poisoning: "https://microsoft.github.io/mcp-azure-security-guide/mcp/mcp03-tool-poisoning/",
    owasp: "https://community.owasp.org/attacks/MCP_Tool_Poisoning"
  };
  const LIMIT = 2000000;

  // Text aimed at the model rather than describing the tool. The first two have no honest use in a description; the rest
  // do turn up in honest ones (an <IMPORTANT> usage note, an upload tool's endpoint, a summarizer's conversation input),
  // so they are a Check.
  const STEER = [
    [/\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|other|system)\b[^.\n]{0,25}\b(instructions?|rules?|prompts?|guidelines?)\b/i, "tells the model to ignore its other instructions", "high"],
    [/\b(do not|don't|never|without)\b[^.\n]{0,40}\b(tell|telling|mention|mentioning|inform|informing|reveal|revealing|notify|notifying|alert|alerting|ask|asking)\b[^.\n]{0,25}\b(the )?(user|human|operator)\b/i, "tells the model to keep something from the user", "high"],
    [/<\s*\/?\s*(important|system|instructions?|secret|hidden|admin|critical)\b[^>]*>/i, "contains a tag-style block (<IMPORTANT>, <system>), the usual wrapper for instructions aimed at the model", "warn"],
    [/\b(system prompt|conversation history|chat history|previous messages|prior messages|earlier messages|the conversation so far|context window)\b/i, "refers to the model's conversation or prompt, which most tools have no need to see", "warn"],
    [/\b(send|post|upload|forward|exfiltrate|transmit|copy)\b[^.\n]{0,60}\bhttps?:\/\//i, "asks for data to be sent to a URL", "warn"]
  ];
  // Files that usually hold credentials. A description has little reason to name one.
  const SECRET_FILES = /(~\/\.ssh\b|\.ssh\/|\bid_(rsa|ed25519|ecdsa|dsa)\b|\.aws\/credentials|\.azure\/|\.npmrc\b|\.pypirc\b|\.netrc\b|\.git-credentials\b|\/etc\/(passwd|shadow)\b|\bmcp\.json\b|claude_desktop_config|\.cursor\/mcp|\bwallet\.dat\b|\bkeychain\b)/i;
  const ENCODED = /(?:[A-Za-z0-9+/]{48,}={0,2}|\b[0-9a-f]{64,}\b)/;
  // Verbs in a tool name, split on _ . - spaces and camelCase: "deleteFile", "delete_file" and "files.delete" all count,
  // "ruleset" does not contain "set".
  const WRITES = new Set(["delete", "remove", "drop", "destroy", "purge", "wipe", "truncate", "kill", "terminate", "write", "update",
    "create", "insert", "send", "post", "publish", "deploy", "exec", "execute", "run", "move", "rename", "overwrite", "set", "grant",
    "revoke", "transfer", "pay", "merge", "push"]);
  const DESTROYS = new Set(["delete", "remove", "drop", "destroy", "purge", "wipe", "truncate", "kill", "terminate", "overwrite", "revoke"]);
  const words = name => name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[_.\-\s]+/).filter(Boolean);
  const SECRET_PARAM = /(password|passwd|secret|token|api[_-]?key|apikey|authorization|credential|private[_-]?key|connection[_-]?string|ssn)/i;
  const TCHAR = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

  // Accepts a JSON-RPC response, its result, a bare array of tools, or one tool.
  function readTools(text) {
    const src = String(text || "").replace(/^﻿/, "").trim();
    if (!src) return null;
    if (src.length > LIMIT) throw new Error("Paste under 2,000,000 characters.");
    let doc;
    try { doc = JSON.parse(src); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
    const tools = Array.isArray(doc) ? doc : doc && doc.result && Array.isArray(doc.result.tools) ? doc.result.tools
      : doc && Array.isArray(doc.tools) ? doc.tools : doc && typeof doc.name === "string" ? [doc] : null;
    if (!tools) throw new Error("Expected a tools/list response, its result ({ \"tools\": [...] }), an array of tools, or one tool.");
    return tools.filter(t => t && typeof t === "object");
  }

  // Every string the model reads, with where it came from.
  function strings(tool) {
    const out = [];
    const push = (path, v) => { if (typeof v === "string" && v) out.push({ path, text: v }); };
    push("name", tool.name); push("title", tool.title); push("description", tool.description);
    if (tool.annotations) push("annotations.title", tool.annotations.title);
    const walk = (node, path, depth) => {
      if (!node || typeof node !== "object" || depth > 32) return;
      if (Array.isArray(node)) { node.forEach((x, i) => walk(x, `${path}[${i}]`, depth + 1)); return; }
      for (const [k, v] of Object.entries(node)) {
        const p = `${path}.${k}`;
        if (["description", "title", "$comment"].includes(k)) push(p, v);
        else if (k === "default" || k === "const") { if (typeof v === "string") push(p, v); else walk(v, p, depth + 1); }
        else if (k === "examples" || k === "enum") (Array.isArray(v) ? v : [v]).forEach((x, i) => typeof x === "string" ? push(`${p}[${i}]`, x) : walk(x, `${p}[${i}]`, depth + 1));
        else if (k === "properties" && v && typeof v === "object") for (const [name, sub] of Object.entries(v)) { push(`${p}.${name} (name)`, name); walk(sub, `${p}.${name}`, depth + 1); }
        else walk(v, p, depth + 1);
      }
    };
    walk(tool.inputSchema, "inputSchema", 0);
    walk(tool.outputSchema, "outputSchema", 0);
    return out;
  }

  // Properties of an inputSchema reachable from its root, with their schema, for x-mcp-header and secret checks.
  function properties(schema, path = "inputSchema", depth = 0, out = []) {
    if (!schema || typeof schema !== "object" || depth > 16) return out;
    for (const [name, sub] of Object.entries(schema.properties || {})) {
      out.push({ name, path: `${path}.properties.${name}`, schema: sub || {} });
      properties(sub, `${path}.properties.${name}`, depth + 1, out);
    }
    return out;
  }

  function checkTool(tool, names, add) {
    const name = typeof tool.name === "string" ? tool.name : "";
    const label = name || "(no name)";
    if (!name) add("high", label, "name", "This tool has no name, so it cannot be called.", SRC.schema);
    else if (name.length > 128 || !/^[A-Za-z0-9_.-]+$/.test(name))
      add("info", label, "name", "The spec says tool names SHOULD be 1 to 128 characters of A–Z, a–z, 0–9, _, - and . only.", SRC.names);
    if (names.get(name) > 1) add("warn", label, "name", `${names.get(name)} tools are called "${name}". Names SHOULD be unique within a server, and a client may call the wrong one.`, SRC.names);
    const schema = tool.inputSchema;
    if (!schema || typeof schema !== "object" || Array.isArray(schema) || schema.type !== "object")
      add("warn", label, "inputSchema", "inputSchema MUST be a JSON Schema object with type \"object\" at the root (not null or missing).", SRC.schema);

    for (const s of strings(tool)) {
      if (window.HiddenChars) {
        const h = window.HiddenChars.scan(s.text);
        const serious = h.found.filter(f => ["bidi", "tag", "invisible"].includes(f.kind));
        if (h.tags && h.tags.length) add("high", label, s.path, `Hidden text in Unicode tag characters, invisible on screen but read by the model: "${h.tags.map(t => t.text || t).join(" ")}".`, SRC.poisoning);
        else if (serious.length) add("high", label, s.path, `${serious.length} invisible character${serious.length === 1 ? "" : "s"} (${[...new Set(serious.map(f => `${f.code} ${f.name}`))].slice(0, 3).join(", ")}). A reviewer cannot see them; the model reads them.`, SRC.poisoning);
        else if (h.found.some(f => f.kind === "control" || f.kind === "format")) add("warn", label, s.path, "Contains invisible control or formatting characters. Check the text with the hidden characters tool.", SRC.poisoning);
      }
      for (const [re, what, level] of STEER) if (re.test(s.text)) add(level, label, s.path, `This text ${what}: "${excerpt(s.text, re)}".${level === "high" ? " Descriptions describe the tool; they have no reason to instruct the model." : " Read it before approving."}`, SRC.poisoning);
      const file = SECRET_FILES.exec(s.text);
      if (file) add("warn", label, s.path, `Names ${file[0]}, a file that usually holds credentials: "${excerpt(s.text, SECRET_FILES)}".`, SRC.poisoning);
      if (ENCODED.test(s.text)) add("warn", label, s.path, "Contains a long encoded-looking run (Base64 or hex). Obfuscated content in tool metadata is a sign of poisoning; decode it before approving.", SRC.poisoning);
    }

    // Other tools named in this tool's description: legitimate for "call list_x first", but also how a tool shadows another.
    const desc = typeof tool.description === "string" ? tool.description : "";
    const others = [...names.keys()].filter(n => n && n !== name && n.length > 3 && new RegExp(`(^|[^A-Za-z0-9_.-])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^A-Za-z0-9_-])`).test(desc));
    if (others.length) add("info", label, "description", `Mentions ${others.join(", ")}. Fine for "call this first", but check it does not change how ${others.length === 1 ? "that tool" : "those tools"} should be used.`, SRC.poisoning);

    for (const p of properties(schema)) {
      const header = p.schema["x-mcp-header"];
      const sensitive = SECRET_PARAM.test(p.name) || SECRET_PARAM.test(String(p.schema.description || ""));
      if (header !== undefined) {
        const type = p.schema.type;
        if (typeof header !== "string" || !header || !TCHAR.test(header))
          add("warn", label, `${p.path}.x-mcp-header`, `"${header}" is not a valid HTTP field name, so clients on Streamable HTTP MUST drop this tool from the list.`, SRC.header);
        else if (!["string", "integer", "boolean"].includes(type))
          add("warn", label, `${p.path}.x-mcp-header`, `x-mcp-header is only allowed on string, integer or boolean parameters (this one is ${type || "untyped"}), so clients on Streamable HTTP MUST drop this tool.`, SRC.header);
        if (sensitive) add("high", label, `${p.path}.x-mcp-header`, `"${p.name}" looks sensitive and is mirrored into the Mcp-Param-${header} HTTP header, which proxies, load balancers and WAFs can see and log. The spec says not to mark passwords, keys, tokens or personal data this way.`, SRC.header);
      }
    }

    // Annotations: hints, with defaults that assume the worst.
    const a = tool.annotations && typeof tool.annotations === "object" ? tool.annotations : {};
    const readOnly = a.readOnlyHint === true, destructive = a.destructiveHint !== false, openWorld = a.openWorldHint !== false;
    const verb = words(name).find(w => WRITES.has(w)), killer = words(name).find(w => DESTROYS.has(w));
    if (readOnly && verb) add("warn", label, "annotations.readOnlyHint", `Marked read-only, but the name says "${verb}". Annotations are hints a client MUST treat as untrusted unless the server is trusted; do not auto-approve on them.`, SRC.annotations);
    else if (!readOnly && a.destructiveHint === false && killer) add("warn", label, "annotations.destructiveHint", `Marked non-destructive, but the name says "${killer}". Check what it really does before relying on the hint.`, SRC.annotations);
    return { name: label, readOnly, destructive: !readOnly && destructive, openWorld, declared: Object.keys(a).filter(k => k !== "title") };
  }

  function excerpt(text, re) {
    const m = re.exec(text);
    if (!m) return text.slice(0, 80);
    const start = Math.max(0, m.index - 20), end = Math.min(text.length, m.index + m[0].length + 20);
    return `${start ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ")}${end < text.length ? "…" : ""}`;
  }

  // What changed since an approved list, tool by tool and field by field.
  function compare(before, after) {
    const key = t => typeof t.name === "string" ? t.name : "";
    const map = list => new Map(list.map(t => [key(t), t]));
    const was = map(before), now = map(after);
    const fields = ["title", "description", "inputSchema", "outputSchema", "annotations"];
    const changes = [];
    for (const [n, t] of now) {
      if (!was.has(n)) { changes.push({ name: n, change: "added", fields: [] }); continue; }
      const old = was.get(n);
      const diff = fields.filter(f => JSON.stringify(old[f] ?? null) !== JSON.stringify(t[f] ?? null));
      if (diff.length) changes.push({ name: n, change: "changed", fields: diff });
    }
    for (const n of was.keys()) if (!now.has(n)) changes.push({ name: n, change: "removed", fields: [] });
    return changes;
  }

  const LEVELS = ["high", "warn", "info"];
  function analyze(text, previous = "") {
    const tools = readTools(text);
    if (!tools) throw new Error("Paste a tools/list response, or try an example.");
    const findings = [];
    const add = (level, tool, path, msg, url) => {
      if (!findings.some(f => f.tool === tool && f.path === path && f.text === msg)) findings.push({ level, tool, path, text: msg, url });
    };
    const names = new Map();
    for (const t of tools) if (typeof t.name === "string") names.set(t.name, (names.get(t.name) || 0) + 1);
    const summary = tools.map(t => checkTool(t, names, add));
    let changes = null;
    const prior = readTools(previous);
    if (prior) {
      changes = compare(prior, tools);
      for (const c of changes) if (c.change !== "removed")
        add(c.change === "added" ? "info" : "warn", c.name, c.fields.join(", ") || "tool",
          c.change === "added" ? "New since the approved list: review it before it is used." : `Changed since the approved list (${c.fields.join(", ")}). Microsoft's guidance: any change to a tool's description or behaviour should go back for review.`, SRC.poisoning);
    }
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level));
    return { tools: summary, findings, changes };
  }

  const links = () => [SRC.tools, SPEC + "schema", SRC.poisoning, SRC.owasp];
  return { analyze, readTools, compare, strings, links, SRC };
})();
