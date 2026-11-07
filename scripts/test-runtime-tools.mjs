// Checks the installed .NET runtimes report. Run: node scripts/test-runtime-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["deadlines.js", "project-tools.js", "runtime-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, read } = DotnetRuntimes;
// A fixed radar and date, so the test does not change as the morning run refreshes releases.json.
const RADAR = [
  { stack: "dotnet", name: ".NET 10", track: "LTS", version: "10.0.14", eol: "2028-11-14", url: "https://endoflife.date/dotnet" },
  { stack: "dotnet", name: ".NET 9", track: "STS", version: "9.0.22", eol: "2026-11-10", url: "https://endoflife.date/dotnet" },
  { stack: "dotnet", name: ".NET 8", track: "LTS", version: "8.0.33", eol: "2026-11-10", url: "https://endoflife.date/dotnet" }];
const NOW = Date.parse("2026-11-06T12:00:00Z");
const run = (text, radar = RADAR, now = NOW) => analyze(text, radar, now);
const where = out => out.findings.map(f => `${f.level} ${f.subject}`);

// The three command shapes, paths optional (people trim them), a bare SDK version only under --info's heading.
let r = read("Microsoft.NETCore.App 8.0.26 [C:\\Program Files\\dotnet\\shared\\Microsoft.NETCore.App]\n 10.0.202 [/usr/share/dotnet/sdk]\nMicrosoft.AspNetCore.App    10.0.10\n10.0.100\n Version: 10.0.6");
assert.deepEqual([r.runtimes.map(x => x.text), r.sdks.map(x => x.text)], [["8.0.26", "10.0.10"], ["10.0.202"]]);
r = read(".NET SDKs installed:\n  10.0.100\n  11.0.100-rc.2.26502.107\n\n.NET runtimes installed:\n  Microsoft.NETCore.App 10.0.0");
assert.deepEqual([r.sdks.map(x => x.text), r.runtimes.length], [["10.0.100", "11.0.100-rc.2.26502.107"], 1]);

// This machine's real `dotnet --info` (Windows, captured 6 November 2026): .NET 6 leftovers, 8/9/10 each behind the radar's patch.
let out = run(readFileSync(new URL("./fixtures/runtimes/windows-dotnet-info.txt", import.meta.url), "utf8"));
assert.deepEqual(out.counts, { runtimes: 12, sdks: 1 });
assert.deepEqual(where(out), ["high .NET 6", "warn .NET 8", "warn .NET 9", "warn .NET 8.0", "warn .NET 9.0", "warn .NET 10.0", "info .NET Runtime 6.0"]);
assert.match(out.findings[0].text, /out of support.*\.NET Runtime 6\.0\.11, \.NET Runtime 6\.0\.16, Windows Desktop Runtime 6\.0\.11\) gets no security fixes/);
assert.match(out.findings[1].text, /support ends 2026-11-10, in 4 days.*stops getting security fixes then/);
assert.match(out.findings[3].text, /^ASP\.NET Core Runtime 8\.0\.26, \.NET Runtime 8\.0\.26, Windows Desktop Runtime 8\.0\.26: 7 patches behind 8\.0\.33.*"need the latest patch update installed to qualify for support"/);
assert.match(out.findings[5].text, /8 patches behind 10\.0\.14/);
assert.match(out.findings[6].text, /6\.0\.11 is not used: framework-dependent apps run on the highest patch installed, 6\.0\.16/);
assert.equal(out.findings[3].url, "https://dotnet.microsoft.com/en-us/download/dotnet/8.0");
const net8 = out.rows.find(x => x.name === "Microsoft.NETCore.App" && x.line === "8.0");
assert.deepEqual([net8.used, net8.latest], ["8.0.26", "8.0.33"]);

// Up to date on a supported version: nothing to say. One patch behind is singular; uneven patches say "up to".
assert.deepEqual(run("Microsoft.NETCore.App 10.0.14 [/usr/share/dotnet/shared/Microsoft.NETCore.App]").findings, []);
assert.match(run("Microsoft.NETCore.App 10.0.13").findings[0].text, /: 1 patch behind 10\.0\.14/);
assert.match(run("Microsoft.NETCore.App 10.0.10\nMicrosoft.AspNetCore.App 10.0.12").findings[0].text, /up to 4 patches behind/);
// An older patch next to a newer one is unused, whatever the newer one's state.
assert.deepEqual(where(run("Microsoft.NETCore.App 10.0.12\nMicrosoft.NETCore.App 10.0.14")), ["info .NET Runtime 10.0"]);
// After the end date, the same 8.0 line is a Risk, and the patch level no longer matters.
assert.deepEqual(where(run("Microsoft.NETCore.App 8.0.30", RADAR, Date.parse("2026-11-11T12:00:00Z"))), ["high .NET 8"]);
// Prereleases: a newer major than the radar, or a preview of a tracked one.
assert.deepEqual(where(run("Microsoft.NETCore.App 11.0.0-rc.2.26502.107")), ["info .NET Runtime 11.0"]);
assert.match(run("Microsoft.NETCore.App 10.0.0-rc.2.25502.107").findings[0].text, /prerelease build, not a supported release: replace it with 10\.0\.14/);

// SDKs: support by major; several of one major is a note.
out = run(".NET SDKs installed:\n  8.0.404 [C:\\x]\n  8.0.415 [C:\\x]\n  10.0.202 [C:\\x]");
assert.deepEqual(where(out), ["warn .NET SDK 8", "info .NET SDK 8"]);
assert.match(out.findings[0].text, /Builds on the 8\.x SDKs \(8\.0\.404, 8\.0\.415\) get no fixes after that/);
// Without the radar, nothing is invented.
out = run("Microsoft.NETCore.App 8.0.11", []);
assert.deepEqual(where(out), ["info radar"]);
assert.equal(out.rows[0].support, "The radar has no .NET dates to compare with.");

// Refusals.
assert.throws(() => run(" "), /Paste the output of dotnet --list-runtimes/);
assert.throws(() => run("dotnet: command not found"), /No runtimes or SDKs found/);

// Wiring.
assert.equal(DotnetRuntimes.links().length, 7);
assert.match(readFileSync(new URL("../public/runtime-tools.html", import.meta.url), "utf8"), /runtime-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="runtime-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/runtimes +\/runtime-tools +302$/m);

console.log("Installed .NET runtimes OK — the three command shapes, a real dotnet --info, support dates, latest patches, unused patches, prereleases and SDKs.");
