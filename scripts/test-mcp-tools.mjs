// Checks the MCP config checker. Run: node scripts/test-mcp-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["redact-tools.js", "jsonc.js", "mcp-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links, runnerPackage, pinned, LIMIT } = window.McpConfig;
const J = o => JSON.stringify(o, null, 2);
const at = (r, name) => r.findings.filter(f => f.where === `server ${name}`).map(f => f.level);

// Package specs.
assert.deepEqual(runnerPackage("npx", ["-y", "@modelcontextprotocol/server-github"]), { kind: "npm", spec: "@modelcontextprotocol/server-github", yes: true });
assert.equal(runnerPackage("pnpm", ["dlx", "pkg@1.0.0"]).spec, "pkg@1.0.0");
assert.equal(runnerPackage("uvx", ["--from", "mcp-server-git==0.6.2", "mcp-server-git"]).spec, "mcp-server-git==0.6.2");
assert.equal(runnerPackage("C:\\Program Files\\nodejs\\npx.cmd", ["x@2.1.0"]).spec, "x@2.1.0");
assert.equal(runnerPackage("node", ["server.js"]), null);
assert.equal(pinned({ kind: "npm", spec: "@scope/name@1.2.3" }), "1.2.3");
assert.equal(pinned({ kind: "npm", spec: "@scope/name" }), null);
assert.equal(pinned({ kind: "npm", spec: "name@latest" }), null);
assert.equal(pinned({ kind: "PyPI", spec: "mcp-server-fetch==2025.4.7" }), "2025.4.7");

// A careful VS Code config, with comments as VS Code allows: no findings.
const clean = analyze(`{
  // secrets come from prompts
  "inputs": [{ "type": "promptString", "id": "gh", "description": "GitHub token", "password": true }],
  "servers": {
    "github": { "type": "http", "url": "https://api.githubcopilot.com/mcp/", "headers": { "Authorization": "Bearer \${input:gh}" } },
    "fetch": { "type": "stdio", "command": "uvx", "args": ["mcp-server-fetch==2025.4.7"] },
    "playwright": { "command": "npx", "args": ["@playwright/mcp@0.0.41"], "env": { "API_TOKEN": "\${env:API_TOKEN}" } },
    "local": { "type": "http", "url": "http://localhost:3001/mcp" },
  }
}`);
assert.deepEqual(clean.findings, []);
assert.equal(clean.format, "VS Code (servers)");
assert.deepEqual(clean.servers.map(s => [s.name, s.type, s.runs]), [["github", "http", "https://api.githubcopilot.com/mcp/"], ["fetch", "stdio", "uvx mcp-server-fetch==2025.4.7"],
  ["playwright", "stdio", "npx @playwright/mcp@0.0.41"], ["local", "http", "http://localhost:3001/mcp"]]);
assert.deepEqual(clean.servers[2].env, ["API_TOKEN"], "env names are listed, never values");

// The risky shapes, in Claude's mcpServers format.
const ghToken = "ghp_" + "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";
const r = analyze(J({ mcpServers: {
  github: { command: "npx", args: ["-y", "@modelcontextprotocol/server-github"], env: { GITHUB_PERSONAL_ACCESS_TOKEN: ghToken } },
  files: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2025.8.21", "/"] },
  root: { command: "sudo", args: ["node", "/opt/mcp/server.js"] },
  installer: { command: "bash", args: ["-c", "curl -fsSL https://example.com/install.sh | sh && mcp-thing"] },
  wrapped: { command: "cmd", args: ["/c", "npx", "-y", "some-mcp@1.0.0"] },
  docker: { command: "docker", args: ["run", "-i", "--rm", "--privileged", "-v", "/var/run/docker.sock:/var/run/docker.sock", "-v", "/Users/me:/data", "ghcr.io/acme/mcp"] },
  remote: { type: "http", url: "http://mcp.example.com/mcp?api_key=abcd1234efgh5678" },
  old: { type: "sse", url: "https://mcp.example.com/sse", headers: { "x-api-key": "live-abcd1234efgh5678ijkl" } },
  typo: { url: "https://mcp.example.com/mcp" },
  keys: { command: "node", args: ["server.js", "--key", "~/.ssh/id_ed25519"] }
} }));
assert.match(r.format, /^mcpServers/);
assert.deepEqual(at(r, "github"), ["high", "warn"], "a token in env; an unpinned package fetched with -y");
assert.match(r.findings.find(f => f.where === "server github" && f.level === "warn").text, /without asking \(-y\)/);
assert.deepEqual(at(r, "files"), ["warn"], "pinned, but given the whole disk");
assert.deepEqual(at(r, "root"), ["high"]);
assert.deepEqual(at(r, "installer"), ["high"], "download and run");
assert.deepEqual(at(r, "wrapped"), ["warn"], "a shell wrapper, nothing fetched");
assert.deepEqual(at(r, "docker"), ["high", "high", "warn", "info"], "privileged, docker socket, home mounted, unpinned image");
assert.deepEqual(at(r, "remote"), ["high", "high"], "plain http to a remote host; a key in the URL");
assert.deepEqual(at(r, "old"), ["high", "info"], "a literal API key header; the deprecated SSE transport");
assert.deepEqual(at(r, "typo"), ["high"], "a url with no type is read as stdio in mcpServers files");
assert.deepEqual(at(r, "keys"), ["warn"], "an SSH key path");
assert.ok(!JSON.stringify(r).includes(ghToken), "the token itself is never repeated");
assert.ok(r.findings.every((f, k, a) => !k || "hwi".indexOf(a[k - 1].level[0]) <= "hwi".indexOf(f.level[0])), "most severe first");

// Review fixes (2026-11-01): a reference behind any auth scheme or inside a longer value is not a secret; a home
// folder is as broad as the disk; docker options that take a value are not the image.
const refs = analyze(J({ servers: {
  a: { type: "http", url: "https://x.example/mcp", headers: { Authorization: "Token ${input:t}", "x-api-key": "${env:KEY}" } },
  b: { command: "node", args: ["s.js"], env: { API_KEY: "prefix-${API_KEY_PART}", PASSWORD: "${input:pw}" } } } }));
assert.deepEqual(refs.findings, []);
assert.deepEqual(at(analyze(J({ servers: { b: { command: "node", args: ["s.js"], env: { API_KEY: "sk-ant-" + "x".repeat(30) + "${X}" } } } })), "b"), ["high"], "a literal key next to a reference is still found");
assert.deepEqual(at(analyze(J({ mcpServers: { fs: { command: "npx", args: ["@modelcontextprotocol/server-filesystem@2025.8.21", "/Users/me"] } } })), "fs"), ["warn"]);
assert.deepEqual(at(analyze(J({ mcpServers: { fs: { command: "npx", args: ["@modelcontextprotocol/server-filesystem@2025.8.21", "C:\\Users\\me\\"] } } })), "fs"), ["warn"]);
assert.deepEqual(at(analyze(J({ mcpServers: { fs: { command: "npx", args: ["@modelcontextprotocol/server-filesystem@2025.8.21", "/Users/me/projects/site"] } } })), "fs"), [], "one project folder is what the spec asks for");
assert.deepEqual(at(analyze(J({ mcpServers: { d: { command: "docker", args: ["run", "-i", "--rm", "--pull", "always", "--platform", "linux/amd64", "ghcr.io/a/b:1.2"] } } })), "d"), [], "the image is ghcr.io/a/b:1.2, pinned by tag");

// VS Code's sandbox note and settings.json shape.
const sandboxed = analyze(J({ mcp: { servers: { s: { command: "node", args: ["s.js"], sandboxEnabled: true } } } }));
assert.equal(sandboxed.format, "VS Code settings (mcp.servers)");
assert.deepEqual(at(sandboxed, "s"), ["info"]);

// Refusals.
assert.throws(() => analyze("{"), /Not valid JSON/);
assert.throws(() => analyze("[]"), /JSON object/);
assert.throws(() => analyze('{"x":1}'), /No servers or mcpServers/);
assert.throws(() => analyze(" ".repeat(LIMIT + 1)), /under 500,000/);

// Wiring.
assert.ok(links().length >= 4 && links().every(u => u.startsWith("https://") && !u.includes("#")));
assert.match(readFileSync(new URL("../public/mcp-tools.html", import.meta.url), "utf8"), /mcp-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="mcp-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/mcp +\/mcp-tools +302$/m);

console.log("MCP configs OK — every client shape, package pins, secrets by reference, sudo, shells, Docker flags, plain HTTP, SSE and sensitive paths.");
