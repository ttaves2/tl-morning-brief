// ASP.NET Core Program.cs security review. Sources, read 2026-11-14 in dotnet/AspNetCore.Docs (692feee): middleware order
// (fundamentals/middleware), CORS (security/cors: AllowAnyOrigin, AllowCredentials, SetIsOriginAllowed), JWT bearer
// (security/authentication/configure-jwt-bearer-authentication), HTTPS and HSTS (security/enforcing-ssl), forwarded headers
// (host-and-deploy/proxy-load-balancer), the developer exception page (fundamentals/error-handling); the .NET API reference for
// JwtBearerOptions.RequireHttpsMetadata and TokenValidationParameters (ValidateIssuer, ValidateAudience, ValidateLifetime,
// RequireSignedTokens); and the webapi project template (dotnet/aspnetcore 37e809e), which maps OpenAPI only in Development.
// C# is read with comments removed, not compiled: environment checks are followed through if/else blocks.
window.AspNetReview = (() => {
  const DOCS = "https://learn.microsoft.com/en-us/aspnet/core";
  const API = "https://learn.microsoft.com/en-us/dotnet/api";
  const SRC = {
    order: `${DOCS}/fundamentals/middleware/#middleware-order`,
    forwardedOrder: `${DOCS}/fundamentals/middleware/#forwarded-headers-middleware-order`,
    cors: `${DOCS}/security/cors`,
    jwt: `${DOCS}/security/authentication/configure-jwt-bearer-authentication`,
    https: `${DOCS}/security/enforcing-ssl`,
    proxy: `${DOCS}/host-and-deploy/proxy-load-balancer`,
    errors: `${DOCS}/fundamentals/error-handling`,
    openapi: `${DOCS}/fundamentals/openapi/aspnetcore-openapi`,
    requireHttps: `${API}/microsoft.aspnetcore.authentication.jwtbearer.jwtbeareroptions.requirehttpsmetadata`,
    tvp: `${API}/microsoft.identitymodel.tokens.tokenvalidationparameters`,
    template: "https://github.com/dotnet/aspnetcore/blob/main/src/ProjectTemplates/Web.ProjectTemplates/content/WebApi-CSharp/Program.Main.cs"
  };
  const lc = s => String(s ?? "").toLowerCase();
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  // Two views of the code, same length and lines: comments removed (strings kept), and strings blanked too (for structure).
  function views(src) {
    let noComments = "", structure = "", i = 0;
    while (i < src.length) {
      const c = src[i], d = src[i + 1];
      if (c === "/" && d === "/") { while (i < src.length && src[i] !== "\n") { noComments += " "; structure += " "; i++; } continue; }
      if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2), end = e < 0 ? src.length : e + 2, b = src.slice(i, end).replace(/[^\n]/g, " "); noComments += b; structure += b; i = end; continue; }
      if (c === "'" ) { const m = /^'(\\.|[^'\\])'/.exec(src.slice(i, i + 8)); if (m) { noComments += m[0]; structure += "'" + " ".repeat(m[0].length - 2) + "'"; i += m[0].length; continue; } }
      if (stringAt(src, i)) {
        const start = i; i = stringEnd(src, i);
        const s = src.slice(start, i);
        noComments += s; structure += s.replace(/[^\n]/g, " ");
        continue;
      }
      noComments += c; structure += c; i++;
    }
    return { noComments, structure };
  }
  const stringAt = (src, i) => { const c = src[i], d = src[i + 1]; return c === '"' || (c === "@" && d === '"') || (c === "$" && (d === '"' || (d === "@" && src[i + 2] === '"'))) || (c === "@" && d === "$" && src[i + 2] === '"'); };
  // Where the string starting at i ends. An interpolation hole is code, so a string inside one ($"{(a ? "x" : "y")}",
  // $"{url ?? "https://…"}") does not end the outer string (code review, 2026-11-14: Roslyn agreed on 490 real files).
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
  function close(code, open) {
    const pair = { "(": ")", "{": "}" }[code[open]];
    let depth = 0;
    for (let i = open; i < code.length; i++) { if (code[i] === code[open]) depth++; else if (code[i] === pair && --depth === 0) return i; }
    return code.length - 1;
  }
  // if (...IsDevelopment()...) blocks and their else branches: where Development-only code is.
  function environmentRanges(s) {
    const ranges = [];
    for (const m of s.matchAll(/\bif\s*\(/g)) {
      const open = m.index + m[0].length - 1, end = close(s, open), cond = s.slice(open + 1, end);
      const dev = /IsDevelopment\s*\(\s*\)|IsEnvironment\s*\(\s*"Development"\s*\)/.test(cond), prod = /IsProduction\s*\(\s*\)|IsStaging\s*\(\s*\)/.test(cond);
      if (!dev && !prod) continue;
      if (/&&|\|\|/.test(cond)) continue; // compound conditions: not judged
      const negated = /!\s*[\w.]*\s*\(?\s*[\w.]*(IsDevelopment|IsProduction|IsStaging|IsEnvironment)\b/.test(cond) || /==\s*false/.test(cond);
      const isDev = dev ? !negated : negated;
      const body = blockAfter(s, end + 1);
      ranges.push({ start: body.start, end: body.end, dev: isDev });
      const rest = s.slice(body.end + 1);
      const e = /^\s*else\b(?!\s+if)/.exec(rest);
      if (e) { const b2 = blockAfter(s, body.end + 1 + e[0].length); ranges.push({ start: b2.start, end: b2.end, dev: !isDev }); }
    }
    return ranges;
  }
  function blockAfter(s, from) {
    let i = from; while (/\s/.test(s[i] || "")) i++;
    if (s[i] === "{") return { start: i, end: close(s, i) };
    const semi = s.indexOf(";", i); return { start: i, end: semi < 0 ? s.length - 1 : semi };
  }

  function analyze(text) {
    const src = String(text || "").replace(/^\uFEFF/, "");
    if (!src.trim()) throw new Error("Paste Program.cs (or Startup.cs).");
    if (src.length > 400000) throw new Error("Keep it under 400,000 characters: Program.cs and the files it configures, not a whole solution.");
    const { noComments: code, structure: s } = views(src);
    if (!/\b(WebApplication|IApplicationBuilder|IServiceCollection|builder\.Services|services\.Add|app\.Use|app\.Map)/.test(s)) throw new Error("This doesn't look like ASP.NET Core startup code: no WebApplication, builder.Services or app.Use… calls. If Program.cs only builds a host with a Startup class, paste Startup.cs.");
    const findings = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });
    const lineAt = i => s.slice(0, i).split("\n").length;
    const ranges = environmentRanges(s);
    const envAt = i => { let best = null; for (const r of ranges) if (i >= r.start && i <= r.end && (!best || r.start >= best.start)) best = r; return best ? (best.dev ? "dev" : "prod") : "all"; };
    // The statement around a position: from the previous ; { } to the next ; (for builder chains).
    const statement = i => { let a = i; while (a > 0 && !";{}".includes(s[a - 1])) a--; let b = s.indexOf(";", i); if (b < 0) b = s.length; return { a, b, text: code.slice(a, b) }; };

    // Development-only middleware and endpoints.
    for (const m of s.matchAll(/\.UseDeveloperExceptionPage\s*\(/g))
      if (envAt(m.index) !== "dev") add("high", `line ${lineAt(m.index)}`, "UseDeveloperExceptionPage runs outside an IsDevelopment() check. The docs: \"Don't enable the Developer Exception Page unless the app is running in the Development environment\": it shows stack traces, query strings, cookies and headers. Since WebApplication.CreateBuilder the page is on in Development anyway, so the call can go.", SRC.errors);
    for (const m of s.matchAll(/\.(MapOpenApi|UseSwaggerUI|UseSwagger|MapScalarApiReference)\s*\(/g))
      if (envAt(m.index) !== "dev") add("info", `line ${lineAt(m.index)}`, `${m[1]} is not inside an IsDevelopment() check, so the API description${/UI|Scalar/.test(m[1]) ? " and its UI are" : " is"} public in production. The webapi template maps OpenAPI only in Development; keep it public only if that is intended.`, SRC.template);
    for (const m of s.matchAll(/\.UseHsts\s*\(/g))
      if (envAt(m.index) !== "prod") add("info", `line ${lineAt(m.index)}`, `UseHsts ${envAt(m.index) === "dev" ? "runs only in Development" : "also runs in Development"}. The docs: "UseHsts isn't recommended in development because the HSTS settings are highly cacheable by browsers"; the templates call it when the app isn't in Development.`, SRC.https);

    // Middleware order (first call of each).
    const first = name => { const m = new RegExp(`\\.${name}\\s*\\(`).exec(s); return m ? m.index : -1; };
    const at = { cors: first("UseCors"), authn: first("UseAuthentication"), authz: first("UseAuthorization"), routing: first("UseRouting"), rate: first("UseRateLimiter"), fwd: first("UseForwardedHeaders"), hsts: first("UseHsts"), https: first("UseHttpsRedirection"), caching: first("UseResponseCaching") };
    if (at.authn >= 0 && at.authz >= 0 && at.authz < at.authn) add("warn", `line ${lineAt(at.authz)}`, `UseAuthorization (line ${lineAt(at.authz)}) comes before UseAuthentication (line ${lineAt(at.authn)}): authorization then sees an anonymous user. The docs: UseCors, UseAuthentication and UseAuthorization "must appear in the order shown".`, SRC.order);
    if (at.cors >= 0 && ((at.authn >= 0 && at.cors > at.authn) || (at.authz >= 0 && at.cors > at.authz))) add("warn", `line ${lineAt(at.cors)}`, "UseCors comes after UseAuthentication or UseAuthorization. They must run in the order UseCors, UseAuthentication, UseAuthorization; otherwise preflight requests can be refused before CORS answers them.", SRC.order);
    if (at.cors >= 0 && at.caching >= 0 && at.cors > at.caching) add("info", `line ${lineAt(at.cors)}`, "UseCors comes after UseResponseCaching; the docs put CORS first so cached responses carry the CORS headers.", SRC.order);
    if (at.rate >= 0 && at.routing >= 0 && at.rate < at.routing) add("info", `line ${lineAt(at.rate)}`, "UseRateLimiter comes before UseRouting, so endpoint-specific rate limiting policies are not applied. The docs: call it after routing when endpoint-specific APIs are used.", SRC.order);
    if (at.fwd >= 0) {
      const before = [["UseHsts", at.hsts], ["UseHttpsRedirection", at.https], ["UseAuthentication", at.authn], ["UseCors", at.cors]].filter(([, p]) => p >= 0 && p < at.fwd).map(([n]) => n);
      if (before.length) add("warn", `line ${lineAt(at.fwd)}`, `UseForwardedHeaders comes after ${before.join(", ")}. Forwarded headers must be processed first so later middleware sees the client's scheme and address; the docs: it "must run before UseHsts so HSTS sees the forwarded HTTPS scheme".`, SRC.forwardedOrder);
    }

    // CORS policies.
    for (const m of s.matchAll(/\.AllowCredentials\s*\(/g)) {
      const st = statement(m.index), t = st.text;
      if (/\.AllowAnyOrigin\s*\(/.test(t)) add("high", `line ${lineAt(m.index)}`, "A CORS policy combines AllowAnyOrigin with AllowCredentials. The docs: \"an insecure configuration and can result in cross-site request forgery\"; the CORS service answers such requests with an invalid response.", SRC.cors);
      else if (/\.SetIsOriginAllowed\s*\(\s*(\w+|\(\s*\w*\s*\)|_)\s*=>\s*true\s*\)/.test(t)) add("high", `line ${lineAt(m.index)}`, "A CORS policy allows every origin through SetIsOriginAllowed(… => true) together with AllowCredentials. The docs: bypassing the built-in checks this way \"is also an insecure configuration\": any site can send a signed-in user's requests and read the answers.", SRC.cors);
      else if (/WithOrigins\s*\([^)]*"\*"/.test(t)) add("high", `line ${lineAt(m.index)}`, "WithOrigins(\"*\") together with AllowCredentials: every origin, with credentials.", SRC.cors);
    }
    for (const m of s.matchAll(/\.AllowAnyOrigin\s*\(/g)) {
      const t = statement(m.index).text;
      if (!/\.AllowCredentials\s*\(/.test(t)) add("warn", `line ${lineAt(m.index)}`, `AllowAnyOrigin: the docs call it insecure "because any website can make cross-origin requests to the app". Fine for a public, unauthenticated API; otherwise list origins with WithOrigins.${envAt(m.index) === "dev" ? " (It is inside a Development check.)" : ""}`, SRC.cors);
    }
    for (const m of code.matchAll(/WithOrigins\s*\(([^)]*)\)/g)) {
      const http = [...m[1].matchAll(/"(http:\/\/[^"]+)"/g)].map(x => x[1]).filter(u => !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i.test(u));
      if (http.length) add("info", `line ${lineAt(m.index)}`, `WithOrigins allows ${http.join(", ")} over plain HTTP: a page served over HTTP can be altered on the way to the browser.`, SRC.cors);
    }

    // JWT bearer options.
    const assign = (name, val) => [...code.matchAll(new RegExp(`\\b${name}\\s*=\\s*${val}\\b`, "g"))];
    for (const m of assign("RequireHttpsMetadata", "false"))
      add(envAt(m.index) === "dev" ? "info" : "warn", `line ${lineAt(m.index)}`, `RequireHttpsMetadata = false${envAt(m.index) === "dev" ? " (in a Development check)" : ""}: the signing keys and metadata may then be fetched over plain HTTP. The API reference: it "should be disabled only in development environments". Use builder.Environment.IsDevelopment() if you need it locally.`, SRC.requireHttps);
    const tvp = [["ValidateIssuer", "warn", "a token from another tenant that shares the signing keys is accepted (the API reference: issuer validation \"mitigates forwarding attacks\")"], ["ValidateAudience", "warn", "a token issued for another API can then be replayed to this one"], ["ValidateLifetime", "high", "expired tokens are accepted forever"], ["RequireSignedTokens", "high", "a token without a signature can be considered valid"], ["RequireExpirationTime", "warn", "tokens without an exp claim are accepted"]];
    for (const [name, level, why] of tvp) for (const m of assign(name, "false"))
      add(envAt(m.index) === "dev" ? "info" : level, `line ${lineAt(m.index)}`, `${name} = false${envAt(m.index) === "dev" ? " (in a Development check)" : ""}: ${why}. The default is true; the docs' advice is to keep the defaults where possible.`, SRC.tvp);
    for (const m of code.matchAll(/\bSignatureValidator\s*=/g)) add("high", `line ${lineAt(m.index)}`, "SignatureValidator is replaced. A delegate that returns the parsed token without checking it (a common way to make tests pass) accepts tokens with any signature, or none.", SRC.tvp);
    for (const m of code.matchAll(/new\s+SymmetricSecurityKey\s*\(\s*Encoding\.\w+\.GetBytes\s*\(\s*\$?@?"([^"]*)"/g))
      add("high", `line ${lineAt(m.index)}`, `The token signing key is a string literal in the source (${m[1].length} characters): anyone with the repository can mint valid tokens. Load it from configuration backed by a secret store, and rotate it.`, SRC.jwt);
    for (const m of code.matchAll(/ClockSkew\s*=\s*TimeSpan\.From(Minutes|Hours|Days)\s*\(\s*(\d+)/g)) {
      const min = Number(m[2]) * ({ Minutes: 1, Hours: 60, Days: 1440 })[m[1]];
      if (min > 5) add("info", `line ${lineAt(m.index)}`, `ClockSkew is ${m[2]} ${m[2] === "1" ? lc(m[1]).slice(0, -1) : lc(m[1])}: tokens stay valid that long after they expire (the default is 5 minutes).`, SRC.tvp);
    }

    // Forwarded headers trust.
    const cleared = ["KnownNetworks", "KnownIPNetworks", "KnownProxies"].filter(n => new RegExp(`\\.${n}\\s*\\.\\s*Clear\\s*\\(`).test(s));
    if (cleared.length) {
      const m = new RegExp(`\\.(${cleared.join("|")})\\s*\\.\\s*Clear\\s*\\(`).exec(s);
      const both = cleared.includes("KnownProxies") && cleared.some(n => n !== "KnownProxies");
      add(both ? "warn" : "info", `line ${lineAt(m.index)}`, `${cleared.join(" and ")} ${cleared.length === 1 ? "is" : "are"} cleared${both ? ", so forwarded headers are accepted from any peer: a client that reaches the app directly can set its own IP address and scheme" : ""}. The docs: "Don't guess addresses or clear both lists by default"; add the proxy's address to KnownProxies instead.`, SRC.proxy);
    }
    for (const m of code.matchAll(/ForwardLimit\s*=\s*null/g)) if (!/KnownProxies\.Add|KnownNetworks\.Add|KnownIPNetworks\.Add/.test(code)) add("warn", `line ${lineAt(m.index)}`, "ForwardLimit = null with no known proxies or networks added. The docs: disable the limit \"only … if KnownProxies or KnownNetworks are configured\".", SRC.proxy);
    { const m = /ForwardedHeaders\s*\.\s*(XForwardedHost|All)\b/.exec(s);
      if (m && !/\.AllowedHosts\b/.test(s)) add("warn", `line ${lineAt(m.index)}`, `X-Forwarded-Host is forwarded (ForwardedHeaders.${m[1]}) but ForwardedHeadersOptions.AllowedHosts is not set, so any host is accepted. The docs: "Failure to restrict the allowed hosts might allow a cyberattacker to spoof links generated by the service."`, SRC.proxy); }
    if (/ASPNETCORE_FORWARDEDHEADERS_ENABLED/.test(code)) add("info", "ASPNETCORE_FORWARDEDHEADERS_ENABLED", "ASPNETCORE_FORWARDEDHEADERS_ENABLED uses cloud settings that \"don't enable features such as the KnownProxies option to restrict which IPs forwarders are accepted from\".", SRC.proxy);

    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => rank[a.level] - rank[b.level] || Number(a.where.replace(/\D/g, "") || 0) - Number(b.where.replace(/\D/g, "") || 0));
    const pipeline = [...s.matchAll(/\b(?:app|application|builder)\s*\.\s*(Use\w+|Map\w+)\s*(?:<[^>]*>)?\s*\(/g)].map(m => ({ name: m[1], line: lineAt(m.index), env: envAt(m.index) }));
    return { findings, pipeline, devBlocks: ranges.filter(r => r.dev).length };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, views };
})();
