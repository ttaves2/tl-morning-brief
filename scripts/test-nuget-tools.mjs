// Checks the nuget.config checker. Run: node scripts/test-nuget-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["apim-tools.js", "nuget-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze } = NugetConfig;
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const fixture = f => readFileSync(new URL(`./fixtures/nuget/${f}`, import.meta.url), "utf8");
const cfg = (sources, rest = "", clear = "<clear />") => `<?xml version="1.0" encoding="utf-8"?>\n<configuration>\n  <packageSources>\n    ${clear}\n${sources}  </packageSources>\n${rest}</configuration>\n`;
const ORG = `    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" />\n`;
const CONTOSO = `    <add key="contoso" value="https://pkgs.dev.azure.com/contoso/_packaging/internal/nuget/v3/index.json" />\n`;
const map = body => `  <packageSourceMapping>\n${body}  </packageSourceMapping>\n`;
const ps = (key, ...pats) => `    <packageSource key="${key}">\n${pats.map(p => `      <package pattern="${p}" />\n`).join("")}    </packageSource>\n`;

// Real files (MIT; source note in each). dotnet/systemweb-adapters maps "*" to all six of its feeds, so any package can
// still come from any of them. dotnet/interactive-window maps exact IDs with no "*" and leaves two feeds unmapped.
let out = analyze(fixture("systemweb-adapters.config"));
assert.equal(out.rows.length, 6);
assert.ok(out.cleared && out.mapped);
assert.deepEqual(where(out), ["warn packageSourceMapping", "info packageSourceMapping"]);
assert.match(out.findings[0].text, /^A pattern is mapped to more than one source.*"\*" \(dotnet6, dotnet8, dotnet-eng, dotnet-tools, dotnet-public, myget-legacy\)/);
assert.match(out.findings[1].text, /globalPackagesFolder/);

out = analyze(fixture("interactive-window.config"));
assert.equal(out.rows.length, 6);
assert.deepEqual(where(out), ["info source \"dotnet-tools\"", "info source \"vs-impl-archived\"", "info packageSourceMapping", "info packageSourceMapping"]);
assert.equal(out.rows.find(r => r.key === "dotnet-public").patterns.length, 57);
assert.match(out.findings[2].text, /No "\*" pattern/);

// A clean, mapped config: only the metadata caveat (nuget.org plus a private feed) remains.
out = analyze(cfg(ORG + CONTOSO, `  <config>\n    <add key="globalPackagesFolder" value=".packages" />\n  </config>\n` + map(ps("nuget.org", "*") + ps("contoso", "Contoso.*"))));
assert.deepEqual(where(out), ["info packageSourceMapping"]);
assert.match(out.findings[0].text, /send the requested package IDs to all configured sources/);
assert.deepEqual(out.rows.map(r => [r.key, r.kind, r.patterns.join(" ")]), [["nuget.org", "public (nuget.org)", "*"], ["contoso", "remote", "Contoso.*"]]);

// Dependency confusion: a Risk with nuget.org among the feeds, a Check between private feeds only, nothing for one feed or a local folder.
out = analyze(cfg(ORG + CONTOSO));
assert.deepEqual(where(out), ["high packageSources"]);
assert.match(out.findings[0].text, /^2 remote sources \("nuget.org", "contoso"\) and no package source mapping.*not be deterministic.*dependency confusion.*NU1507/);
assert.deepEqual(where(analyze(cfg(CONTOSO + CONTOSO.replace(/contoso/g, "fabrikam")))), ["warn packageSources"]);
assert.deepEqual(where(analyze(cfg(ORG + `    <add key="local" value="./packages" />\n`))), []);
assert.deepEqual(where(analyze(cfg(ORG + CONTOSO, `  <disabledPackageSources>\n    <add key="contoso" value="true" />\n  </disabledPackageSources>\n`))), [], "a disabled source does not count");
assert.equal(analyze(cfg(ORG + CONTOSO, `  <disabledPackageSources>\n    <add key="contoso" value="true" />\n  </disabledPackageSources>\n`)).rows[1].disabled, true);

// <clear /> and <remove>: file order matters.
out = analyze(cfg(ORG + CONTOSO, "", ""));
assert.deepEqual(where(out), ["high packageSources", "warn packageSources"]);
assert.match(out.findings[1].text, /^No <clear \/>/);
assert.deepEqual(analyze(cfg(CONTOSO + "    <clear />\n" + ORG)).rows.map(r => r.key), ["nuget.org"], "clear drops what came before it");
assert.deepEqual(analyze(cfg(ORG + CONTOSO + `    <remove key="contoso" />\n`)).rows.map(r => r.key), ["nuget.org"]);
assert.deepEqual(where(analyze(`<configuration>\n  <config />\n</configuration>`)), ["warn packageSources"]);
assert.match(analyze(`<configuration/>`).findings[0].text, /no packageSources section/);

// Transport: HTTP (Risk; a Note to this machine), NU1302 vs allowInsecureConnections, certificate validation off.
out = analyze(cfg(`    <add key="build" value="http://buildsrv:8624/nuget/v3/index.json" />\n`));
assert.deepEqual(where(out), ["high source \"build\""]);
assert.match(out.findings[0].text, /plain HTTP: .*NU1302 .*9\.0\.100.*NU1803.*Use the HTTPS URL\./);
out = analyze(cfg(`    <add key="build" value="http://user:pa55@buildsrv/nuget/v3/index.json" allowInsecureConnections="true" />\n`));
assert.match(out.findings[0].text, /^http:\/\/…@buildsrv.*allowInsecureConnections="true" turns NuGet's error off/);
assert.ok(!JSON.stringify(out).includes("pa55"), "user:password in a URL is never shown");
for (const host of ["localhost:5555", "127.0.0.1", "[::1]:8080", "host.docker.internal:5000"])
  assert.deepEqual(where(analyze(cfg(`    <add key="l" value="http://${host}/v3/index.json" allowInsecureConnections="true" />\n`))), ["info source \"l\""], host);
assert.deepEqual(where(analyze(cfg(`    <add key="l" value="http://localhost.contoso.com/v3/index.json" />\n`))), ["high source \"l\""]);
assert.deepEqual(where(analyze(cfg(`    <add key="n" value="https://api.nuget.org/v3/index.json" allowInsecureConnections="True" />\n`))), ["info source \"n\""]);
assert.deepEqual(where(analyze(cfg(`    <add key="n" value="https://api.nuget.org/v3/index.json" allowInsecureConnections="false" />\n`))), []);
out = analyze(cfg(`    <add key="v" value="https://nuget.vendor.example/v3/index.json" disableTLSCertificateValidation="true" />\n`));
assert.deepEqual(where(out), ["high source \"v\""]);
assert.match(out.findings[0].text, /expired or self-signed/);

// Addresses and protocol versions.
assert.match(analyze(cfg(`    <add key="o" value="https://www.nuget.org/api/v2/" />\n`)).findings[0].text, /not nuget.org's current address/);
assert.deepEqual(where(analyze(cfg(`    <add key="o" value="http://www.nuget.org/api/v2/" />\n`))), ["high source \"o\"", "warn source \"o\""]);
assert.match(analyze(cfg(`    <add key="m" value="https://www.myget.org/F/x/api/v2" />\n`)).findings[0].text, /V2 protocol: protocolVersion defaults to 2/);
assert.match(analyze(cfg(`    <add key="m" value="https://feed.example/v3/index.json" protocolVersion="2" />\n`)).findings[0].text, /^This source uses the NuGet V2 protocol\./);
assert.deepEqual(where(analyze(cfg(`    <add key="m" value="https://feed.example/nuget" protocolVersion="3" />\n`))), []);
assert.match(analyze(cfg(`    <add key="h" value="$HOME/packages" />\n`)).findings[0].text, /\$ variable, which NuGet does not expand/);
assert.deepEqual(where(analyze(cfg(`    <add key="h" value="%HOME%/packages" />\n`))), []);
assert.deepEqual(where(analyze(cfg(`    <add value="https://feed.example/v3/index.json" />\n    <add key="e" />\n`))), ["warn packageSources", "warn source \"e\""]);

// Credentials: literal clear text is a Risk and never shown; %VAR% is fine; $VAR is literal text; encrypted only works for one user.
const creds = (name, body) => `  <packageSourceCredentials>\n    <${name}>\n${body}    </${name}>\n  </packageSourceCredentials>\n`;
out = analyze(cfg(CONTOSO, creds("contoso", `      <add key="Username" value="build" />\n      <add key="ClearTextPassword" value="s3cret-Value!" />\n`)));
assert.deepEqual(where(out), ["high credentials for \"contoso\""]);
assert.ok(!JSON.stringify(out).includes("s3cret"), "the password never appears in the output");
assert.equal(out.rows[0].creds, "clear text");
assert.equal(out.findings[0].line, 10);
out = analyze(cfg(CONTOSO, creds("contoso", `      <add key="Username" value="build" />\n      <add key="cleartextpassword" value="%CONTOSO_PAT%" />\n`)));
assert.deepEqual(where(out), []); assert.equal(out.rows[0].creds, "environment variable");
out = analyze(cfg(CONTOSO, creds("contoso", `      <add key="ClearTextPassword" value="$CONTOSO_PAT" />\n`)));
assert.deepEqual(where(out), ["warn credentials for \"contoso\""]); assert.match(out.findings[0].text, /Write it as %CONTOSO_PAT%/);
out = analyze(cfg(CONTOSO, creds("contoso", `      <add key="Password" value="AQAAANCMnd8BFdERjHoAwE" />\n`)));
assert.deepEqual(where(out), ["warn credentials for \"contoso\""]); assert.match(out.findings[0].text, /only supported on Windows/);
assert.ok(!JSON.stringify(out).includes("AQAAANC"));
out = analyze(cfg(`    <add key="Contoso Internal" value="https://feed.example/v3/index.json" />\n`, creds("Contoso_x0020_Internal", `      <add key="ClearTextPassword" value="x" />\n`)));
assert.deepEqual(where(out), ["high credentials for \"Contoso Internal\""], "_x0020_ is a space");
assert.deepEqual(where(analyze(cfg(CONTOSO, creds("fabrikam", `      <add key="Username" value="u" />\n`)))), ["warn credentials for \"fabrikam\""]);
assert.deepEqual(where(analyze(cfg(CONTOSO, creds("fabrikam", `      <add key="Username" value="u" />\n`), ""))), ["warn packageSources", "info credentials for \"fabrikam\""], "may be inherited without <clear />");
out = analyze(cfg(CONTOSO, `  <apikeys>\n    <add key="https://feed.example/api/v2/package" value="AQAAANCMnd8B" />\n    <add key="https://other.example/" value="%NUGET_KEY%" />\n  </apikeys>\n`));
assert.deepEqual(where(out), ["warn apikeys"]); assert.ok(!JSON.stringify(out).includes("AQAAANC"));

// Mapping: exact keys, undefined sources, invalid patterns, shared patterns (one finding), unmapped sources.
out = analyze(cfg(ORG + CONTOSO, `  <config>\n    <add key="globalPackagesFolder" value="p" />\n  </config>\n` + map(ps("nuget.org", "*") + ps("Contoso", "Contoso.*") + ps("VS", "Microsoft.VisualStudio.*"))));
assert.deepEqual(where(out), ["warn mapping for \"Contoso\"", "warn mapping for \"VS\"", "info source \"contoso\"", "info packageSourceMapping"]);
assert.match(out.findings[0].text, /nearest is "contoso".*must exactly match/);
assert.match(out.findings[1].text, /No source is named "VS", so packages mapped here can never be restored/);
out = analyze(cfg(ORG, map(ps("nuget.org", "*", "runtime.*.Native", "*.Tests", "Contoso.**", ""))));
assert.equal(out.findings.filter(f => /is not valid/.test(f.text)).length, 4);
assert.deepEqual(out.rows[0].patterns, ["*"]);
out = analyze(cfg(ORG + CONTOSO, map(ps("nuget.org", "*", "Contoso.Shared") + ps("contoso", "*", "Contoso.*", "contoso.shared"))));
assert.equal(out.findings.filter(f => f.level === "warn").length, 1);
assert.match(out.findings.find(f => f.level === "warn").text, /^2 patterns are mapped to more than one source.*"\*" \(nuget.org, contoso\); "Contoso.Shared" \(nuget.org, contoso\)/);
assert.deepEqual(where(analyze(cfg(ORG + CONTOSO, map(ps("nuget.org", "*")), ""))).filter(w => w.startsWith("high")), [], "a mapping, even partial, is not the unmapped Risk");
out = analyze(cfg(ORG + CONTOSO, map(ps("nuget.org", "*")) .replace("<packageSourceMapping>", "<packageSourceMapping>\n    <clear />")));
assert.ok(out.mapped);
assert.deepEqual(where(analyze(cfg(ORG + CONTOSO, `  <packageSourceMapping>\n    <clear />\n  </packageSourceMapping>\n`))).slice(0, 1), ["high packageSources"], "an empty mapping section maps nothing");

// Signatures.
const sig = v => `  <config>\n    <add key="signatureValidationMode" value="${v}" />\n  </config>\n`;
assert.deepEqual(where(analyze(cfg(ORG, sig("require")))), ["warn config"]);
assert.equal(analyze(cfg(ORG, sig("require"))).signatures, "require");
assert.deepEqual(where(analyze(cfg(ORG, sig("require") + `  <trustedSigners>\n    <repository name="nuget.org" serviceIndex="https://api.nuget.org/v3/index.json">\n      <certificate fingerprint="0E5F" hashAlgorithm="SHA256" allowUntrustedRoot="false" />\n    </repository>\n  </trustedSigners>\n`))), []);
assert.deepEqual(where(analyze(cfg(ORG, `  <trustedSigners>\n    <repository name="r" serviceIndex="http://feed/v3/index.json" />\n  </trustedSigners>\n`))), ["warn trusted repository \"r\""]);
assert.equal(analyze(cfg(ORG)).signatures, "accept (default)");

// Section and attribute names are case-insensitive; refusals.
assert.deepEqual(analyze(`<configuration><PACKAGESOURCES><Clear/><Add Key="a" Value="https://feed.example/v3/index.json"/></PACKAGESOURCES></configuration>`).rows.map(r => r.key), ["a"]);
assert.throws(() => analyze(""), /Paste a nuget.config/);
assert.throws(() => analyze("<packageSources><clear/></packageSources>"), /root element is <packageSources>; a nuget.config has <configuration>/);
assert.throws(() => analyze("<configuration>"), /Line 1: <configuration> is never closed/);
assert.throws(() => analyze("<configuration/><configuration/>"), /a second root element\.$/);
assert.throws(() => analyze("hello"), /Not XML this tool can read: Line 1: text outside the root element\.$/);
assert.throws(() => analyze("<!-- only a comment -->"), /No XML element found\. Paste a nuget.config file\.$/);
assert.throws(() => analyze(`<configuration><packageSourceCredentials><a@b/></packageSourceCredentials></configuration>`), /Not XML/);
assert.throws(() => analyze("x".repeat(200001)), /Keep the file under/);

// Every link is a Learn page of NuGet's docs.
assert.ok(NugetConfig.links().every(u => u.startsWith("https://learn.microsoft.com/en-us/nuget/")));
console.log("nuget.config OK — real dotnet/* files, sources, clear and remove, dependency confusion, HTTP and TLS, credentials never shown, mapping keys and patterns, signatures and refusals.");
