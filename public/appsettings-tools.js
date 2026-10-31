// appsettings.json to environment variables and App Service app settings. Keys are flattened the way .NET's JSON
// configuration provider does it (JsonConfigurationFileParser): comments and trailing commas allowed, keys compared
// without case, an empty object read as null and an empty array as "". Names use "__" for ":", which Learn says every
// platform supports. Findings cover what does not survive the move; secrets reuse window.Redact.
window.AppSettings = (() => {
  const LIMIT = 500000;
  const CONFIG = "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/configuration/";
  const APPSVC = "https://learn.microsoft.com/en-us/azure/app-service/configure-common";
  const SRC = {
    keys: CONFIG + "#configuration-keys-and-values",
    arrays: CONFIG + "#how-hierarchical-configuration-data-is-organized",
    secrets: CONFIG + "#security-and-user-secrets",
    names: APPSVC + "#configure-app-settings",
    connections: APPSVC + "#configure-connection-strings",
    keyVault: "https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references",
    parser: "https://github.com/dotnet/runtime/blob/main/src/libraries/Microsoft.Extensions.Configuration.Json/src/JsonConfigurationFileParser.cs"
  };

  // Comments become spaces and trailing commas are dropped, outside strings, so positions (and lines) hold.
  function strict(text) {
    let out = "", lastComma = -1;
    for (let k = 0; k < text.length; k++) {
      const c = text[k];
      if (c === '"') {
        let j = k + 1;
        while (j < text.length && text[j] !== '"' && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
        out += text.slice(k, j + 1); k = j; lastComma = -1; continue;
      }
      if (c === "/" && text[k + 1] === "/") { let j = k; while (j < text.length && text[j] !== "\n") j++; out += " ".repeat(j - k); k = j - 1; continue; }
      if (c === "/" && text[k + 1] === "*") {
        const end = text.indexOf("*/", k + 2);
        if (end < 0) throw new Error("A /* comment is never closed.");
        out += text.slice(k, end + 2).replace(/[^\n]/g, " "); k = end + 1; continue;
      }
      if ((c === "}" || c === "]") && lastComma >= 0) out = out.slice(0, lastComma) + " " + out.slice(lastComma + 1);
      if (c === ",") lastComma = out.length; else if (!/\s/.test(c)) lastComma = -1;
      out += c;
    }
    return out;
  }

  // → [{ key, value (string or null), kind, line }] in document order, as the provider reads them.
  function flatten(text) {
    if (text.length > LIMIT) throw new Error("Paste a file under 500,000 characters.");
    const src = strict(text.replace(/^\uFEFF/, ""));
    if (!src.trim()) throw new Error("Paste an appsettings.json file.");
    try { JSON.parse(src); }
    catch (e) { throw new Error(`Not valid JSON, even allowing comments and trailing commas: ${e.message}`); }
    const tokens = [...src.matchAll(/"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:]+/g)];
    const lineAt = (() => { const starts = [0]; for (let k = 0; k < src.length; k++) if (src[k] === "\n") starts.push(k + 1); return pos => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; } return lo + 1; }; })();
    if (tokens[0][0] !== "{") throw new Error(`.NET reads only an object at the top level ("Top-level JSON element must be an object"); this file starts with ${tokens[0][0] === "[" ? "an array" : "a value"}.`);
    const out = [];
    let pos = 0;
    const path = [];
    function value(depth) {
      if (depth > 64) throw new Error("Nested more than 64 levels deep.");
      const t = tokens[pos++], line = lineAt(t.index), key = path.join(":");
      if (t[0] === "{" || t[0] === "[") {
        const end = t[0] === "{" ? "}" : "]";
        let n = 0;
        while (tokens[pos][0] !== end) {
          if (t[0] === "{") { path.push(JSON.parse(tokens[pos][0])); pos += 2; } else path.push(String(n));
          value(depth + 1); path.pop(); n++;
          if (tokens[pos][0] === ",") pos++;
        }
        pos++;
        if (!n && path.length) out.push(t[0] === "{" ? { key, value: null, kind: "empty object", line } : { key, value: "", kind: "empty array", line });
        return;
      }
      out.push(t[0][0] === '"' ? { key, value: JSON.parse(t[0]), kind: "string", line }
        : t[0] === "null" ? { key, value: null, kind: "null", line } : { key, value: t[0], kind: "value", line });
    }
    value(0);
    return out;
  }

  const name = key => key.replace(/:/g, "__");
  function analyze(text) {
    const all = flatten(text);
    const findings = [];
    const add = (level, line, where, text, url) => findings.push({ level, line, where, text, url });
    const seen = new Map(), settings = [];
    for (const e of all) {
      const lower = e.key.toLowerCase();
      // The provider throws on a second value for a key (case-insensitive); an empty object or array before it counts.
      if (seen.has(lower) && (e.kind === "string" || e.kind === "value" || e.kind === "null")) {
        add("high", e.line, e.key, `Duplicate key: ${seen.get(lower).key} (line ${seen.get(lower).line}) already set it, and keys are compared without case. .NET stops reading the file with "A duplicate key '${e.key}' was found", so the app fails at startup.`, SRC.parser);
        continue;
      }
      seen.set(lower, e);
      if (e.value === null) {
        add("info", e.line, e.key, `${e.kind === "null" ? "null" : "An empty object"} is read as a null value. Learn: null values can't be stored in configuration, and an app setting is always a string, so nothing is set for it.`, SRC.keys);
        continue;
      }
      const n = name(e.key);
      // Only names App Service accepts go into the output; the finding says why one is missing.
      if (!/^[A-Za-z0-9._]+$/.test(n))
        add("high", e.line, e.key, `App Service app setting names can contain only letters, digits, periods and underscores, so ${n} can't be set there (nor exported from bash) and is left out of the output. Rename the key, or set it another way such as Azure App Configuration.`, SRC.names);
      else settings.push({ key: e.key, name: n, value: e.value, line: e.line });
      if (/^[A-Za-z0-9._]+$/.test(n) && /\./.test(e.key))
        add("warn", e.line, e.key, `On Linux App Service and in custom containers, Learn says to replace a period with an underscore. The app then reads ${e.key.replace(/\./g, "_")}, a different key, so this setting would not override ${e.key}. On Windows the name works as shown.`, SRC.names);
      if (e.key.split(":").some(s => s.includes("__")))
        add("warn", e.line, e.key, `The key already contains "__", which .NET reads back from an environment variable as ":". Set as ${n}, it becomes ${n.replace(/__/g, ":")}, not ${e.key}.`, SRC.keys);
      if (window.Redact && e.value) {
        const last = e.key.split(":").pop();
        const hit = window.Redact.redact(`"${last}": ${JSON.stringify(e.value)}`).found[0];
        if (hit) add("high", e.line, e.key, `${hit.kind} in the file (${hit.length} characters). Learn: never store secrets in plain-text configuration files. Use user secrets while developing and a Key Vault reference in App Service (@Microsoft.KeyVault(SecretUri=…)), or a managed identity so there is no secret.`, SRC.keyVault);
      }
    }
    const arrays = all.filter(e => /:\d+(?::|$)/.test(e.key));
    if (arrays.length) add("info", arrays[0].line, "arrays", "Arrays become numbered keys (Name__0, Name__1). A later source with fewer items does not remove the rest: Learn warns array values can be unexpectedly overwritten, so set every index you mean.", SRC.arrays);
    const conns = settings.filter(s => /^connectionstrings:/i.test(s.key));
    if (conns.length) add("info", conns[0].line, "ConnectionStrings", "Set as app settings, ConnectionStrings__Name works for .NET. App Service's separate Connection strings list adds a type prefix instead (SQLAZURECONNSTR_ and others); Learn says to choose Custom there for PostgreSQL, Service Bus, Event Hubs, Cosmos DB, Redis and Notification Hubs because of a .NET issue.", SRC.connections);
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level) || x.line - y.line);
    return { settings, findings };
  }
  const LEVELS = ["high", "warn", "info"];

  // Output formats, each escaping values for its target.
  const FORMATS = {
    appservice: { label: "App Service (Advanced edit JSON)", write: s => JSON.stringify(s.map(x => ({ name: x.name, value: x.value, slotSetting: false })), null, 2) },
    bicep: { label: "Bicep (siteConfig.appSettings)", write: s => "appSettings: [\n" + s.map(x => `  {\n    name: '${bicep(x.name)}'\n    value: '${bicep(x.value)}'\n  }`).join("\n") + "\n]" },
    bash: { label: "bash", write: s => s.map(x => /^[A-Za-z_][A-Za-z0-9_]*$/.test(x.name) ? `export ${x.name}='${x.value.replace(/'/g, "'\\''")}'` : `# bash cannot export ${x.name} (a period in the name); run: env '${x.name}=…' dotnet run`).join("\n") },
    powershell: { label: "PowerShell", write: s => s.map(x => `\${env:${x.name}} = '${x.value.replace(/'/g, "''")}'`).join("\n") }
  };
  function bicep(v) { return v.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/\$\{/g, "\\${"); }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { flatten, analyze, FORMATS, links, LIMIT };
})();
