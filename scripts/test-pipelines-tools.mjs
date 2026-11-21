// Checks the Azure Pipelines YAML checker. Run: node scripts/test-pipelines-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["deadlines.js", "actions-tools.js", "pipelines-tools.js"])
  new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links } = AzurePipelines;
const fixture = f => readFileSync(new URL(`./fixtures/pipelines/${f}`, import.meta.url), "utf8");
const NOW = Date.parse("2026-11-20T12:00:00Z");
const run = (yaml, now = NOW) => analyze(yaml, now);
const has = (r, level, re) => r.findings.some(f => f.level === level && re.test(f.text));
const summary = r => r.findings.map(f => `${f.level} ${f.line}`);

// Real Node build: a deprecated image, persisted credentials, a token on a command line.
const bake = run(fixture("azure-bake.azure-pipelines.yml"));
assert.deepEqual(summary(bake), ["warn 41", "warn 45", "warn 89"]);
assert.ok(has(bake, "warn", /^Ubuntu-22\.04 is deprecated and will be removed on 17 April 2027, in 148 days; brownouts that fail jobs run 23 March to 14 April 2027/));
assert.ok(has(bake, "warn", /^\$\(SonarQubeToken\) puts a secret/));
assert.deepEqual(bake.facts, [["Steps", "8 (7 tasks)"], ["Hosted images", "Ubuntu-22.04"]]);

// Real matrix of old images: every job's image is gone.
const pmm = run(fixture("pmm.azure-pipelines.yml"));
assert.deepEqual(pmm.findings.map(f => f.level), ["high", "high", "high", "high", "high"]);
assert.ok(has(pmm, "high", /^windows-2019 is retired \(since 31 December 2025\)/));
assert.ok(has(pmm, "high", /^ubuntu-20\.04 is retired: /));
assert.ok(has(pmm, "high", /^macos-11 is not among Microsoft's hosted images any more/));
assert.equal(pmm.facts[1][1], "windows-2019 ×2, ubuntu-20.04, macos-10.15, macos-11");

// Written release pipeline: every other rule; env: mapping is the right way and gets nothing.
const rel = run(fixture("release.azure-pipelines.yml"));
assert.deepEqual(summary(rel), ["high 11", "high 19", "high 27", "warn 22", "warn 23", "warn 45", "info 44"]);
assert.ok(has(rel, "high", /^macOS-14 is deprecated and will be removed on 23 November 2026, in 3 days/));
assert.ok(has(rel, "warn", /^\$\(Build\.SourceBranchName\), \$\(Build\.SourceVersionMessage\) are written by whoever pushes/));
assert.ok(!rel.findings.some(f => /notifyToken/.test(f.text)), "a secret mapped through env: is the right way");
assert.ok(!/Contoso-Release-2026|k3y-2c9f81e0d7a4b5/.test(JSON.stringify(rel)), "secret values never reach the output");

// Images: removal day by UTC calendar day, then retired; case-insensitive labels; current and variable images.
const image = (label, now = NOW) => run(`pool:\n  vmImage: ${label}\nsteps:\n- script: echo hi\n`, now);
assert.ok(has(image("macos-14", Date.parse("2026-11-22T23:59:59Z")), "high", /in 1 day;/));
assert.ok(has(image("macos-14", Date.parse("2026-11-23T00:00:00Z")), "high", /^macos-14 was removed on 23 November 2026: jobs that ask for it fail/));
assert.ok(has(image("ubuntu-22.04", Date.parse("2027-01-17T12:00:00Z")), "high", /in 90 days/), "within 90 days: a risk");
assert.ok(has(image("ubuntu-22.04", Date.parse("2027-01-16T12:00:00Z")), "warn", /in 91 days/));
for (const l of ["ubuntu-latest", "windows-2025-vs2026", "macOS-15", "$(imageName)", "${{ parameters.image }}"]) assert.equal(image(l).findings.length, 0, l);
assert.ok(has(image("VS2017-Win2016"), "high", /not among Microsoft's hosted images/));
assert.ok(has(image("macOS-10.15"), "high", /not among/));

// Scripts: untrusted values and secrets in macros, in steps and in task inputs; bash's own $(pwd) is not a macro.
const step = s => run(`steps:\n${s}`);
assert.ok(has(step("- bash: echo $(Build.SourceVersionMessage)"), "warn", /written by whoever pushes/));
assert.ok(has(step("- pwsh: Write-Host '$(System.PullRequest.SourceBranch)'"), "warn", /written by whoever pushes/));
assert.ok(!has(step("- bash: echo $(Build.SourcesDirectory) $(Build.BuildId)"), "warn", /whoever pushes/), "read-only system values the pusher does not choose");
assert.ok(has(step("- script: curl -u :$(System.AccessToken) https://dev.azure.com"), "warn", /System\.AccessToken\) puts a secret/));
assert.equal(step("- script: cd $(pwd)/build && make").findings.length, 0, "$(pwd) is bash");
assert.ok(has(step("- task: AzurePowerShell@5\n  inputs:\n    Inline: Connect-X -Secret $(clientSecret)"), "warn", /\$\(clientSecret\)/));
assert.equal(step("- script: ./deploy.sh\n  env:\n    TOKEN: $(System.AccessToken)").findings.length, 0);
assert.equal(step("- script: echo $(tokenEndpoint) $(passwordFile)").findings.length, 0, "names about secrets");
// Logging commands: a literal value is a risk; a computed one is not in the file.
assert.ok(has(step('- bash: echo "##vso[task.setvariable variable=k;issecret=true]Lit3ralValue99"'), "high", /logging command/));
assert.equal(step('- bash: echo "##vso[task.setvariable variable=k;issecret=true]$TOKEN"').findings.length, 0);
assert.equal(step('- bash: echo "##vso[task.setvariable variable=k]plainvalue123"').findings.length, 0, "not a secret variable");

// Checkout and Azure CLI.
assert.ok(has(step("- checkout: self\n  persistCredentials: true"), "warn", /persistCredentials: true/));
assert.equal(step("- checkout: self\n  persistCredentials: false").findings.length, 0);
assert.ok(has(step("- task: AzureCLI@2\n  inputs:\n    addSpnToEnvironment: true\n    inlineScript: az account show"), "info", /addSpnToEnvironment/));
assert.equal(step("- task: AzureCLI@2\n  inputs:\n    addSpnToEnvironment: false").findings.length, 0);

// Secrets written into the YAML: map and list forms, env and inputs; names and run-time values are not secrets.
const vars = v => run(`variables:\n${v}\nsteps:\n- script: echo\n`);
assert.ok(has(vars("  dbPassword: S3cretValue!"), "high", /"dbPassword" holds a value/));
assert.ok(has(vars("- name: ApiKey\n  value: abcd1234efgh5678"), "high", /Variable "ApiKey"/));
for (const v of ["  dbPassword: $(fromKeyVault)", "  dbPassword: ${{ parameters.pw }}", "  apiKeyName: payments-key-2026", "  SecretsFilter: github-token-code-oss",
  "  publishFeedCredentials: 'CI-AzurePipelines'", "  AzureServicesAuthConnectionString: RunAs=Developer;DeveloperTool=AzureCli", "  token: changeme"])
  assert.equal(vars(v).findings.length, 0, v);
assert.ok(has(vars("  StorageConnectionString: DefaultEndpointsProtocol=https;AccountName=a;AccountKey=abc123=="), "high", /StorageConnectionString/));
assert.ok(has(step("- task: Docker@2\n  inputs:\n    password: hunter2hunter2"), "high", /"password" holds a value/));

// Template expressions as keys (conditional insertion) parse, and their contents are checked.
const cond = run("steps:\n- ${{ if eq(parameters.os, 'Linux') }}:\n  - bash: echo $(Build.SourceBranchName)\n");
assert.ok(has(cond, "warn", /written by whoever pushes/));

// Refusals.
assert.throws(() => run(""), /Paste an azure-pipelines\.yml/);
assert.throws(() => run("- just\n- a list"), /not a mapping/);
assert.throws(() => run("steps:\n\t- script: x"), /Line 2: a tab in the indentation/);
assert.throws(() => run("---\na: 1\n---\nb: 2"), /more than one YAML document; paste one pipeline at a time/);

// The page's examples are the fixtures, and the page, hub and redirect are wired.
const page = readFileSync(new URL("../public/pipelines-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
for (const f of ["deadlines.js", "actions-tools.js", "pipelines-tools.js"]) assert.match(page, new RegExp(`${f.replace(".", "\\.")}\\?v=`));
assert.ok(links().every(u => u.startsWith("https://learn.microsoft.com/")));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="pipelines-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/pipelines +\/pipelines-tools +302$/m);

console.log("Azure Pipelines OK — hosted images by date, untrusted and secret macros, logging commands, checkout credentials, Azure CLI, secrets in the YAML, template expressions and refusals.");
