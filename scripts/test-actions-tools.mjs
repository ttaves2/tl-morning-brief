// Checks the GitHub Actions workflow checker. Run: node scripts/test-actions-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["redact-tools.js", "actions-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { parse, analyze, links, untrusted, ref, LIMIT, LINE } = window.ActionsWorkflow;
const y = lines => lines.join("\n");
const plain = v => JSON.parse(JSON.stringify(v));
const levels = (r, where) => r.findings.filter(f => f.where === where).map(f => f.level);

// YAML: the shapes workflows use.
assert.deepEqual(plain(parse(y([
  "# leading comment", "---", "name: \"CI # not a comment\"", "on: [push, 'pull_request']", "env:", "  A: 'it''s'", "  B: plain # comment", "  C:", "  D: ~",
  "jobs:", "  j:", "    steps:", "    - run: |", "        echo one", "", "          indented", "        # kept: inside the script", "      shell: bash",
  "    - run: >-", "        folded", "        text", "    - with: { a: 1, b: [x, \"y, z\"] }", "      uses: ./local"
]))), {
  name: "CI # not a comment", on: ["push", "pull_request"], env: { A: "it's", B: "plain", C: null, D: null },
  jobs: { j: { steps: [{ run: "echo one\n\n  indented\n# kept: inside the script\n", shell: "bash" }, { run: "folded text" }, { with: { a: "1", b: ["x", "y, z"] }, uses: "./local" }] } }
});
assert.deepEqual(plain(parse(y(["on:", "  push:", "    branches: [", "      main,", "      'release/*'  # comment", "    ]", "a: \"tab\\tand \\u00e9\""]))),
  { on: { push: { branches: ["main", "release/*"] } }, a: "tab\tand é" }, "flow lists may span lines; double-quoted escapes");
assert.deepEqual(plain(parse(y(["x: &base", "  runs-on: ubuntu-latest", "y: *base", "z:", "  - - nested", "    - list", "  -", "    k: v", "c: |+", "  keep", "", "d: end"]))),
  { x: { "runs-on": "ubuntu-latest" }, y: { "runs-on": "ubuntu-latest" }, z: [["nested", "list"], { k: "v" }], c: "keep\n\n", d: "end" }, "anchors, aliases, nested sequences, keep chomping");
assert.equal(parse(y(["a:", "  b: c", "d: e"]))[LINE].d, 3, "line numbers are kept");
// Found against js-yaml 4.1.0 on 789 real Azure Pipelines files (2026-11-20): folded blank lines, escaped line breaks in
// double quotes, spaces beyond a block's indentation, a tab inside block text, and ${{ }} template expressions as keys.
assert.deepEqual(plain(parse(y(["a: >-", "  one", "", "  two", "  three", "b: \"x \\", "   y\"", "c: \"p", "", "  q\"", "d: |", "  l1", "    ", "  l2", "e: |", "  \tindented by a tab"]))),
  { a: "one\ntwo three", b: "x y", c: "p\nq", d: "l1\n  \nl2\n", e: "\tindented by a tab\n" });
assert.deepEqual(plain(parse(y(["steps:", "- ${{ if eq(parameters.os, 'Linux') }}:", "  - bash: echo"]))), { steps: [{ "${{ if eq(parameters.os, 'Linux') }}": [{ bash: "echo" }] }] });
// Review fix (2026-11-01): an anchored or flow item in a list is a value, even with a colon inside; a quoted key is still a key.
assert.deepEqual(plain(parse(y(["a:", "  - &x {b: 1}", "  - *x", "  - \"name\": x", "  - \"q: v\"", "  - [1, 2]"]))),
  { a: [{ b: "1" }, { b: "1" }, { name: "x" }, "q: v", ["1", "2"]] });
assert.throws(() => parse(y(["? complex", ": x"])), /explicit key/);
assert.equal(parse("url: https://example.com/a:b").url, "https://example.com/a:b");
assert.equal(parse(y(["k: first", "  continued"])).k, "first continued");
for (const [src, msg] of [
  [y(["a: 1", "a: 2"]), /Line 2: "a" appears twice/],
  [y(["x: &b", "  k: v", "y:", "  <<: *b"]), /merge key/],
  [y(["a:", "\tb: 1"]), /tab/],
  [y(["a: *missing"]), /no anchor/],
  [y(["a: [1, 2"]), /never closed/],
  [y(["a: 1", "---", "b: 2", "---", "c: 3"]), /more than one YAML document/],
  [y(["a: b", "    c: d"]), /indented more/],
  [y(["a: \"x\" y"]), /unexpected text/]
]) assert.throws(() => parse(src), msg);
assert.throws(() => parse(" ".repeat(LIMIT + 1)), /under 500,000/);

// Untrusted expressions and action references.
assert.deepEqual(untrusted("echo ${{ github.event.issue.title }} ${{ github.event.issue.number }} ${{ github.head_ref }} ${{ github.event['pull_request']['body'] }} ${{ github.event.commits[0].message }} ${{ github.ref }}").map(u => u.path),
  ["github.event.issue.title", "github.head_ref", "github.event.pull_request.body", "github.event.commits[0].message"]);
// Review fix (2026-11-01): both spellings of a workflow input are caught, once each, as a Check.
assert.deepEqual(untrusted("${{ github.event.inputs.env_name }} ${{ inputs.env_name }} ${{ steps.inputs.outputs.x }}").map(u => u.path), ["github.event.inputs.env_name", "inputs.env_name"]);
const inputs = analyze(y(["on: workflow_dispatch", "permissions: {}", "jobs:", "  j:", "    runs-on: ubuntu-latest", "    steps:",
  "      - run: echo \"${{ github.event.inputs.env_name }}\"", "      - run: echo \"${{ inputs.env_name }}\""]));
assert.deepEqual(inputs.findings.map(f => [f.line, f.level]), [[7, "warn"], [8, "warn"]]);
assert.doesNotMatch(inputs.findings[0].text, /outsider/);
assert.equal(ref("actions/checkout@08eba0b27e820071cde6df949e0beb9ba4906955").pin, "sha");
assert.equal(ref("actions/checkout@v4.2.1").pin, "tag");
assert.equal(ref("some/action@main").pin, "branch");
assert.equal(ref("some/action@abc1234").pin, "other");
assert.equal(ref("some/action").pin, "none");
assert.equal(ref("$/.github/actions/setup").pin, "local");
assert.equal(ref("docker://alpine@sha256:" + "a".repeat(64)).pin, "sha");

// A hardened workflow: nothing to report.
const SHA = "08eba0b27e820071cde6df949e0beb9ba4906955";
const clean = analyze(y([
  "name: Deploy", "on:", "  push:", "    branches: [main]", "permissions:", "  contents: read", "jobs:", "  deploy:", "    runs-on: ubuntu-latest",
  "    permissions:", "      contents: read", "      id-token: write", "    environment: production", "    steps:",
  `      - uses: actions/checkout@${SHA} # v4`, `      - uses: azure/login@${SHA}`, "        with:", "          client-id: ${{ secrets.AZURE_CLIENT_ID }}",
  "          tenant-id: ${{ secrets.AZURE_TENANT_ID }}", "          subscription-id: ${{ secrets.AZURE_SUBSCRIPTION_ID }}",
  "      - name: Title via env", "        env:", "          TITLE: ${{ github.event.head_commit.message }}", "          API_TOKEN: ${{ secrets.API_TOKEN }}", "        run: echo \"$TITLE\""
]));
assert.deepEqual(clean.findings, []);
assert.deepEqual(clean.triggers, ["push"]);
assert.equal(clean.jobs[0].permissions, "contents: read, id-token: write; everything else none");

// The risky shapes, each with its level.
const risky = analyze(y([
  "on:", "  pull_request_target:", "  issue_comment:", "env:", "  API_KEY: 3f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c", "jobs:", "  build:", "    runs-on: [self-hosted, linux]", "    steps:",
  "      - uses: actions/checkout@v4", "        with:", "          ref: ${{ github.event.pull_request.head.sha }}",
  "      - name: Greet", "        run: |", "          echo ok", "          echo \"${{ github.event.pull_request.title }}\"", "          echo '${{ github.event.repository.name }}'",
  "      - uses: some/action@main", "      - uses: tj-actions/changed-files@v45", "      - uses: docker://alpine:3.20",
  "      - uses: actions/github-script@v7", "        with:", "          script: console.log(\"${{ github.event.comment.body }}\")",
  "      - uses: azure/login@v2", "        with:", "          creds: ${{ secrets.AZURE_CREDENTIALS }}", "      - run: gh pr checkout ${{ github.event.number }}",
  "  call:", "    uses: org/shared/.github/workflows/deploy.yml@v1", "    secrets: inherit", "    permissions: write-all"
]));
const at = line => risky.findings.filter(f => f.line === line).map(f => f.level);
assert.deepEqual(at(5), ["high"], "a key in env");
assert.deepEqual(at(12), ["high"], "pull_request_target checking out the PR head");
assert.deepEqual(at(16), ["high"], "untrusted title in run, on its own line of the script");
assert.deepEqual(at(17), ["warn"], "the repository's own name: GitHub lists it, but admins set it");
assert.deepEqual(at(18), ["high"], "action on a branch");
assert.deepEqual(at(19), ["warn"], "third-party tag");
assert.deepEqual(at(20), ["info"], "docker tag");
assert.deepEqual(at(23), ["high"], "untrusted text in github-script");
assert.deepEqual(at(24), ["warn"], "azure/login is third-party: tag");
assert.deepEqual(at(26), ["warn"], "azure/login with creds");
assert.deepEqual(at(27), ["high"], "gh pr checkout in pull_request_target");
assert.deepEqual(levels(risky, "job call"), ["high", "warn", "warn", "warn"], "write-all, reusable on a tag, secrets: inherit, write in pull_request_target");
assert.deepEqual(levels(risky, "job build"), ["warn"], "self-hosted in a PR workflow");
assert.deepEqual(levels(risky, "on"), ["warn", "info"]);
assert.match(risky.findings.find(f => f.where === "on" && f.level === "info").text, /^From 2 December 2026, GitHub Actions blocks pull_request_target by default in public repositories.*brownouts on 9 and 16 November/);
assert.ok(links().includes("https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/"));
assert.match(risky.findings.find(f => f.where === "permissions").text, /on job build/);
assert.match(risky.findings.find(f => f.where === "actions").text, /^actions\/checkout@v4, actions\/github-script@v7:/);
assert.equal(risky.findings.filter(f => f.where === "secret").length, 1, "secrets: inherit is not a secret");
assert.deepEqual(risky.findings.map(f => f.level), [...risky.findings].sort((a, b) => "hwi".indexOf(a.level[0]) - "hwi".indexOf(b.level[0]) || a.line - b.line).map(f => f.level));
for (const f of risky.findings) assert.ok(f.url.startsWith("https://docs.github.com/en/actions/") || f.url.startsWith("https://learn.microsoft.com/") || f.url.startsWith("https://github.blog/changelog/"), f.url);

// Untrusted text is fine without a privileged trigger for checkouts; nested secrets mappings are not secrets.
const pr = analyze(y(["on: pull_request", "permissions: {}", "jobs:", "  t:", "    runs-on: ubuntu-latest", "    steps:", `      - uses: actions/checkout@${SHA}`, "        with:", "          ref: ${{ github.event.pull_request.head.sha }}",
  "  r:", `    uses: org/repo/.github/workflows/x.yml@${SHA}`, "    secrets:", "      token: ${{ secrets.T }}"]));
assert.deepEqual(pr.findings, []);
assert.equal(pr.permissions, "none at all");

// Not a workflow.
assert.throws(() => analyze(y(["runs:", "  using: node20"])), /action\.yml/);
assert.throws(() => analyze("- a"), /not a workflow/);
assert.throws(() => analyze("on: push"), /No jobs/);

// npm run links checks the pages this tool builds; the page and hub are wired.
assert.ok(links().length >= 4 && links().every(u => /^https:\/\/(docs\.github\.com|learn\.microsoft\.com|github\.blog\/changelog)\//.test(u) && !u.includes("#")));
assert.match(readFileSync(new URL("../public/actions-tools.html", import.meta.url), "utf8"), /actions-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="actions-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/actions +\/actions-tools +302$/m);

console.log("GitHub Actions OK — YAML shapes and errors, untrusted expressions, privileged checkouts, pinning, permissions, runners, inherit, Azure creds and secrets.");
