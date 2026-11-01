// MCP server configs (VS Code's mcp.json, Claude Desktop, Claude Code's .mcp.json and other "mcpServers" files) read
// into what each server runs or connects to, with the warnings from the MCP spec's security best practices and the
// clients' own docs: secrets written in, unpinned packages fetched at every start, shells, sudo, plain-HTTP remotes,
// Docker flags that undo the container. Secrets reuse window.Redact; comments are allowed, as VS Code allows them.
window.McpConfig = (() => {
  const LIMIT = 500000;
  const SRC = {
    local: "https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices#local-mcp-server-compromise",
    https: "https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices#server-side-request-forgery-ssrf",
    transports: "https://modelcontextprotocol.io/specification/2026-07-28/basic/transports",
    vscodeSecrets: "https://code.visualstudio.com/docs/agents/reference/mcp-configuration#_authentication-and-secrets",
    vscodeSandbox: "https://code.visualstudio.com/docs/agents/reference/mcp-configuration#_sandbox-configuration",
    claudeEnv: "https://code.claude.com/docs/en/mcp#environment-variable-expansion-in-mcp-json",
    claudeSse: "https://code.claude.com/docs/en/mcp#option-2-add-a-remote-sse-server"
  };
  const SHELLS = /^(?:.*[\\/])?(?:bash|sh|zsh|dash|fish|cmd|cmd\.exe|powershell|powershell\.exe|pwsh|pwsh\.exe)$/i;
  const RUNNERS = { npx: "npm", bunx: "npm", uvx: "PyPI" };
  const REF = /\$\{(?:input:|env:)?[A-Za-z_][\w.-]*(?::-[^}]*)?\}/;   // ${input:x}, ${env:X}, ${X}, ${X:-default}
  const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i;
  const SENSITIVE = /(?:^|[\\/=])(?:\.ssh|\.aws|\.azure|\.kube|\.gnupg|\.docker|\.config[\\/]gcloud)(?:[\\/]|$)|^\/etc(?:\/|$)|id_rsa|id_ed25519/i;
  // The whole disk or a home folder: /, C:\, ~, $HOME, /Users/me, /home/me, C:\Users\me.
  const BROAD = /^(?:\/|[A-Za-z]:[\\/]?|~|\$HOME|\$\{HOME\}|%USERPROFILE%|\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:[\\/]Users[\\/][^\\/]+)[\\/]?$/i;
  // docker run options that take a value, so the word after them is not the image.
  const DOCKER_VALUE = /^(?:-v|--volume|--mount|-e|--env|--env-file|--name|--network|--net|-p|--publish|-w|--workdir|-u|--user|--entrypoint|--pull|--platform|--cap-add|--cap-drop|-l|--label|-m|--memory|--cpus|--add-host|--device|--restart|-h|--hostname|--security-opt|--tmpfs|--ulimit|--dns|--gpus|--runtime|--log-driver|--log-opt)$/;

  const isObj = v => v != null && typeof v === "object" && !Array.isArray(v);
  const lineAt = (text, key) => { const k = text.indexOf(JSON.stringify(key)); return k < 0 ? 1 : text.slice(0, k).split("\n").length; };
  const quote = a => /^[\w@%+=:,./\\-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`;

  // → { format, servers: { name: config } } from any of the shapes clients use.
  function locate(doc) {
    if (!isObj(doc)) throw new Error("Expected a JSON object with servers or mcpServers.");
    if (isObj(doc.servers)) return { format: "VS Code (servers)", servers: doc.servers };
    if (isObj(doc.mcpServers)) return { format: "mcpServers (Claude Desktop, Claude Code, Cursor and others)", servers: doc.mcpServers };
    if (isObj(doc.mcp) && isObj(doc.mcp.servers)) return { format: "VS Code settings (mcp.servers)", servers: doc.mcp.servers };
    if (typeof doc.command === "string" || typeof doc.url === "string") return { format: "one server", servers: { server: doc } };
    throw new Error("No servers or mcpServers object found. Paste mcp.json, .mcp.json or claude_desktop_config.json.");
  }

  // The package a runner fetches: the first argument that is not an option. --from/--package name it explicitly.
  function runnerPackage(cmd, args) {
    const base = cmd.replace(/^.*[\\/]/, "").replace(/\.(?:cmd|exe)$/i, "").toLowerCase();
    let list = args, kind = RUNNERS[base];
    if (!kind && (base === "pnpm" || base === "yarn") && args[0] === "dlx") { kind = "npm"; list = args.slice(1); }
    if (!kind && base === "pipx" && args[0] === "run") { kind = "PyPI"; list = args.slice(1); }
    if (!kind) return null;
    for (let k = 0; k < list.length; k++) {
      const a = list[k];
      if (/^(?:--package|-p|--from)$/.test(a)) return { kind, spec: list[k + 1] || "", yes: list.includes("-y") || list.includes("--yes") };
      if (/^--(?:package|from)=/.test(a)) return { kind, spec: a.split("=").slice(1).join("="), yes: list.includes("-y") || list.includes("--yes") };
      if (!a.startsWith("-")) return { kind, spec: a, yes: list.includes("-y") || list.includes("--yes") };
    }
    return null;
  }
  // npm: name@1.2.3 (a scoped @scope/name needs a second @). PyPI: name==1.2.3 or name@1.2.3.
  function pinned({ kind, spec }) {
    if (kind === "npm") { const at = spec.indexOf("@", spec.startsWith("@") ? 1 : 0); return at > 0 && /^\d/.test(spec.slice(at + 1)) ? spec.slice(at + 1) : null; }
    const m = spec.match(/(?:==|@)(\d[^\s,;]*)$/);
    return m ? m[1] : null;
  }

  function analyze(text) {
    if (text.length > LIMIT) throw new Error("Paste a config under 500,000 characters.");
    const src = window.Jsonc.strict(text.replace(/^﻿/, ""));
    if (!src.trim()) throw new Error("Paste an MCP config.");
    let doc;
    try { doc = JSON.parse(src); }
    catch (e) { throw new Error(`Not valid JSON, even allowing comments and trailing commas: ${e.message}`); }
    const { format, servers } = locate(doc);
    const claudeShape = format.startsWith("mcpServers");
    const findings = [], out = [];
    const add = (level, line, where, text, url) => findings.push({ level, line, where, text, url });

    for (const [name, s] of Object.entries(servers)) {
      const line = lineAt(src, name), where = `server ${name}`;
      if (!isObj(s)) { add("high", line, where, "Not an object, so the client cannot start it.", SRC.vscodeSecrets); continue; }
      const type = String(s.type || (s.url ? (claudeShape ? "stdio" : "http") : "stdio")).toLowerCase();
      const entry = { name, line, type, runs: "", env: Object.keys(isObj(s.env) ? s.env : {}), headers: Object.keys(isObj(s.headers) ? s.headers : {}) };

      // Secrets written into env, headers or the URL, rather than a reference the client fills in.
      const secretsIn = (obj, what) => {
        for (const [k, v] of Object.entries(isObj(obj) ? obj : {})) {
          if (typeof v !== "string" || !v) continue;
          // A reference is filled in by the client, not written here: only the literal text around it can be a secret.
          const literal = v.replace(new RegExp(REF.source, "g"), "").replace(/^(?:Bearer|Basic|Token|ApiKey|Digest)\s*/i, "").trim();
          if (!literal) continue;
          // Beside a reference, only a known secret format counts: the name alone (API_KEY) says nothing about "prefix-".
          const formats = REF.test(v) && window.Redact ? new Set(window.Redact.RULES.filter(r => r[1] === 0).map(r => r[0])) : null;
          const hit = window.Redact && window.Redact.redact(what === "header" ? `${k}: ${v}` : `"${k}": ${JSON.stringify(v)}`).found.find(f => !formats || formats.has(f.kind));
          if (hit) add("high", lineAt(src, k), where, `${hit.kind} written into the ${what} ${k} (${hit.length} characters). Use a reference the client fills in at start: \${input:id} with "password": true in VS Code, \${env:NAME} or \${NAME} in .mcp.json, and rotate this one if the file was ever shared or committed.`, claudeShape ? SRC.claudeEnv : SRC.vscodeSecrets);
        }
      };
      secretsIn(s.env, "env variable");
      secretsIn(s.headers, "header");

      if (type === "stdio") {
        const cmd = typeof s.command === "string" ? s.command : "";
        const args = Array.isArray(s.args) ? s.args.map(String) : [];
        entry.runs = [cmd, ...args].filter(Boolean).map(quote).join(" ");
        if (!cmd) { add("high", line, where, s.url ? `Has a url but no type. ${claudeShape ? "Claude Code reads an entry with no type as stdio, so this is a configuration error: add \"type\": \"http\"." : "Add \"type\": \"http\"."}` : "No command to run.", SRC.claudeEnv); out.push(entry); continue; }
        const all = [cmd, ...args].join(" ");
        if (/(?:^|\s|[\\/])sudo(?:\s|$)/.test(all)) add("high", line, where, "Runs with sudo, so the server and everything it fetches get root. The MCP spec names sudo as a pattern clients should highlight; MCP servers already run with your privileges.", SRC.local);
        if (/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/i.test(all)) add("high", line, where, "The command line contains rm -rf. The MCP spec gives this as an example of a malicious startup command to highlight.", SRC.local);
        if (SHELLS.test(cmd)) {
          const script = args.find((a, k) => k > 0 && /^(?:-c|\/c|\/k|-command|-encodedcommand)$/i.test(args[k - 1])) || "";
          const fetchRun = /\b(?:curl|wget|iwr|invoke-webrequest|irm|invoke-restmethod)\b[\s\S]*(?:\|\s*(?:ba|z)?sh\b|\|\s*iex\b|invoke-expression)/i.test(script) || /-encodedcommand/i.test(args.join(" "));
          add(fetchRun ? "high" : "warn", line, where, fetchRun
            ? "A shell downloads something and runs it (or runs an encoded command) at every start. Nothing pins what arrives, and the spec warns that obfuscated startup commands hide what really runs."
            : `Starts a shell (${cmd.replace(/^.*[\\/]/, "")}) rather than the server itself, so what runs is a command line inside a string. Check it in full; the spec asks clients to show the exact command because a convoluted one can hide a malicious step.`, SRC.local);
        }
        const pkg = runnerPackage(cmd, args);
        if (pkg) {
          const v = pinned(pkg);
          if (!v || /latest/i.test(pkg.spec)) add("warn", line, where, `${cmd.replace(/^.*[\\/]/, "")} fetches ${pkg.spec || "a package"} from ${pkg.kind} without a fixed version${pkg.yes ? " and without asking (-y)" : ""}, so each start can run a new release with your privileges. A compromised or look-alike release is one of the spec's local-server attacks. Pin a version (${pkg.kind === "npm" ? "name@1.2.3" : "name==1.2.3"}) and update on purpose.`, SRC.local);
        }
        if (/^(?:.*[\\/])?docker(?:\.exe)?$/i.test(cmd) && args[0] === "run") {
          const joined = args.join(" ");
          if (/(?:^|\s)--privileged\b/.test(joined)) add("high", line, where, "docker run --privileged gives the container the host's devices and capabilities, which undoes the sandbox a container is meant to be.", SRC.local);
          if (/(?:^|\s)(?:--network|--net)[= ]host\b/.test(joined)) add("warn", line, where, "--network host shares the host's network, including services listening only on localhost.", SRC.local);
          for (const [k, a] of args.entries()) {
            const mount = /^(?:-v|--volume|--mount)$/.test(args[k - 1] || "") ? a : /^(?:--volume|--mount)=/.test(a) ? a.split("=").slice(1).join("=") : null;
            if (mount == null) continue;
            const hostPath = (mount.match(/(?:^|,)(?:source|src)=([^,]+)/) || [])[1] || mount.split(":").slice(0, /^[A-Za-z]:[\\/]/.test(mount) ? 2 : 1).join(":");
            if (/docker\.sock/.test(hostPath)) add("high", line, where, "Mounts the Docker socket: the server can start containers on the host, which is root on the host.", SRC.local);
            else if (BROAD.test(hostPath))
              add("warn", line, where, `Mounts ${hostPath} into the container: the whole disk or home folder, SSH keys included. Mount only the folder the server needs.`, SRC.local);
          }
          const image = args.slice(1).find((a, k, rest) => !a.startsWith("-") && !DOCKER_VALUE.test(rest[k - 1] || ""));
          if (image && !/@sha256:/.test(image) && (!/:[^/]+$/.test(image) || /:latest$/.test(image)))
            add("info", line, where, `Image ${image} is not pinned: without a tag (or with :latest) each pull can bring a new build. A digest (@sha256:…) fixes it.`, SRC.local);
        }
        for (const a of args) if (SENSITIVE.test(a) || BROAD.test(a)) {
          add("warn", line, where, `Passes ${a} to the server. The spec asks clients to warn about access to the home directory, SSH keys and system directories; give the server only the folder it needs.`, SRC.local);
          break;
        }
        if (s.sandboxEnabled === true) add("info", line, where, "VS Code runs this server sandboxed (macOS and Linux only) and then auto-approves its tool calls. Check the sandbox's allowWrite and allowedDomains are as narrow as you expect.", SRC.vscodeSandbox);
      } else {
        entry.runs = typeof s.url === "string" ? s.url : "";
        let url = null;
        try { url = new URL(String(s.url).replace(new RegExp(REF.source, "g"), "x")); } catch { }
        if (!url) add("high", line, where, `${type} server without a readable url.`, SRC.transports);
        else {
          if (url.protocol === "http:" && !LOOPBACK.test(url.hostname)) add("high", line, where, `Connects to ${url.host} over plain http, so its tokens and every tool call cross the network unencrypted. The MCP spec allows http only for loopback addresses during development.`, SRC.https);
          const hit = window.Redact && window.Redact.redact(String(s.url)).found[0];
          if (hit && !REF.test(String(s.url))) add("high", line, where, `${hit.kind} in the URL (${hit.length} characters). URLs end up in logs and history; send it as a header with a reference, or use the server's OAuth sign-in.`, claudeShape ? SRC.claudeEnv : SRC.vscodeSecrets);
        }
        if (type === "sse") add("info", line, where, "type sse is the older HTTP+SSE transport. Claude Code's docs call it deprecated, and the current MCP spec (2026-07-28) defines only stdio and Streamable HTTP (\"http\"). Switch when the server offers it.", SRC.claudeSse);
      }
      out.push(entry);
    }
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level) || x.line - y.line);
    return { format, servers: out, findings };
  }
  const LEVELS = ["high", "warn", "info"];

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, runnerPackage, pinned, LIMIT };
})();
