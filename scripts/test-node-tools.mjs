// Checks the Node.js version pins page. Run: node scripts/test-node-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["deadlines.js", "version-tools.js", "node-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links, pins } = NodeVersions;
// A snapshot of the radar's Node lines on 15 November 2026, so the morning refresh cannot move these expectations.
const RADAR = [
  { stack: "node", name: "Node 26", track: "LTS", version: "26.13.1", eol: "2029-04-30", note: "LTS ('Lithium') since 28 Oct 2026." },
  { stack: "node", name: "Node 24", track: "Maintenance", version: "24.22.3", eol: "2028-04-30" },
  { stack: "node", name: "Node 22", track: "Maintenance", version: "22.23.5", eol: "2027-04-30", guide: "https://nodejs.org/en/blog/migrations/v22-to-v24" },
  { stack: "dotnet", name: ".NET 10", version: "10.0.15", eol: "2028-11-14" }
];
const TODAY = new Date("2026-11-15T00:00:00Z");
const run = text => analyze(text, RADAR, TODAY);
const at = out => out.findings.map(f => `${f.level} ${f.where}`);
const status = out => out.pins.map(p => `${p.pin}: ${p.status}`);

// One-line files: .nvmrc, .node-version, node -v. LTS names, lts/*, lts/-n, comments.
assert.deepEqual(status(run("lts/*")), ["lts/*: supported until 30 April 2029"]);
assert.deepEqual(status(run("lts/-1\n")), ["lts/-1: supported until 30 April 2028"]);
assert.deepEqual(at(run("# CI and local\nlts/iron\n")), ["high line 2 · .nvmrc / .node-version"], "Iron is Node 20, end of life");
let out = run("v22.11.0");
assert.deepEqual(at(out), ["warn line 1 · .nvmrc / .node-version", "info line 1 · .nvmrc / .node-version"]);
assert.match(out.findings[0].text, /below 22\.23\.5/);
assert.match(out.findings[1].text, /ends 30 April 2027, in 166 days/);
assert.equal(out.findings[1].url, "https://nodejs.org/en/blog/migrations/v22-to-v24");
assert.deepEqual(at(run("26.13.1")), [], "the newest patch of a supported line");
assert.deepEqual(at(run("26")), []);
assert.equal(run("node").findings[0].level, "warn", "the newest release, whatever line");
assert.equal(run("lts/carbonara").findings[0].level, "warn");
assert.match(run("28").findings[0].text, /^28 allows only Node 28, newer than any LTS line on the release radar \(26 is the newest\)/);
assert.match(run('{"engines":{"node":"29.1.0 - 29.2.0"}}').findings[0].text, /Node 29/);
assert.deepEqual(status(run("v10.17")), ["v10.17: end of life"], "major.minor pins (a survey bug)");
assert.match(run('{"engines":{"node":">=30 <29"}}').findings[0].text, /matches no Node release/);

// package.json: engines (a claim, so an EOL floor is a Note), volta and devEngines.runtime (what tools install).
out = run(JSON.stringify({ name: "x", engines: { node: ">=18" }, volta: { node: "22.11.0" }, devEngines: { runtime: { name: "node", version: "^24.3" } } }, null, 2));
assert.deepEqual(out.pins.map(p => p.source), ["engines.node", "volta.node", "devEngines.runtime"]);
assert.deepEqual(at(out), ["warn line 7 · volta.node", "info line 4 · engines.node", "info line 7 · volta.node"]);
assert.match(out.findings[1].text, /end-of-life Node 18, 19, 20, 21, 23 and 25/);
assert.deepEqual(at(run('{"engines":{"node":"^22.12.0 || >=24"}}')), ["info line 1 · engines.node"], "25 is end of life too");
assert.deepEqual(at(run('{"devEngines":{"runtime":[{"name":"bun","version":"1"},{"name":"node","version":"26.x"}]}}')), []);
assert.match(run('{"engines":{"node":">= banana"}}').findings[0].text, /not a version or range npm's semver accepts/);

// Dockerfile: tags with variants, ARG defaults, codenames, lts, latest, prerelease, digests.
out = run(["ARG NODE_VERSION=20", "FROM node:${NODE_VERSION}-alpine AS build", "FROM node:22.11.0-bookworm-slim", "FROM node:lts-alpine", "FROM node",
  "FROM node:27.0.0-alpha.0.1.0-alpine3.23", "FROM docker.io/library/node:jod@sha256:" + "a".repeat(64), "FROM nginx:1.27"].join("\n"));
assert.deepEqual(status(out), ["20-alpine: end of life", "22.11.0-bookworm-slim: can't reach 22.23.5", "lts-alpine: supported until 30 April 2029",
  "latest: moves without a change here", "27.0.0-alpha.0.1.0-alpine3.23: not for production", "jod@sha256:" + "a".repeat(64) + ": check Node inside the image"]);
assert.ok(out.findings.some(f => /docker build --pull/.test(f.text)), "floating tags need a rebuild");
assert.ok(out.findings.some(f => /These pins disagree/.test(f.text)) === false, "stages of one Dockerfile are one source");
const digest = "sha256:" + "b".repeat(64);
for (const ref of ["node@" + digest, "node:24@" + digest, "node:latest@" + digest, "node:20.0.0@" + digest]) {
  const fixed = run("FROM " + ref + " AS build");
  assert.equal(fixed.pins[0].means, "fixed image digest");
  assert.ok(fixed.pins[0].pin.endsWith(digest));
  assert.deepEqual(fixed.findings.map(f => f.url), [NodeVersions.SRC.digest]);
}
assert.equal(run("ARG BASE=24@" + digest + "\nFROM node:${BASE}").pins[0].means, "fixed image digest");
assert.equal(run("ARG V=20\nFROM node:${V}\nARG V=24\nFROM node:${V}").pins[1].pin, "20");
assert.equal(run("FROM node:24@${DIGEST}").pins[0].status, "not read");

// GitHub Actions: values, flow and block matrices, env references, check-latest; CI on an EOL line is a Check.
out = run(["env:", "  NODE: 24", "jobs:", "  t:", "    strategy:", "      matrix:", "        node-version: [20.x, 22.x]", "    steps:", "      - uses: actions/setup-node@v4",
  "        with:", "          node-version: ${{ matrix.node-version }}", "      - uses: actions/setup-node@v4", "        with:", "          node-version: ${{ env.NODE }}",
  "      - uses: actions/setup-node@v4", "        with:", "          node-version-file: .nvmrc"].join("\n"));
assert.deepEqual(status(out), ["20.x: end of life", "22.x: supported until 30 April 2027", "24: supported until 30 April 2028"]);
assert.deepEqual(at(out).slice(0, 1), ["warn line 7 · setup-node"]);
assert.ok(out.findings.some(f => /check-latest: true/.test(f.text)));
assert.ok(!run("node-version: 24\ncheck-latest: true").findings.some(f => /check-latest/.test(f.text)));
assert.deepEqual(status(run("matrix:\n  node:\n    - 22\n    - 26\nsteps:\n  - with:\n      node-version: ${{ matrix.node }}")), ["22: supported until 30 April 2027", "26: supported until 30 April 2029"]);
assert.equal(run("node-version: ${{ inputs.node }}").pins[0].status, "not read");

// Azure Pipelines: versionSpec / version, task defaults, versionSource fromFile, variables, NodeTool@0 deprecated.
out = run(["steps:", "- task: UseNode@1", "  displayName: Node", "- script: npm ci", "- task: NodeTool@0", "  inputs:", "    versionSpec: '22.x'", "- task: UseNode@1",
  "  inputs:", "    versionSource: fromFile", "    versionFilePath: .nvmrc", "- task: UseNode@1", "  inputs:", "    version: $(nodeVersion)"].join("\n"));
assert.deepEqual(out.pins.map(p => `${p.source} ${p.pin}`), ["UseNode@1 (default) 10.x", "NodeTool@0 22.x", "UseNode@1 $(nodeVersion)"]);
assert.ok(out.findings.some(f => /deprecated/.test(f.text)) && out.findings.some(f => /installs its default/.test(f.text)));

// App Service: linuxFxVersion, az's NODE:, WEBSITE_NODE_DEFAULT_VERSION in every shape.
assert.deepEqual(status(run('{"siteConfig":{"linuxFxVersion":"NODE|22-lts"}}')), ["22: supported until 30 April 2027"]);
assert.deepEqual(status(run("az webapp config set --linux-fx-version NODE:26-lts")), ["26: supported until 30 April 2029"]);
assert.deepEqual(status(run('[\n  {\n    "name": "WEBSITE_NODE_DEFAULT_VERSION",\n    "slotSetting": false,\n    "value": "~16"\n  }\n]')), ["~16: end of life"]);
assert.deepEqual(status(run("appSettings: [\n  { name: 'WEBSITE_NODE_DEFAULT_VERSION'\n    value: '~24' }\n]")), ["~24: supported until 30 April 2028"]);
assert.match(run("WEBSITE_NODE_DEFAULT_VERSION=26.13.1").findings[0].text, /Learn recommends WEBSITE_NODE_DEFAULT_VERSION="~26"/);

// Other files, and pins that disagree across files.
assert.deepEqual(status(run("python 3.12.1\nnodejs 20.11.1\n")), ["20.11.1: end of life"]);
assert.deepEqual(status(run("[tools]\nnode = \"24\"\n")), ["24: supported until 30 April 2028"]);
out = run("FROM node:22-alpine\n\n# .github/workflows/ci.yml\nnode-version: 24\n");
assert.match(out.findings.find(f => f.where === "pins").text, /Dockerfile FROM \(line 1\) → 22, setup-node \(line 4\) → 24/);

// The page's examples: three real MIT files and one written for the page (scripts/fixtures/node/SOURCES.md).
const fixture = f => readFileSync(new URL(`./fixtures/node/${f}`, import.meta.url), "utf8");
assert.deepEqual(at(run(fixture("baby-tracker.Dockerfile"))), ["high line 1 · Dockerfile FROM", "high line 11 · Dockerfile FROM", "high line 22 · Dockerfile FROM"]);
assert.deepEqual(at(run(fixture("discord-ai-moderator.ci.yml"))), ["warn line 15 · setup-node", "warn line 15 · setup-node"]);
out = run(fixture("planetary-explorer.frontend.bicep"));
assert.deepEqual(status(out), ["20: end of life", "~20: end of life"], "Microsoft's sample deploys NODE|20-lts and ~20");
out = run(fixture("several-files.txt"));
assert.deepEqual(at(out), ["warn line 5 · volta.node", "info pins", "info line 4 · engines.node", "info line 5 · volta.node", "info line 9 · Dockerfile FROM", "info line 24 · setup-node"]);
assert.match(out.findings[1].text, /volta\.node \(line 5\) → 22, Dockerfile FROM \(line 9\) → 24, Dockerfile FROM \(line 13\) → 24, setup-node \(line 24\) → 26/);
assert.equal(run("﻿FROM node:26-alpine").pins.length, 1, "a byte-order mark (a real Dockerfile had one)");
assert.deepEqual(status(run("with: { node-version: ${{ env.NODE }} }\nenv:\n  NODE: 26")), ["26: supported until 30 April 2029"], "flow mappings");
assert.deepEqual(status(run(">=18.17.x")), [">=18.17.x: supported"], "ranges in .node-version (setup-node reads them)");
assert.throws(() => run("- uses: actions/setup-node@v4\n  with:\n    node-version-file: .nvmrc"), /reads the Node version from \.nvmrc\. Paste that file too/);

// Refusals and limits.
assert.throws(() => run("hello\nworld"), /No Node\.js version found/);
assert.throws(() => run("  "), /Paste a file/);
assert.throws(() => analyze("22", [], TODAY), /no Node lines/);
assert.throws(() => run("x".repeat(200001)), /under 200,000/);

// The radar the page really loads still has Node lines the page can read.
const live = JSON.parse(readFileSync(new URL("../public/releases.json", import.meta.url), "utf8")).runtimes;
assert.ok(analyze("lts/*", live).lines.length >= 2);
assert.equal(pins("lts/*")[0].raw, "lts/*");

// Links, page and hub wiring.
assert.ok(links().every(u => u.startsWith("https://")));
const page = readFileSync(new URL("../public/node-tools.html", import.meta.url), "utf8");
assert.match(page, /version-tools\.js\?v=/); assert.match(page, /node-tools\.js\?v=/); assert.match(page, /fetch\("releases\.json"/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="node-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/node +\/node-tools +302$/m);

console.log("Node.js versions OK — one-line files and LTS names, package.json, Dockerfile tags, setup-node, Azure Pipelines, App Service, disagreeing pins and refusals.");
