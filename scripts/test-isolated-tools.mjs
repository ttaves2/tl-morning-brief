// Checks the Functions in-process to isolated checker. Run: node scripts/test-isolated-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["apim-tools.js", "jsonc.js", "isolated-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, mask, PACKAGES } = IsolatedMigration;
const fixture = f => readFileSync(new URL(`./fixtures/isolated/${f}`, import.meta.url), "utf8");
const find = (out, re) => out.findings.find(f => re.test(f.text));
const areas = out => out.findings.map(f => `${f.level} ${f.area}`);
const project = (tfm, ...refs) => `<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup><TargetFramework>${tfm}</TargetFramework><AzureFunctionsVersion>v4</AzureFunctionsVersion></PropertyGroup>\n  <ItemGroup>\n${refs.map(r => `    <PackageReference Include="${r.split(" ")[0]}" Version="${r.split(" ")[1] || "1.0.0"}" />`).join("\n")}\n  </ItemGroup>\n</Project>`;
const fn = (params, extra = "") => `using Microsoft.Azure.WebJobs;\npublic static class F {\n  [FunctionName("F")]\n  public static void Run(${params}) { ${extra} }\n}`;

// Microsoft's own in-process example (the migration guide), with a "dotnet" local.settings.json.
let out = analyze({ project: fixture("guide.csproj"), code: fixture("guide.HttpTrigger.cs"), settings: fixture("guide.local.settings.json") });
assert.equal(out.model, "in-process"); assert.equal(out.functions, 1); assert.equal(out.tfm, "net8.0");
assert.deepEqual(areas(out), ["warn Project file", "warn Project file", "warn Packages", "warn Code", "warn Code", "warn Code", "warn local.settings.json", "info Deployment"]);
assert.match(find(out, /in-process build package/).text, /Azure\.Functions\.Sdk\/1\.0\.0.*Microsoft\.Azure\.Functions\.Worker 2\.52\.0.*Http\.AspNetCore 2\.1\.0.*FrameworkReference Include="Microsoft\.AspNetCore\.App"/);
assert.match(find(out, /out of support/).text, /^net8\.0 is out of support .*net10\.0/);
assert.match(find(out, /HTTP triggers bind HttpRequest/).text, /ASP\.NET Core integration/);
assert.match(find(out, /ILogger parameter/).text, /^1 function takes an ILogger parameter/);
assert.match(find(out, /AZFD0013/).text, /staging slot, without marking FUNCTIONS_WORKER_RUNTIME as a slot setting/);
// pxdraw (MIT): a Functions 1.x app on .NET Framework with HttpRequestMessage, ILogger and ExecutionContext parameters.
out = analyze({ project: fixture("pxdraw.api.csproj"), code: fixture("pxdraw.Functions.cs") });
assert.equal(out.functions, 5); assert.equal(out.tfm, "net461");
assert.match(find(out, /Functions 1\.x app/).text, /1\.0\.6 builds a Functions 1\.x app/);
assert.match(find(out, /^5 functions take an ILogger/).text, /inject ILogger<T>/);
assert.match(find(out, /ExecutionContext/).text, /^4 functions bind Microsoft\.Azure\.WebJobs\.ExecutionContext/);
assert.match(find(out, /HttpRequestMessage/).text, /\(10×\)/);
assert.ok(!find(out, /out of support/), ".NET Framework targets are not judged against .NET support dates");
// The OpenAI extension sample (MIT): IAsyncCollector output and an HTTP trigger bound to a record, not HttpRequest.
out = analyze({ code: fixture("openai-FilePrompt.cs") });
assert.match(find(out, /IAsyncCollector/).text, /^1 function writes output/);
assert.ok(!find(out, /HTTP triggers bind HttpRequest/));

// Masking: comments and string contents never match.
{ const src = 'var s = "[FunctionName(\\"x\\")]"; // [FunctionName(\n', m = mask(src);
  assert.equal(m.length, src.length); assert.ok(!/FunctionName/.test(m)); assert.match(m, /^var s = " +"; +\n$/); }
out = analyze({ code: `/* [FunctionName("A")] */\nvar s = @"using Microsoft.Azure.WebJobs;";\n[Function("B")] public void Run() {}` });
assert.equal(out.functions, 0); assert.match(out.findings[0].text, /^Nothing in-process found/);
// Review fix (2026-11-14): a '"' char literal and a string inside an interpolation hole no longer flip the masking out of step,
// which hid the next attribute. Roslyn agreed on 263 real files and 5,000 random programs.
{ const src = "var q = '\"'; var u = $\"{url ?? \"https://h\"}/x\"; // [FunctionName(\"C\")]\n[FunctionName(\"Run\")] public static void Run() {}", m = mask(src);
  assert.equal(m.length, src.length); assert.match(m, /^var q = '"'; var u = +" +"; +\n\[FunctionName\(" +"\)\] public static void Run\(\) \{\}$/);
  assert.equal(analyze({ code: src }).functions, 1); }

// Parameters, per function: ILogger, collectors, IBinder, out, ExecutionContext and renamed binding attributes.
out = analyze({ code: fn('[QueueTrigger("in")] string m, [Blob("b/{x}", FileAccess.Write)] Stream b, [Queue("out")] ICollector<string> q, IBinder binder, ExecutionContext ctx, out string o, ILogger log') });
for (const re of [/takes an ILogger/, /writes output through IAsyncCollector/, /uses IBinder/, /returns output through out/, /binds Microsoft\.Azure\.WebJobs\.ExecutionContext/]) assert.ok(find(out, re), re);
assert.match(find(out, /renamed/).text, /\[Blob\] \(1×\) → BlobInput or BlobOutput, \[Queue\] \(1×\) → QueueOutput/);
assert.ok(!/QueueTrigger/.test(find(out, /renamed/).text), "triggers keep their names");
assert.ok(!find(analyze({ code: fn("[HttpTrigger] HttpRequest req, ILogger<F> logger") }), /takes an ILogger/), "ILogger<T> is not the parameter to remove");
// Startup, HTTP types, sync I/O, Durable, Newtonsoft attributes (only with using Newtonsoft.Json).
out = analyze({ code: `using Microsoft.Azure.Functions.Extensions.DependencyInjection;\n[assembly: FunctionsStartup(typeof(S))]\nclass S : FunctionsStartup { public override void Configure(IFunctionsHostBuilder b) {} }` });
assert.match(out.findings.find(f => f.area === "Startup").text, /new Program\.cs/);
out = analyze({ code: `using Newtonsoft.Json;\nclass A { [JsonProperty("id")] public string Id; [JsonIgnore] public int X; }\nclass F { [FunctionName("F")] public async Task Run([HttpTrigger] HttpRequestMessage r, [DurableClient] IDurableOrchestrationClient c) { var s = new StreamReader(r.Body).ReadToEnd(); } }` });
assert.deepEqual(areas(out).filter(a => a !== "warn Code"), ["warn HTTP", "warn HTTP", "high Serialization", "warn Durable Functions", "info Deployment"]);
assert.match(find(out, /Newtonsoft/).text, /^2 Newtonsoft\.Json attributes/);
assert.ok(!find(analyze({ code: `using System.Text.Json.Serialization;\nclass A { [JsonIgnore] public int X; }` }), /Newtonsoft/));

// Packages: the guide's replacement table, Functions.Extensions, other WebJobs packages, timer, worker minimums, the build SDK.
out = analyze({ project: project("net10.0", "Microsoft.NET.Sdk.Functions 4.6.0", "Microsoft.Azure.WebJobs.Extensions.Storage 5.3.0", "Microsoft.Azure.WebJobs.Extensions.ServiceBus 4.3.1", "Microsoft.Azure.Functions.Extensions 1.1.0", "Microsoft.Azure.WebJobs.Extensions.Redis 1.0.0"), code: fn('[TimerTrigger("0 */5 * * * *")] TimerInfo t') });
assert.match(find(out, /Extensions\.Storage with/).text, /Storage\.Blobs, .*Storage\.Queues, .*Extensions\.Tables/);
assert.match(find(out, /ServiceBus with/).text, /4\.3\.1 is the 4\.x extension.*host\.json layout changed/);
assert.match(find(out, /Remove Microsoft\.Azure\.Functions\.Extensions/).text, /Program\.cs/);
assert.match(find(out, /Redis is an in-process package/).text, /Microsoft\.Azure\.Functions\.Worker\.Extensions\.\*/);
assert.match(find(out, /timer trigger/).text, /Worker\.Extensions\.Timer/);
assert.ok(!find(out, /out of support/));
assert.equal(Object.keys(PACKAGES).length, 16);
out = analyze({ project: `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup><ItemGroup><PackageReference Include="Microsoft.Azure.Functions.Worker" Version="2.0.0" /><PackageReference Include="Microsoft.Azure.Functions.Worker.Sdk" Version="2.0.5" /></ItemGroup></Project>` });
assert.equal(out.model, "isolated");
assert.match(find(out, /Already isolated/).text, /Sdk="Azure\.Functions\.Sdk\/1\.0\.0" and remove that package reference/);
assert.match(find(out, /below the/).text, /2\.0\.0 is below the 2\.50\.0 .* net10\.0/);
assert.ok(find(analyze({ project: `<Project Sdk="Azure.Functions.Sdk/1.0.0"><PropertyGroup><TargetFramework>net10.0</TargetFramework></PropertyGroup></Project>` }), /No Microsoft\.Azure\.Functions\.Worker reference/));
assert.match(find(analyze({ project: project("netcoreapp3.1", "Microsoft.NET.Sdk.Functions 3.0.13").replace("v4", "v3") }), /AzureFunctionsVersion is v3/).text, /move to 4\.x first/);

// local.settings.json: dotnet, missing, a non-.NET app, isolated already.
assert.match(find(analyze({ settings: `{ "Values": {} }` }), /missing/).text, /needs "dotnet-isolated"/);
out = analyze({ settings: `{ "Values": { "FUNCTIONS_WORKER_RUNTIME": "python" } }` });
assert.deepEqual(areas(out), ["info local.settings.json"]); assert.match(out.findings[0].text, /not a \.NET app/);
assert.match(analyze({ settings: `{ "Values": { "FUNCTIONS_WORKER_RUNTIME": "dotnet-isolated" } }` }).findings[0].text, /^Nothing in-process found/);

// Refusals.
assert.throws(() => analyze({}), /Paste a \.csproj/);
assert.throws(() => analyze({ project: "<Project><ItemGroup></Project>" }), /^Error: Project file: Line 1/);
assert.throws(() => analyze({ project: "<configuration />" }), /root element is <configuration>/);
assert.throws(() => analyze({ settings: "{ nope" }), /local\.settings\.json: not valid JSON/);
assert.throws(() => analyze({ settings: "{}" }), /no "Values" object/);
assert.ok(IsolatedMigration.links().every(u => u.startsWith("https://learn.microsoft.com/")));
console.log("in-process to isolated OK — Microsoft's example and two real apps, masking, per-function parameters, binding renames, Startup, HTTP, sync I/O, Durable, Newtonsoft, packages, worker minimums, build SDK, settings and refusals.");
