// Checks the coding agent permissions review. Run: node scripts/test-agent-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["jsonc.js", "redact-tools.js", "agent-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze } = window.AgentPerms;
const where = out => out.findings.map(f => `${f.level} ${f.rule}`);
const cc = (permissions, extra = {}) => analyze(JSON.stringify({ permissions, ...extra }));
const vs = settings => analyze(JSON.stringify(settings));

// Real files (MIT; repositories and commits in the fixture). Every finding was checked by hand against its rule.
const real = JSON.parse(readFileSync(new URL("./fixtures/agent/real-settings.json", import.meta.url), "utf8")).files;
const run = name => analyze(JSON.stringify(real[name].settings));
assert.deepEqual(where(run("claude-multi-controller-app.json")), [
  "high Bash(node:*)", "high Bash(docker:*)", "high Bash(python:*)", "high Bash(bun:*)", "high Bash(npx:*)", "high Bash(powershell:*)",
  "warn Bash(npm:*)", "warn Bash(yarn:*)", "warn Bash(git:*)", "warn Bash(pip:*)", "warn Bash(pkill:*)", "warn Bash(taskkill:*)", "warn Bash(curl:*)",
  "info permissions.deny", "info hooks"]);
let out = run("claude-fit-framework.json");
assert.equal(out.mode, "acceptEdits");
assert.deepEqual(where(out), ["high Bash(xargs:*)", "warn WebFetch", "warn Bash(gh:*)", "warn Bash(git:*)", "warn Bash(mvn:*)", "warn Bash(npm:*)",
  "warn Bash(curl:*)", "warn Bash(pkill:*)", "warn Bash(chmod:*)", "info permissions.defaultMode", "info permissions.deny"]);
out = run("vscode-jdnss.json");
assert.deepEqual(out.tools, ["VS Code"]);
assert.deepEqual(where(out), ["high awk"]);
assert.ok(out.approved.length > 20, "every true terminal rule is listed");

// A scoped Claude Code file has nothing to say beyond the deny-rule note.
out = cc({ allow: ["Bash(npm run test *)", "Bash(git log *)", "Bash(git diff *)", "WebFetch(domain:learn.microsoft.com)", "Read", "Grep"], deny: ["Read(./.env)"] });
assert.deepEqual(out.findings, []);
assert.deepEqual(out.approved.map(a => a.means), ["npm run test …", "git log …", "git diff …", "fetches from learn.microsoft.com", "every Read call", "every Grep call"]);

// Modes.
assert.equal(cc({ defaultMode: "bypassPermissions" }).findings[0].level, "high");
assert.match(cc({ defaultMode: "bypassPermissions" }).findings[0].text, /isolated environments like containers or VMs.*v2\.1\.257/);
assert.deepEqual(where(cc({ defaultMode: "auto" })), ["info permissions.defaultMode"]);
assert.deepEqual(where(cc({ defaultMode: "plan" })), []);
assert.deepEqual(where(cc({ defaultMode: "yolo" })), ["warn permissions.defaultMode"]);
assert.deepEqual(where(analyze('{"defaultMode":"bypassPermissions","permissions":{}}')), ["warn defaultMode"], "a top-level defaultMode is not the mode");
assert.deepEqual(where(cc({ defaultMode: "bypassPermissions" }, { skipDangerousModePermissionPrompt: true })), ["high permissions.defaultMode", "warn skipDangerousModePermissionPrompt"]);

// Bash rules: the words before the first * are what limit the rule (Claude Code's wildcard rules).
const bash = rule => where(cc({ allow: [rule] }));
for (const r of ["Bash", "Bash(*)", "Bash(:*)", "Bash(* --version)", "Bash(python3 *)", "Bash(npx:*)", "Bash(xargs *)", "Bash(sh *)", "PowerShell"]) assert.equal(bash(r)[0]?.split(" ")[0], "high", r);
for (const r of ["Bash(git *)", "Bash(git * main)", "Bash(npm *)", "Bash(curl *)", "Bash(rm:*)", "Bash(dotnet *)", "WebFetch", "WebFetch(domain:*)", "Bash(git:* push)"]) assert.equal(bash(r)[0]?.split(" ")[0], "warn", r);
for (const r of ["Bash(npm run *)", "Bash(git log *)", "Bash(ls *)", "Bash(grep:*)", "Bash(./build.sh *)", "Bash(dotnet test)", "WebFetch(domain:*.github.com)", "mcp__github__get_*", "mcp__puppeteer"]) assert.deepEqual(bash(r), [], r);
assert.match(cc({ allow: ["Bash(git:* push)"] }).findings[0].text, /colon is a literal character/);
assert.match(cc({ allow: ["Bash(git *)"] }).findings[0].text, /-c, which makes git run a program you name\. Put the \* after the subcommand, as in git log \*/);
assert.deepEqual(bash("mcp__*"), ["info mcp__*"]);
assert.deepEqual(bash("Bash(command:rm *)"), ["info Bash(command:rm *)"]);
assert.deepEqual(bash("Edit"), ["info Edit"]);

// Other Claude Code settings.
assert.deepEqual(where(cc({ deny: ["Bash(curl *)"] })), ["info permissions.deny"]);
assert.deepEqual(where(cc({ deny: ["Bash(curl *)"] }, { sandbox: { enabled: true } })), [], "with the sandbox on, the note is not needed");
assert.deepEqual(where(cc({ additionalDirectories: ["~/", "../shared-lib"] })), ["warn permissions.additionalDirectories"]);
assert.deepEqual(where(analyze('{"enableAllProjectMcpServers":true}')), ["warn enableAllProjectMcpServers"]);
assert.deepEqual(where(analyze('{"apiKeyHelper":"~/bin/get-key.sh"}')), ["info apiKeyHelper"]);
// env: a value long enough to be a secret, under a secret-looking name, is flagged and never shown; "off" is not a secret.
const fake = ["ghp", "_", "R4nd0mF4k3T0k3nV4lu3F0rT3st1ng0nly0000"].join("");
out = analyze(JSON.stringify({ env: { GITHUB_TOKEN: fake, CLAUDE_CODE_TOTAL_TOKENS_REMINDER: "off", API_KEY: "${API_KEY}" } }));
assert.deepEqual(where(out), ["warn env.GITHUB_TOKEN"]);
assert.ok(!JSON.stringify(out).includes(fake), "the secret never appears in the result");
assert.deepEqual(where(analyze('{ // a comment\n "permissions": { "allow": [] } }')), ["warn file"], "Claude Code settings are strict JSON");

// VS Code.
assert.deepEqual(where(vs({ "chat.tools.global.autoApprove": true })), ["high chat.tools.global.autoApprove"]);
assert.deepEqual(where(vs({ "chat.tools.autoApprove": true })), ["info chat.tools.autoApprove"]);
assert.deepEqual(where(vs({ "github.copilot.chat.claudeAgent.allowDangerouslySkipPermissions": true })), ["high github.copilot.chat.claudeAgent.allowDangerouslySkipPermissions"]);
assert.deepEqual(where(vs({ "chat.tools.terminal.ignoreDefaultAutoApproveRules": true })), ["warn chat.tools.terminal.ignoreDefaultAutoApproveRules"]);
out = vs({ "chat.tools.terminal.autoApprove": { "npm test": true, "python": true, "npm": true, "/^npx .*/": true, "/.*/": true, "/^git (status|show\\b.*)$/": true, "/^Select-[a-z0-9]/i": true, "rm": false, "/[/": true } });
assert.deepEqual(where(out), ["high python", "high /^npx .*/", "high /.*/", "warn npm", "warn /[/", "info chat.tools.terminal.autoApprove"]);
assert.match(out.findings.find(f => f.rule === "npm").text, /Name the subcommand too, as in "npm test"/);
assert.match(out.findings.find(f => f.rule === "/.*/").text, /rm -rf ~.*git push --force/);
assert.match(out.findings.find(f => f.rule === "chat.tools.terminal.autoApprove").text, /1 rule is set to false\. A false rule makes VS Code ask; it does not block/);
assert.deepEqual(where(vs({ "chat.tools.terminal.enableAutoApprove": false, "chat.tools.terminal.autoApprove": { "python": true } })), [], "rule-based approval is off");
assert.deepEqual(where(vs({ "chat.tools.urls.autoApprove": { "https://learn.microsoft.com/*": true, "https://*": { approveRequest: true, approveResponse: false } } })), ["warn chat.tools.urls.autoApprove https://*"]);
assert.equal(where(vs({ "chat.tools.urls.autoApprove": { "*": true } })).length, 2);

// Refusals.
assert.throws(() => analyze(" "), /Paste a Claude Code settings\.json/);
assert.throws(() => analyze("{ nope"), /Not valid JSON/);
assert.throws(() => analyze("[1]"), /Expected a JSON object/);
assert.throws(() => analyze('{"editor.fontSize": 14}'), /No agent settings found/);

// Wiring.
assert.equal(window.AgentPerms.links().length, 5);
assert.match(readFileSync(new URL("../public/agent-tools.html", import.meta.url), "utf8"), /agent-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="agent-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/agent +\/agent-tools +302$/m);

console.log("Agent permissions OK — real Claude Code and VS Code files, modes, Bash wildcards, WebFetch, MCP globs, env secrets, terminal and URL approvals.");
