// Checks the NuGet restore settings checker. Run: node scripts/test-restore-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["apim-tools.js", "restore-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze } = RestoreSettings;
const fixture = f => readFileSync(new URL(`./fixtures/restore/${f}`, import.meta.url), "utf8");
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const find = (out, re) => out.findings.find(f => re.test(f.text));
const row = (out, name) => out.rows.find(r => r.name === name);
const props = (...p) => `<Project>\n  <PropertyGroup>\n${p.map(x => `    ${x}`).join("\n")}\n  </PropertyGroup>\n</Project>`;
const project = (tfm, ...items) => `<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup><TargetFramework>${tfm}</TargetFramework></PropertyGroup>\n  <ItemGroup>\n${items.map(x => `    ${x}`).join("\n")}\n  </ItemGroup>\n</Project>`;
const QUIET = ["<NuGetAuditMode>all</NuGetAuditMode>", "<RestorePackagesWithLockFile>true</RestorePackagesWithLockFile>", "<RestoreLockedMode Condition=\"'$(CI)' == 'true'\">true</RestoreLockedMode>"];

// Real files (MIT; source comment in each). Functions Core Tools uses NuGet's audit-pipeline pattern; EntityFrameworkCore.Jet hides
// NU1903; Permutations floats every central version, which it allows with CentralPackageFloatingVersionsEnabled.
let out = analyze(fixture("functions-core-tools.Engineering.props"));
assert.deepEqual(where(out), ["info Import", "info props file, line 18", "info props file, line 12", "info props file, line 11", "info RestorePackagesWithLockFile"]);
assert.match(find(out, /^WarningsAsErrors adds/).text, /adds NU1904 only when '\$\(CI\)' == 'true'/);
assert.match(find(out, /^WarningsNotAsErrors adds/).text, /adds NU1904 only/, "NU1901-NU1903 are already unconditional, so only NU1904 is added");
assert.equal(row(out, "NuGetAuditMode").value, "all"); assert.equal(row(out, "NuGetAuditLevel").value, "moderate");
out = analyze(fixture("efcore-jet.Directory.Build.props"));
assert.deepEqual(where(out), ["high props file, line 9", "info Import", "info NuGetAuditMode", "info props file, line 24", "info RestorePackagesWithLockFile"]);
assert.match(out.findings[0].text, /NoWarn includes NU1903: restore still finds high vulnerabilities but says nothing/);
assert.match(find(out, /Not read here/).text, /\.\.\\Directory\.Build\.props/);
assert.match(find(out, /has no Version/).text, /If Central Package Management is on in a Directory\.Packages\.props not pasted here/);
out = analyze(fixture("permutations.Directory.Packages.props"));
assert.deepEqual(where(out), ["warn Directory.Packages.props, line 8", "info NuGetAuditMode", "info CentralPackageTransitivePinningEnabled", "info RestorePackagesWithLockFile"]);
assert.match(out.findings[0].text, /BenchmarkDotNet 0\.\*.*float \(CentralPackageFloatingVersionsEnabled is true\)/);

// NuGetAuditMode: the .NET 10 default, explicit direct, multi-targeting, unknown targets.
assert.equal(analyze(project("net10.0")).mode, "all");
assert.equal(analyze(project("net8.0")).mode, "direct");
assert.match(find(analyze(project("net9.0")), /^Not set, and the default/).text, /default for net9\.0 is direct \(all only from net10\.0\)/);
assert.equal(analyze(`<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFrameworks>net8.0;net10.0</TargetFrameworks></PropertyGroup></Project>`).mode, "all", "any net10.0 target makes it all");
assert.match(find(analyze(props("<NuGetAuditMode>direct</NuGetAuditMode>")), /NuGetAuditMode is direct/).text, /not the ones they bring in/);
// Off, level, NoWarn by severity, NU1900/NU1905, conditional NoWarn.
assert.equal(analyze(props("<NuGetAudit>false</NuGetAudit>")).findings[0].level, "high");
assert.match(find(analyze(props("<NuGetAuditLevel>critical</NuGetAuditLevel>", ...QUIET)), /NuGetAuditLevel is critical/).text, /high, moderate and low advisories are not reported/);
out = analyze(props("<NoWarn>$(NoWarn);NU1901;NU1902</NoWarn>", ...QUIET));
assert.equal(out.findings[0].level, "warn", "low and moderate hidden is a Check, high or critical a Risk");
assert.match(find(analyze(props("<NoWarn>NU1900;NU1905</NoWarn>", ...QUIET)), /NU1900, NU1905/).text, /a failure to reach the vulnerability source and an audit source that has no vulnerability data no longer show/);
assert.match(find(analyze(props("<NoWarn Condition=\"'$(IsTestProject)' == 'true'\">$(NoWarn);NU1903</NoWarn>", ...QUIET)), /NoWarn adds/).text, /NU1903 when '\$\(IsTestProject\)' == 'true'/);
// Self-references expand, last assignment wins.
out = analyze(props("<NoWarn>CS1591</NoWarn>", "<NoWarn>$(NoWarn);NU1904</NoWarn>", ...QUIET));
assert.equal(row(out, "NoWarn (audit codes)").value, "NU1904");
assert.equal(analyze(props("<NuGetAudit>false</NuGetAudit>", "<NuGetAudit>true</NuGetAudit>", ...QUIET)).audit, true);
// TreatWarningsAsErrors breaks builds on new advisories unless WarningsNotAsErrors lists the codes.
assert.ok(find(analyze(props("<TreatWarningsAsErrors>true</TreatWarningsAsErrors>", ...QUIET)), /advisory published tomorrow/));
assert.ok(!find(analyze(props("<TreatWarningsAsErrors>true</TreatWarningsAsErrors>", "<WarningsNotAsErrors>NU1901;NU1902;NU1903;NU1904</WarningsNotAsErrors>", ...QUIET)), /advisory published tomorrow/));
// NuGetAuditSuppress, including ;-separated lists.
out = analyze(`<Project><ItemGroup><NuGetAuditSuppress Include="https://github.com/advisories/GHSA-aaaa-bbbb-cccc;https://github.com/advisories/GHSA-dddd-eeee-ffff" /></ItemGroup>${props(...QUIET).slice(9)}`);
assert.match(find(out, /suppressed/).text, /^2 advisories suppressed: GHSA-aaaa-bbbb-cccc, GHSA-dddd-eeee-ffff\. NuGet calls this a last resort/);

// Central Package Management: NU1008, NU1010, NU1011, VersionOverride, transitive pinning; several files in MSBuild's order.
const central = `<Project>\n  <PropertyGroup><ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally></PropertyGroup>\n  <ItemGroup>\n    <PackageVersion Include="Serilog" Version="4.2.0" />\n    <PackageVersion Include="Polly" Version="8.*" />\n  </ItemGroup>\n</Project>`;
out = analyze(project("net10.0", '<PackageReference Include="Serilog" />', '<PackageReference Include="Newtonsoft.Json" Version="13.0.3" />', '<PackageReference Include="Dapper" />', '<PackageReference Include="Polly" VersionOverride="8.5.0" />') + "\n" + central);
assert.deepEqual(out.files, ["Directory.Packages.props (file 2)", "project (file 1)"]);
assert.match(find(out, /NU1008/).text, /Newtonsoft\.Json sets Version/);
assert.match(find(out, /NU1010/).text, /^Dapper has no PackageVersion item/);
assert.match(find(out, /NU1011/).text, /^Polly 8\.\*/);
assert.match(find(out, /with VersionOverride/).text, /Polly 8\.5\.0 overrides the central version/);
assert.ok(find(out, /Transitive pinning is off/));
assert.equal(out.findings.filter(f => f.level === "high").length, 3);
assert.equal(analyze(project("net10.0", '<PackageReference Include="Polly" VersionOverride="8.5.0" />') + central.replace("</PropertyGroup>", "<CentralPackageVersionOverrideEnabled>false</CentralPackageVersionOverrideEnabled></PropertyGroup>")).findings.find(f => /with VersionOverride/.test(f.text)).level, "high");
// Without CPM: no Version (NU1604), no lower bound, floating.
out = analyze(project("net10.0", '<PackageReference Include="A" />', '<PackageReference Include="B" Version="(,2.0]" />', '<PackageReference Include="C" Version="1.*" />'));
assert.match(find(out, /has no Version:/).text, /^A has no Version: restore takes the lowest available version/);
assert.match(find(out, /no lower bound/).text, /B \(,2\.0\]/);
assert.match(find(out, /floats/).text, /C 1\.\* floats: a newly published version is picked up without a commit/);

// Lock files.
assert.ok(find(analyze(props("<NuGetAuditMode>all</NuGetAuditMode>")), /No lock file/));
assert.ok(find(analyze(props("<NuGetAuditMode>all</NuGetAuditMode>", "<RestorePackagesWithLockFile>true</RestorePackagesWithLockFile>")), /locked mode is not set here/));
assert.ok(find(analyze(props("<NuGetAuditMode>all</NuGetAuditMode>", "<RestorePackagesWithLockFile>true</RestorePackagesWithLockFile>", "<RestoreLockedMode>true</RestoreLockedMode>")), /NU1004/));
out = analyze(props(...QUIET));
assert.deepEqual(where(out), [], "audit all, a lock file and locked mode on CI: nothing to report");
assert.equal(row(out, "RestoreLockedMode").value, "when '$(CI)' == 'true'");

// Comments mentioning <Project> do not split a file, nor does an old-style ProjectReference's <Project> GUID; refusals.
out = analyze(`<Project ToolsVersion="15.0">
  <PropertyGroup><TargetFramework>net48</TargetFramework></PropertyGroup>
  <ItemGroup>
    <ProjectReference Include="../Lib/Lib.csproj">
      <Project>{77102511-793A-4F72-96E8-0705C60C0718}</Project>
    </ProjectReference>
  </ItemGroup>
</Project>`);
assert.deepEqual(out.files, ["project"]);
assert.equal(analyze(`<!-- copied from another <Project> -->\n${props(...QUIET)}`).files.length, 1);
assert.throws(() => analyze(""), /Paste a \.csproj/);
assert.throws(() => analyze("<packages><package id=\"A\" version=\"1.0.0\" /></packages>"), /packages\.config/);
assert.throws(() => analyze("<configuration />"), /No <Project> element/);
assert.throws(() => analyze("<Project><PropertyGroup></Project>"), /File 1: Line 1/);
assert.ok(RestoreSettings.links().every(u => u.startsWith("https://")));
console.log("restore settings OK — real files, audit mode and its .NET 10 default, level, NoWarn, suppressions, TreatWarningsAsErrors, CPM errors NU1008/NU1010/NU1011, VersionOverride, floating and unbounded versions, lock files, file order and refusals.");
