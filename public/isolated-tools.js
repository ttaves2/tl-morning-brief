// Azure Functions: what an in-process C# project still has to change for the isolated worker model. Sources, read 2026-11-11 in
// the docs source (MicrosoftDocs/azure-docs fbf9102): "Migrate C# apps from the in-process model to the isolated worker model"
// (ms.date 2026-09-14) with its includes (project file for .NET 10, package replacement table, Program.cs, other code changes),
// "Differences between the isolated worker model and the in-process model", and the isolated worker guide's "Core SDK and package"
// (Azure.Functions.Sdk, minimum Microsoft.Azure.Functions.Worker per target). Project XML via ApimPolicy.parse, local.settings.json via
// jsonc.js, both loaded rather than copied. C# is read line by line with comments masked, not compiled.
window.IsolatedMigration = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/azure/azure-functions";
  const SRC = {
    migrate: `${LEARN}/migrate-dotnet-to-isolated-model`,
    v1: `${LEARN}/migrate-version-1-version-4`,
    project: `${LEARN}/migrate-dotnet-to-isolated-model#project-file`,
    packages: `${LEARN}/migrate-dotnet-to-isolated-model#package-references`,
    program: `${LEARN}/migrate-dotnet-to-isolated-model#programcs-file`,
    signature: `${LEARN}/migrate-dotnet-to-isolated-model#function-signature-changes`,
    httpio: `${LEARN}/migrate-dotnet-to-isolated-model#migrate-to-asynchronous-http-stream-io`,
    settings: `${LEARN}/migrate-dotnet-to-isolated-model#localsettingsjson-file`,
    azure: `${LEARN}/migrate-dotnet-to-isolated-model#update-your-function-app-in-azure`,
    differences: `${LEARN}/dotnet-isolated-in-process-differences`,
    sdk: `${LEARN}/dotnet-isolated-process-guide#core-sdk-and-package`,
    json: `${LEARN}/dotnet-isolated-process-guide#customizing-json-serialization`
  };
  // The migration guide's package table: in-process extension → isolated worker extension(s).
  const PACKAGES = {
    "microsoft.azure.webjobs.extensions.storage": ["Microsoft.Azure.Functions.Worker.Extensions.Storage.Blobs", "Microsoft.Azure.Functions.Worker.Extensions.Storage.Queues", "Microsoft.Azure.Functions.Worker.Extensions.Tables"],
    "microsoft.azure.webjobs.extensions.storage.blobs": ["Microsoft.Azure.Functions.Worker.Extensions.Storage.Blobs"],
    "microsoft.azure.webjobs.extensions.storage.queues": ["Microsoft.Azure.Functions.Worker.Extensions.Storage.Queues"],
    "microsoft.azure.webjobs.extensions.tables": ["Microsoft.Azure.Functions.Worker.Extensions.Tables"],
    "microsoft.azure.webjobs.extensions.cosmosdb": ["Microsoft.Azure.Functions.Worker.Extensions.CosmosDB"],
    "microsoft.azure.webjobs.extensions.documentdb": ["Microsoft.Azure.Functions.Worker.Extensions.CosmosDB"],
    "microsoft.azure.webjobs.extensions.servicebus": ["Microsoft.Azure.Functions.Worker.Extensions.ServiceBus"],
    "microsoft.azure.webjobs.extensions.eventhubs": ["Microsoft.Azure.Functions.Worker.Extensions.EventHubs"],
    "microsoft.azure.webjobs.extensions.eventgrid": ["Microsoft.Azure.Functions.Worker.Extensions.EventGrid"],
    "microsoft.azure.webjobs.extensions.signalrservice": ["Microsoft.Azure.Functions.Worker.Extensions.SignalRService"],
    "microsoft.azure.webjobs.extensions.durabletask": ["Microsoft.Azure.Functions.Worker.Extensions.DurableTask"],
    "microsoft.durabletask.sqlserver.azurefunctions": ["Microsoft.Azure.Functions.Worker.Extensions.DurableTask.SqlServer"],
    "microsoft.azure.durabletask.netherite.azurefunctions": ["Microsoft.Azure.Functions.Worker.Extensions.DurableTask.Netherite"],
    "microsoft.azure.webjobs.extensions.sendgrid": ["Microsoft.Azure.Functions.Worker.Extensions.SendGrid"],
    "microsoft.azure.webjobs.extensions.kafka": ["Microsoft.Azure.Functions.Worker.Extensions.Kafka"],
    "microsoft.azure.webjobs.extensions.rabbitmq": ["Microsoft.Azure.Functions.Worker.Extensions.RabbitMQ"]
  };
  // The .NET 10 project the guide ends with (Microsoft.NET.Sdk.Functions replaced by these).
  const NET10_REFS = ["Microsoft.Azure.Functions.Worker 2.52.0", "Microsoft.Azure.Functions.Worker.Extensions.Http.AspNetCore 2.1.0", "Microsoft.ApplicationInsights.WorkerService 2.22.0", "Microsoft.Azure.Functions.Worker.ApplicationInsights 1.2.0"];
  // Minimum Microsoft.Azure.Functions.Worker per target (isolated worker guide).
  const WORKER_MIN = [[11, "2.50.0"], [10, "2.50.0"], [9, "2.0.0"], [8, "1.16.0"]];
  // In-process binding attributes whose isolated names add Input or Output (guide: "Input bindings typically need Input added…").
  const RENAMES = { Blob: "BlobInput or BlobOutput", Table: "TableInput or TableOutput", CosmosDB: "CosmosDBInput or CosmosDBOutput", Queue: "QueueOutput",
    ServiceBus: "ServiceBusOutput", EventHub: "EventHubOutput", EventGrid: "EventGridOutput", SignalR: "SignalROutput", SendGrid: "SendGridOutput", SignalRConnectionInfo: "SignalRConnectionInfoInput" };

  const lc = s => String(s ?? "").toLowerCase();
  const list = a => a.length <= 6 ? a.join(", ") : `${a.slice(0, 6).join(", ")} and ${a.length - 6} more`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const fns = (n, one, many) => `${plural(n, "function")} ${n === 1 ? one : many}`;
  const cmpVer = (a, b) => { const x = a.split(/[.-]/).map(Number), y = b.split(/[.-]/).map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };

  // Replace comments and string contents with spaces, keeping line breaks and positions, so patterns only match code.
  function mask(src) {
    let out = "", i = 0;
    while (i < src.length) {
      const c = src[i], d = src[i + 1];
      if (c === "/" && d === "/") { while (i < src.length && src[i] !== "\n") { out += " "; i++; } continue; }
      if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2), end = e < 0 ? src.length : e + 2; out += src.slice(i, end).replace(/[^\n]/g, " "); i = end; continue; }
      if (stringAt(src, i)) {
        const start = i; i = stringEnd(src, i);
        // Keep the quotes, blank the contents: attribute arguments stay countable but their text cannot match.
        const s = src.slice(start, i), q = s.indexOf('"'), blank = s.replace(/[^\n]/g, " ");
        out += blank.slice(0, q) + '"' + blank.slice(q + 1, s.length - 1) + (s.length > q + 1 && s.endsWith('"') ? '"' : blank.slice(-1));
        continue;
      }
      // A char literal is code: '"' must not open a string (code review, 2026-11-14).
      if (c === "'") { const m = /^'(\\.|[^'\\])'/.exec(src.slice(i, i + 8)); if (m) { out += m[0]; i += m[0].length; continue; } }
      out += c; i++;
    }
    return out;
  }
  // The same string scanner as aspnet-tools.js (keep the two in step): an interpolation hole is code, so a string inside one
  // ($"{x ?? "https://…"}") does not end the outer string. Code review, 2026-11-14: Roslyn agreed on 263 real files.
  const stringAt = (src, i) => { const c = src[i], d = src[i + 1]; return c === '"' || (c === "@" && d === '"') || (c === "$" && (d === '"' || (d === "@" && src[i + 2] === '"'))) || (c === "@" && d === "$" && src[i + 2] === '"'); };
  function stringEnd(src, i) {
    const q = src.indexOf('"', i), verbatim = src.slice(i, q).includes("@"), interpolated = src.slice(i, q).includes("$");
    if (src.startsWith('"""', q)) { const e = src.indexOf('"""', q + 3); return e < 0 ? src.length : e + 3; }
    let j = q + 1;
    while (j < src.length) {
      const c = src[j];
      if (!verbatim && c === "\\") { j += 2; continue; }
      if (c === '"') { if (verbatim && src[j + 1] === '"') { j += 2; continue; } return j + 1; }
      if (!verbatim && c === "\n") return j;
      if (interpolated && c === "{") { if (src[j + 1] === "{") { j += 2; continue; } j = holeEnd(src, j + 1, verbatim); continue; }
      j++;
    }
    return j;
  }
  function holeEnd(src, j, verbatim) {
    for (let depth = 1; j < src.length;) {
      const c = src[j];
      if (stringAt(src, j)) { j = stringEnd(src, j); continue; }
      if (c === "'") { const m = /^'(\\.|[^'\\])'/.exec(src.slice(j, j + 8)); if (m) { j += m[0].length; continue; } }
      if (!verbatim && c === "\n") return j;
      if (c === "{") depth++;
      else if (c === "}" && --depth === 0) return j + 1;
      j++;
    }
    return j;
  }

  function analyzeProject(text, add, state) {
    let root;
    try { ({ root } = window.ApimPolicy.parse(text)); } catch (e) { throw new Error(`Project file: ${e.message}`); }
    if (root.name !== "Project") throw new Error(`Project file: the root element is <${root.name}>, not <Project>.`);
    const attr = (n, a) => { for (const [k, v] of n.attrs) if (lc(k) === lc(a)) return v; return null; };
    const all = []; (function walk(n) { for (const c of n.children) { all.push(c); walk(c); } })(root);
    const prop = name => all.find(n => n.name === name)?.text.trim();
    const refs = all.filter(n => n.name === "PackageReference" && (attr(n, "Include") || attr(n, "Update")))
      .map(n => ({ id: attr(n, "Include") || attr(n, "Update"), version: attr(n, "Version") ?? n.children.find(c => c.name === "Version")?.text.trim() ?? "", line: n.line }));
    const has = id => refs.find(r => lc(r.id) === lc(id));
    const sdk = attr(root, "Sdk") || "";
    const tfm = lc(prop("TargetFramework") || (prop("TargetFrameworks") || "").split(";")[0]);
    const major = (/^net(\d+)\.\d+/.exec(tfm) || /^netcoreapp(\d+)\.\d+/.exec(tfm) || [])[1];
    state.tfm = tfm;
    const inproc = has("Microsoft.NET.Sdk.Functions"), workerSdk = has("Microsoft.Azure.Functions.Worker.Sdk"), worker = has("Microsoft.Azure.Functions.Worker");
    const newSdk = /^Azure\.Functions\.Sdk(\/|$)/i.test(sdk);
    state.model = inproc ? "in-process" : (worker || workerSdk || newSdk) ? "isolated" : "unknown";
    const fv = lc(prop("AzureFunctionsVersion"));
    if (fv && fv !== "v4") add("warn", `line ${all.find(n => n.name === "AzureFunctionsVersion").line}`, "Project file", `AzureFunctionsVersion is ${fv}. The migration guide assumes the 4.x runtime: move to 4.x first (Microsoft's 2.x/3.x→4.x and 1.x→4.x guides), which can also take you to the isolated model.`, SRC.migrate);
    if (inproc && !fv && /^1\./.test(inproc.version)) add("warn", `line ${inproc.line}`, "Project file", `Microsoft.NET.Sdk.Functions ${inproc.version} builds a Functions 1.x app (Microsoft's 1.x→4.x guide starts from this package with AzureFunctionsVersion v1). Move to the 4.x runtime first with that guide, which can also take you to the isolated model.`, SRC.v1);
    if (inproc) add("warn", `line ${inproc.line}`, "Project file", `Microsoft.NET.Sdk.Functions${inproc.version ? " " + inproc.version : ""} is the in-process build package. Remove it, set the Project Sdk to Azure.Functions.Sdk/1.0.0 (1.0.1 or later for net11.0), and add the references from the guide's .NET 10 example: ${NET10_REFS.join(", ")}, plus <FrameworkReference Include="Microsoft.AspNetCore.App" /> for ASP.NET Core integration.`, SRC.project);
    else if (workerSdk && !newSdk) add("info", `line ${workerSdk.line}`, "Project file", `Already isolated, built with the Microsoft.Azure.Functions.Worker.Sdk package. Moving to Azure.Functions.Sdk is optional and needs no code change: set Sdk="Azure.Functions.Sdk/1.0.0" and remove that package reference.`, SRC.sdk);
    if (state.model !== "unknown" && !worker && !inproc) add("warn", "Microsoft.Azure.Functions.Worker", "Project file", "No Microsoft.Azure.Functions.Worker reference: Azure.Functions.Sdk does not replace the worker package, so keep an explicit reference.", SRC.sdk);
    if (worker && major) {
      const min = WORKER_MIN.find(([m]) => Number(major) >= m)?.[1];
      if (min && worker.version && /^\d/.test(worker.version) && cmpVer(worker.version, min) < 0) add("warn", `line ${worker.line}`, "Project file", `Microsoft.Azure.Functions.Worker ${worker.version} is below the ${min} the isolated worker guide gives for ${tfm}.`, SRC.sdk);
    }
    if (major && Number(major) < 10 && !/^net4/.test(tfm)) add("warn", "TargetFramework", "Project file", `${tfm} is out of support (.NET 8 and 9 ended on 10 November 2026; earlier versions before that). The guide's .NET path targets net10.0, the current LTS; net11.0 also works with Azure.Functions.Sdk 1.0.1.`, SRC.project);
    for (const r of refs) {
      const id = lc(r.id);
      if (PACKAGES[id]) add("warn", `line ${r.line}`, "Packages", `Replace ${r.id} with ${PACKAGES[id].join(", ")}.${id.includes("servicebus") && /^[1-4]\./.test(r.version) ? ` ${r.id} ${r.version} is the 4.x extension, and the Service Bus extension's host.json layout changed between 4.x and 5.x, so update host.json too.` : ""}`, SRC.packages);
      else if (id === "microsoft.azure.functions.extensions") add("warn", `line ${r.line}`, "Packages", "Remove Microsoft.Azure.Functions.Extensions: dependency injection and startup configuration are built into the isolated worker (Program.cs).", SRC.packages);
      else if (id.startsWith("microsoft.azure.webjobs")) add("warn", `line ${r.line}`, "Packages", `${r.id} is an in-process package (Microsoft.Azure.WebJobs.*). The guide: an isolated app "should not reference any packages in the Microsoft.Azure.WebJobs.* namespaces". Find the Microsoft.Azure.Functions.Worker.Extensions.* package for it.`, SRC.packages);
    }
    const timerish = state.code && /\[\s*TimerTrigger\b/.test(state.code);
    if (timerish && !has("Microsoft.Azure.Functions.Worker.Extensions.Timer")) add("warn", "Timer", "Packages", "The code has a timer trigger: add Microsoft.Azure.Functions.Worker.Extensions.Timer.", SRC.packages);
    const usesHttpRequest = state.code && /\[\s*HttpTrigger\b[^\]]*\]\s*HttpRequest\b(?!Data|Message)/.test(state.code);
    if (usesHttpRequest && !has("Microsoft.Azure.Functions.Worker.Extensions.Http.AspNetCore")) add("warn", "HTTP", "Packages", "HTTP triggers bind HttpRequest: keep that with ASP.NET Core integration (Microsoft.Azure.Functions.Worker.Extensions.Http.AspNetCore and ConfigureFunctionsWebApplication), or move to HttpRequestData.", SRC.differences);
    state.refs = refs;
  }

  function analyzeCode(text, add, state) {
    const code = mask(text), lines = code.split("\n");
    state.code = code;
    const lineAt = idx => code.slice(0, idx).split("\n").length;
    const at = (re, cb) => { for (const m of code.matchAll(re)) cb(m, `line ${lineAt(m.index)}`); };
    const once = (re, level, area, text, url) => { const m = re.exec(code); if (m) add(level, `line ${lineAt(m.index)}`, area, text(code.match(new RegExp(re.source, "g")).length), url); };
    once(/\busing\s+Microsoft\.Azure\.WebJobs[\w.]*\s*;/, "warn", "Code", n => `${plural(n, "using")} of Microsoft.Azure.WebJobs namespaces: remove them and add using Microsoft.Azure.Functions.Worker;.`, SRC.signature);
    const named = [...code.matchAll(/\[\s*FunctionName\s*\(/g)];
    if (named.length) add("warn", `line ${lineAt(named[0].index)}`, "Code", `${plural(named.length, "[FunctionName] attribute")}: rename to [Function]; the signature is the same.`, SRC.signature);
    state.functions = named.length;
    state.isolatedFunctions = [...code.matchAll(/\[\s*Function\s*\(/g)].length;
    // Each function's parameter list: from the attribute to the method's closing parenthesis.
    let logParams = 0, collectors = 0, binders = 0, outs = 0, ctx = 0, firstLog = null;
    const renames = new Map();
    for (const m of named) {
      const open = code.indexOf("(", code.indexOf("]", m.index) + 1);
      if (open < 0) continue;
      let depth = 0, end = open;
      for (; end < code.length; end++) { if (code[end] === "(") depth++; else if (code[end] === ")" && --depth === 0) break; }
      const params = code.slice(open + 1, end);
      if (/\bILogger\s+\w+\s*(,|$)/.test(params.trim() + ",")) { logParams++; firstLog ??= lineAt(open); }
      if (/\bIAsyncCollector\s*</.test(params) || /\bICollector\s*</.test(params)) collectors++;
      if (/\bI?Binder\s+\w+/.test(params)) binders++;
      if (/(^|[,(\]]\s*)out\s+[\w<>.,\s\[\]]+\s+\w+/m.test(params)) outs++;
      if (/\bExecutionContext\s+\w+/.test(params)) ctx++;
      for (const a of params.matchAll(/\[\s*(\w+)\s*(\(|\])/g)) if (RENAMES[a[1]]) renames.set(a[1], (renames.get(a[1]) || 0) + 1);
    }
    if (logParams) add("warn", `line ${firstLog}`, "Code", `${fns(logParams, "takes", "take")} an ILogger parameter: inject ILogger<T> through the class constructor instead and remove the parameter.`, SRC.signature);
    if (collectors) add("warn", "IAsyncCollector", "Code", `${fns(collectors, "writes", "write")} output through IAsyncCollector/ICollector: return the values (a T[] for several) with the output binding on the return type, or a class with one property per output.`, SRC.signature);
    if (binders) add("warn", "IBinder", "Code", `${fns(binders, "uses", "use")} IBinder/Binder (imperative binding), which the isolated model does not support: use the service's SDK client, injected through Program.cs.`, SRC.differences);
    if (outs) add("warn", "out parameters", "Code", `${fns(outs, "returns", "return")} output through out parameters: move outputs to the return type (one output) or a class with one property per output.`, SRC.signature);
    if (renames.size) add("warn", "binding attributes", "Code", `Output and input binding attributes are renamed: ${[...renames].map(([k, n]) => `[${k}] (${n}×) → ${RENAMES[k]}`).join(", ")}. Check each binding's reference page for its parameters.`, SRC.signature);
    if (ctx) add("info", "ExecutionContext", "Code", `${fns(ctx, "binds", "bind")} Microsoft.Azure.WebJobs.ExecutionContext: use FunctionContext in the isolated model. The guide's project adds <Using Include="System.Threading.ExecutionContext" Alias="ExecutionContext"/> so the old name no longer resolves to the in-process type.`, SRC.project);
    once(/\bFunctionsStartup\b|\bIFunctionsHostBuilder\b/, "warn", "Startup", () => "A FunctionsStartup class: move its service registrations into ConfigureServices in a new Program.cs (HostBuilder with ConfigureFunctionsWebApplication), then delete the class and its [assembly: FunctionsStartup] attribute.", SRC.program);
    once(/\bHttpRequestMessage\b|\bHttpResponseMessage\b/, "warn", "HTTP", n => `HttpRequestMessage/HttpResponseMessage (${n}×) are in-process HTTP types: use HttpRequest/IActionResult with ASP.NET Core integration, or HttpRequestData/HttpResponseData.`, SRC.differences);
    once(/\.\s*Body\s*\.\s*(Read|Write|CopyTo)\s*\(|\bReadToEnd\s*\(\s*\)/, "warn", "HTTP", () => "Synchronous request or response stream I/O (ReadToEnd, Body.Read/Write): with ASP.NET Core integration it fails with InvalidOperationException: Synchronous operations are disallowed. Use the Async methods and make the function async.", SRC.httpio);
    once(/\bIDurable(Orchestration|Activity|Entity|Client)\w*\b|\[\s*DurableClient\b/, "warn", "Durable Functions", () => "Durable Functions types (IDurableOrchestrationContext, [DurableClient] …): the isolated Durable extension (Microsoft.Azure.Functions.Worker.Extensions.DurableTask) has its own API, so orchestrators, activities and clients are rewritten, not renamed.", SRC.packages);
    if (/\busing\s+Newtonsoft\.Json\b/.test(code)) once(/\[\s*(JsonProperty|JsonIgnore|JsonConverter)\b/, "high", "Serialization", n => `${plural(n, "Newtonsoft.Json attribute")} ([JsonProperty], [JsonIgnore] …): the isolated worker serializes with System.Text.Json, which ignores them and binds the property to its default value without an error. Switch the attributes to System.Text.Json's, or configure JSON.NET as the worker's serializer.`, SRC.json);
  }

  function analyzeSettings(text, add) {
    let doc;
    try { doc = JSON.parse(window.Jsonc.strict(text)); } catch (e) { throw new Error(`local.settings.json: not valid JSON (${e.message}).`); }
    const values = doc && typeof doc.Values === "object" ? doc.Values : null;
    if (!values) throw new Error("local.settings.json: there is no \"Values\" object.");
    const key = Object.keys(values).find(k => lc(k) === "functions_worker_runtime");
    const v = key ? String(values[key]) : "";
    if (v && !["dotnet", "dotnet-isolated"].includes(lc(v))) add("info", "FUNCTIONS_WORKER_RUNTIME", "local.settings.json", `FUNCTIONS_WORKER_RUNTIME is "${v}": this is not a .NET app, so the in-process retirement does not apply to it.`, SRC.settings);
    else if (lc(v) !== "dotnet-isolated") add("warn", "FUNCTIONS_WORKER_RUNTIME", "local.settings.json", `FUNCTIONS_WORKER_RUNTIME is ${v ? `"${v}"` : "missing"}; the isolated worker needs "dotnet-isolated".`, SRC.settings);
    return lc(v);
  }

  function analyze({ project = "", code = "", settings = "" } = {}) {
    if (![project, code, settings].some(s => String(s).trim())) throw new Error("Paste a .csproj, some function code or local.settings.json.");
    for (const [name, s] of [["Project file", project], ["Code", code], ["local.settings.json", settings]]) if (String(s).length > 400000) throw new Error(`${name}: keep it under 400,000 characters.`);
    const findings = [];
    const add = (level, where, area, text, url) => findings.push({ level, where, area, text, url });
    const state = {};
    if (String(code).trim()) analyzeCode(String(code), add, state);
    if (String(project).trim()) analyzeProject(String(project).replace(/^﻿/, ""), add, state);
    const runtime = String(settings).trim() ? analyzeSettings(String(settings).replace(/^﻿/, ""), add) : null;
    const todo = findings.filter(f => f.level !== "info").length;
    if (!findings.length) add("info", "—", "Summary", "Nothing in-process found in what was pasted: no Microsoft.NET.Sdk.Functions or Microsoft.Azure.WebJobs packages, [FunctionName] attributes, FunctionsStartup, in-process binding types or a \"dotnet\" worker runtime.", SRC.migrate);
    const isolated = state.model === "isolated" || (!state.functions && state.isolatedFunctions > 0) || runtime === "dotnet-isolated";
    if (todo) add("info", "Azure", "Deployment", "In Azure, change the FUNCTIONS_WORKER_RUNTIME app setting to dotnet-isolated and publish the migrated code together: in between, the app fails with AZFD0013 (runtime/payload mismatch). Do both in a staging slot, without marking FUNCTIONS_WORKER_RUNTIME as a slot setting, then swap; update any pipeline or template that sets it.", SRC.azure);
    const AREAS = ["Summary", "Project file", "Packages", "Startup", "Code", "HTTP", "Serialization", "Durable Functions", "local.settings.json", "Deployment"];
    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area) || rank[a.level] - rank[b.level]);
    return { findings, todo, model: state.model || (state.functions ? "in-process" : isolated ? "isolated" : "unknown"), functions: state.functions || 0, tfm: state.tfm || "" };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, mask, PACKAGES };
})();
