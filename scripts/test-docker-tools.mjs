// Checks the Dockerfile checker. Run: node scripts/test-docker-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["deadlines.js", "project-tools.js", "redact-tools.js", "docker-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { parse, image, analyze, links, LIMIT } = window.DockerfileCheck;
const runtimes = JSON.parse(readFileSync(new URL("../public/releases.json", import.meta.url), "utf8")).runtimes;
const NOW = Date.parse("2026-11-01T12:00:00Z");
const D = lines => lines.join("\n");
const lv = (r, line) => r.findings.filter(f => f.line === line).map(f => f.level);

// Parsing: continuations (with a comment inside), heredocs, the escape directive.
const p = parse(D(["# syntax=docker/dockerfile:1", "FROM alpine:3.20", "RUN apk add \\", "  # a comment inside", "  curl", "RUN <<EOF", "echo one", "echo two", "EOF", "CMD [\"sh\"]"]));
assert.deepEqual(p.map(i => [i.op, i.line]), [["FROM", 2], ["RUN", 3], ["RUN", 6], ["CMD", 10]]);
assert.equal(p[1].args, "apk add  curl");
assert.match(p[2].raw, /echo one\necho two$/);
assert.equal(parse(D(["# escape=`", "FROM mcr.microsoft.com/windows/servercore:ltsc2022", "RUN dir `", "  c:\\"]))[1].args, "dir  c:\\");
assert.deepEqual(image("mcr.microsoft.com/dotnet/aspnet:8.0-alpine@sha256:abc"), { repo: "mcr.microsoft.com/dotnet/aspnet", tag: "8.0-alpine", digest: "sha256:abc" });
assert.deepEqual(image("localhost:5000/app"), { repo: "localhost:5000/app", tag: "", digest: "" });
assert.throws(() => parse("not a dockerfile at all!"), /NOT is not a Dockerfile instruction|not is not/);
assert.throws(() => parse("{ \"json\": 1 }"), /expected an instruction/);
assert.throws(() => analyze("RUN echo hi", runtimes), /RUN before the first FROM|No FROM/);
assert.throws(() => parse(" ".repeat(LIMIT + 1)), /under 300,000/);

// A careful .NET 10 Dockerfile: no findings.
const SHA = "@sha256:" + "a".repeat(64);
const clean = analyze(D([
  "FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build", "WORKDIR /src", "COPY . .", "RUN dotnet publish -c Release -o /app",
  `FROM mcr.microsoft.com/dotnet/aspnet:10.0${SHA} AS final`, "WORKDIR /app", "COPY --from=build /app .", "USER $APP_UID", "EXPOSE 8080",
  "ENTRYPOINT [\"dotnet\", \"Api.dll\"]"]), runtimes, NOW);
assert.deepEqual(clean.findings, []);
assert.deepEqual(clean.stages.map(s => [s.name, s.final, s.user]), [["build", false, null], ["final", true, "$APP_UID"]]);

// The risky shapes.
const r = analyze(D([
  "FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build",                       // 1  .NET 8 ends in 9 days
  "ARG NUGET_TOKEN",                                                      // 2  sensitive name
  "WORKDIR src",                                                          // 3  relative
  "COPY .env ./",                                                         // 4  credentials file
  "RUN apt-get update",                                                   // 5  update alone
  "RUN apt-get install -y curl && curl -fsSL https://x.example/i.sh | bash", // 6  install without update; curl | bash
  "FROM node",                                                            // 7  no tag
  "FROM build AS build",                                                  // 8  duplicate stage name
  "FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final",                    // 9  .NET 8; root; port 80
  "MAINTAINER me@example.com",                                            // 10
  "ENV API_KEY sk-ant-" + "Q".repeat(30),                                 // 11 a key, legacy form
  "RUN useradd -m app",                                                   // 12 app exists on .NET 8
  "ADD https://example.com/tool.tgz /opt/",                               // 13 no checksum
  "EXPOSE 80 8443:443",                                                   // 14 host mapping
  "CMD dotnet Api.dll",                                                   // 15 shell form
  "CMD [\"dotnet\", \"Api.dll\"]"                                         // 16 second CMD
]), runtimes, NOW);
assert.deepEqual(lv(r, 1), ["warn"], ".NET 8 support ends within 60 days");
assert.match(r.findings.find(f => f.line === 1).text, /\.NET 8 support ends 2026-11-10, in 9 days\. A build stage/);
assert.deepEqual(lv(r, 2), ["warn"]);
assert.deepEqual(lv(r, 3), ["info"]);
assert.deepEqual(lv(r, 4), ["high"]);
assert.deepEqual(lv(r, 5), ["warn"]);
assert.deepEqual(lv(r, 6), ["warn", "info"]);
assert.deepEqual(lv(r, 7), ["warn"], "node with no tag; no radar finding without a version");
assert.deepEqual(lv(r, 8), ["high"]);
assert.deepEqual(lv(r, 9).sort(), ["warn", "warn", "warn"], ".NET 8 runtime dates, root user, port 80 on .NET 8");
assert.deepEqual(lv(r, 10), ["info"]);
assert.deepEqual(lv(r, 11), ["high", "info"], "a real key, and the legacy ENV form");
assert.deepEqual(lv(r, 12), ["warn"]);
assert.deepEqual(lv(r, 13), ["info"]);
assert.deepEqual(lv(r, 14), ["warn"]);
assert.deepEqual(lv(r, 15), ["warn"]);
assert.deepEqual(lv(r, 16), ["warn"], "only the last CMD counts");
assert.ok(!JSON.stringify(r).includes("Q".repeat(30)), "the key itself is never repeated");
assert.ok(r.findings.every((f, k, a) => !k || "hwi".indexOf(a[k - 1].level[0]) <= "hwi".indexOf(f.level[0])), "most severe first");

// Port 80 is fine when the app is told to use it; out-of-support Node is a Risk; a stage alias resolves to its image.
const port = analyze(D(["FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS base", "ENV ASPNETCORE_HTTP_PORTS=80", "FROM base", "USER app", "EXPOSE 80"]), runtimes, NOW);
assert.deepEqual(port.findings.filter(f => /8080/.test(f.text)), [], "ENV set in an inherited stage counts");
assert.deepEqual(analyze(D(["FROM node:24 AS base", "USER node", "FROM base", "CMD [\"node\", \"s.js\"]"]), runtimes, NOW).findings, [], "so does an inherited USER");
const old = analyze(D(["FROM node:18-alpine", "USER node", "CMD [\"node\", \"s.js\"]"]), runtimes, NOW);
assert.deepEqual(old.findings.map(f => f.level), ["high"], "Node 18 is older than every Node row on the radar");
const alias = analyze(D(["FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS base", "FROM base AS final", "EXPOSE 80"]), runtimes, NOW);
assert.ok(alias.findings.some(f => f.line === 2 && /8080/.test(f.text)), "the final stage's base image is followed through the alias");

// Review fixes (2026-11-02): apt-get with options before update; templates and certificates are not credentials.
assert.deepEqual(analyze(D(["FROM debian:12", "RUN apt-get -qq update && apt-get -qq install -y curl", "USER 1000", "CMD [\"curl\"]"]), runtimes, NOW).findings, []);
assert.deepEqual(analyze(D(["FROM node:24", "COPY .env.example .env.sample ./", "COPY corp-root-ca.pem /usr/local/share/ca-certificates/corp.crt", "USER node", "CMD [\"node\", \"s.js\"]"]), runtimes, NOW).findings, []);
assert.deepEqual(analyze(D(["FROM node:24", "COPY server-key.pem /c/", "COPY site.pfx /c/", "COPY .env.production ./", "USER node", "CMD [\"node\", \"s.js\"]"]), runtimes, NOW).findings.map(f => f.line), [2, 3, 4]);

// Wiring.
assert.ok(links().length >= 5 && links().every(u => u.startsWith("https://") && !u.includes("#")));
assert.match(readFileSync(new URL("../public/docker-tools.html", import.meta.url), "utf8"), /docker-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="docker-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/docker +\/docker-tools +302$/m);

console.log("Dockerfile OK — continuations, heredocs, escape directive, pinning, radar dates, root, .NET 8 port and app user, secrets, apt, pipes, CMD form and stages.");
