// Checks the ASP.NET Core Program.cs review. Run: node scripts/test-aspnet-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
new Function(readFileSync(new URL("../public/aspnet-tools.js", import.meta.url), "utf8"))();
const { analyze, views } = AspNetReview;
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const find = (out, re) => out.findings.find(f => re.test(f.text));
const prog = (...lines) => ["var builder = WebApplication.CreateBuilder(args);", ...lines, "app.Run();"].join("\n");
const TEMPLATE = prog("builder.Services.AddOpenApi();", "var app = builder.Build();", "if (app.Environment.IsDevelopment())", "{", "    app.MapOpenApi();", "}",
  "else", "{", "    app.UseExceptionHandler(\"/Error\");", "    app.UseHsts();", "}", "app.UseHttpsRedirection();", "app.UseAuthentication();", "app.UseAuthorization();", "app.MapControllers();");

// The template shape is clean; environment blocks are followed through if/else.
let out = analyze(TEMPLATE);
assert.deepEqual(where(out), []);
assert.deepEqual(out.pipeline.map(p => `${p.name}:${p.env}`), ["MapOpenApi:dev", "UseExceptionHandler:prod", "UseHsts:prod", "UseHttpsRedirection:all", "UseAuthentication:all", "UseAuthorization:all", "MapControllers:all"]);
assert.equal(analyze(prog("var app = builder.Build();", "if (!app.Environment.IsDevelopment()) app.UseHsts();", "if (app.Environment.IsProduction()) { app.UseHsts(); }")).findings.length, 0, "negated Development and IsProduction both count as production");

// Comments and strings never match; the views keep positions.
const v = views('app.UseHsts(); // app.UseDeveloperExceptionPage();\nvar s = "app.UseDeveloperExceptionPage()";');
assert.equal(v.structure.length, v.noComments.length);
assert.ok(!/UseDeveloperExceptionPage/.test(v.structure));
assert.deepEqual(where(analyze(prog("var app = builder.Build();", "// app.UseDeveloperExceptionPage();", "/* app.UseDeveloperExceptionPage(); */", "Console.WriteLine(\"app.UseDeveloperExceptionPage()\");"))), []);
// Review fix (2026-11-14): a string inside an interpolation hole is code, not the end of the outer string, so its "/*" or "//" is
// not a comment that hides the rest of the file or line. Roslyn agreed on 490 real Program.cs files and 5,000 random programs.
assert.deepEqual(where(analyze(prog("var app = builder.Build();", "Console.WriteLine($\"Routes: {(all ? \"/*\" : \"/\")}\");", "app.UseSwagger();"))), ["info line 4"]);
const hole = views('var u = $"{(a ? "x" : @"y""z")}/{url ?? "https://h"}"; app.UseHsts(); var c = \'"\';');
assert.equal(hole.noComments, 'var u = $"{(a ? "x" : @"y""z")}/{url ?? "https://h"}"; app.UseHsts(); var c = \'"\';');
assert.match(hole.structure, /^var u = +; app\.UseHsts\(\); var c = ' ';$/);

// Development-only features outside a Development check.
out = analyze(prog("var app = builder.Build();", "app.UseDeveloperExceptionPage();", "app.UseSwagger();", "app.UseSwaggerUI();", "app.UseHsts();"));
assert.deepEqual(where(out), ["high line 3", "info line 4", "info line 5", "info line 6"]);
assert.match(out.findings[0].text, /Don't enable the Developer Exception Page unless the app is running in the Development environment/);
assert.match(find(out, /UseSwaggerUI/).text, /and its UI are public/);
assert.match(find(out, /UseHsts also runs in Development/).text, /highly cacheable/);
assert.deepEqual(where(analyze(prog("var app = builder.Build();", "if (app.Environment.IsDevelopment()) { app.UseDeveloperExceptionPage(); app.UseSwagger(); }"))), []);

// Middleware order.
out = analyze(prog("var app = builder.Build();", "app.UseAuthorization();", "app.UseAuthentication();", "app.UseCors();"));
assert.deepEqual(where(out), ["warn line 3", "warn line 5"]);
assert.match(out.findings[0].text, /must appear in the order shown/);
out = analyze(prog("var app = builder.Build();", "app.UseHttpsRedirection();", "app.UseForwardedHeaders();", "app.UseRateLimiter();", "app.UseRouting();", "app.UseResponseCaching();", "app.UseCors();"));
assert.match(find(out, /UseForwardedHeaders comes after/).text, /after UseHttpsRedirection\./);
assert.ok(find(out, /endpoint-specific rate limiting/)); assert.ok(find(out, /after UseResponseCaching/));

// CORS.
out = analyze(prog("builder.Services.AddCors(o => o.AddPolicy(\"a\", p => p.AllowAnyOrigin().AllowAnyHeader().AllowCredentials()));",
  "builder.Services.AddCors(o => o.AddPolicy(\"b\", p => p.SetIsOriginAllowed(_ => true).AllowCredentials()));",
  "builder.Services.AddCors(o => o.AddPolicy(\"c\", p => p.WithOrigins(\"*\").AllowCredentials()));",
  "builder.Services.AddCors(o => o.AddPolicy(\"d\", p => p.AllowAnyOrigin()));",
  "builder.Services.AddCors(o => o.AddPolicy(\"e\", p => p.WithOrigins(\"http://app.example.com\", \"http://localhost:4200\").AllowCredentials()));", "var app = builder.Build();"));
assert.deepEqual(where(out), ["high line 2", "high line 3", "high line 4", "warn line 5", "info line 6"]);
assert.match(out.findings[0].text, /can result in cross-site request forgery/);
assert.match(find(out, /plain HTTP/).text, /http:\/\/app\.example\.com over plain HTTP/);
assert.ok(!/localhost/.test(find(out, /plain HTTP/).text));
assert.ok(!find(analyze(prog("builder.Services.AddCors(o => o.AddPolicy(\"x\", p => p.SetIsOriginAllowed(o => o.EndsWith(\".example.com\")).AllowCredentials()));")), /SetIsOriginAllowed/), "a real origin check is not reported");

// JWT bearer.
out = analyze(prog("builder.Services.AddAuthentication().AddJwtBearer(o => {", "  o.RequireHttpsMetadata = false;", "  o.TokenValidationParameters = new TokenValidationParameters {",
  "    ValidateIssuer = false, ValidateAudience = false, ValidateLifetime = false, RequireSignedTokens = false, RequireExpirationTime = false,",
  "    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(\"this-is-my-very-secret-signing-key\")),", "    ClockSkew = TimeSpan.FromHours(1),",
  "    SignatureValidator = (token, p) => new JsonWebToken(token) };", "});"));
assert.deepEqual(where(out).filter(w => w.startsWith("high")), ["high line 5", "high line 5", "high line 6", "high line 8"]);
assert.match(find(out, /ValidateLifetime/).text, /expired tokens are accepted forever/);
assert.match(find(out, /string literal/).text, /\(34 characters\)/);
assert.match(find(out, /RequireHttpsMetadata/).text, /should be disabled only in development environments/);
assert.match(find(out, /ClockSkew/).text, /1 hour: tokens stay valid/);
assert.ok(find(out, /SignatureValidator is replaced/));
assert.equal(find(analyze(prog("if (builder.Environment.IsDevelopment()) { builder.Services.PostConfigure<JwtBearerOptions>(o => o.RequireHttpsMetadata = false); }")), /RequireHttpsMetadata/).level, "info");
assert.deepEqual(where(analyze(prog("builder.Services.AddAuthentication().AddJwtBearer(o => o.RequireHttpsMetadata = !builder.Environment.IsDevelopment());"))), [], "an expression is not a literal false");
assert.ok(!find(analyze(prog("var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(builder.Configuration[\"Jwt:Key\"]!));")), /string literal/));

// Forwarded headers.
assert.equal(find(analyze(prog("builder.Services.Configure<ForwardedHeadersOptions>(o => { o.KnownIPNetworks.Clear(); o.KnownProxies.Clear(); });")), /cleared/).level, "warn");
assert.equal(find(analyze(prog("builder.Services.Configure<ForwardedHeadersOptions>(o => o.KnownNetworks.Clear());")), /cleared/).level, "info");
assert.ok(find(analyze(prog("builder.Services.Configure<ForwardedHeadersOptions>(o => o.ForwardLimit = null);")), /ForwardLimit = null/));
assert.ok(!find(analyze(prog("builder.Services.Configure<ForwardedHeadersOptions>(o => { o.ForwardLimit = null; o.KnownProxies.Add(IPAddress.Parse(\"10.0.0.1\")); });")), /ForwardLimit/));

assert.ok(find(analyze(prog("builder.Services.Configure<ForwardedHeadersOptions>(o => o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedHost);")), /spoof links generated by the service/));
assert.ok(!find(analyze(prog("builder.Services.Configure<ForwardedHeadersOptions>(o => { o.ForwardedHeaders = ForwardedHeaders.All; o.AllowedHosts = new[] { \"example.com\" }; });")), /spoof links/));

// Real files (MIT; source comment in each).
const fixture = f => analyze(readFileSync(new URL(`./fixtures/aspnet/${f}`, import.meta.url), "utf8"));
out = fixture("organisation-ai.Program.cs");
assert.deepEqual(where(out), ["warn line 35", "warn line 36", "warn line 97"]);
assert.match(out.findings[0].text, /^X-Forwarded-Host is forwarded \(ForwardedHeaders\.XForwardedHost\)/);
assert.match(out.findings[1].text, /^KnownIPNetworks and KnownProxies are cleared/);
assert.match(out.findings[2].text, /^UseForwardedHeaders comes after UseHsts\./);
out = fixture("dicomscp.Program.cs");
assert.deepEqual(where(out), ["warn line 196", "warn line 205", "warn line 273", "info line 265", "info line 266"]);
assert.match(find(out, /UseCors comes after/).text, /UseCors, UseAuthentication, UseAuthorization/);
out = fixture("anonkey.Program.cs");
assert.deepEqual(where(out), ["warn line 68", "warn line 74", "warn line 75"]);
assert.ok(!find(out, /string literal/), "a key from configuration is not reported");

// Refusals.
assert.throws(() => analyze(""), /Paste Program\.cs/);
assert.throws(() => analyze("public class Order { public int Id { get; set; } }"), /doesn't look like ASP\.NET Core startup code/);
assert.ok(AspNetReview.links().every(u => u.startsWith("https://")));
console.log("ASP.NET Core OK — environment blocks, comments and strings, development-only features, middleware order, CORS, JWT validation and keys, forwarded headers and refusals.");
