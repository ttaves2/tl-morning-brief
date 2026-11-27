// Checks which tool a news story points to ("Check yours" on the home page). Run: node scripts/test-story-tools.mjs
import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
new Function(readFileSync(new URL("../public/story-tools.js", import.meta.url), "utf8"))();
const { forStory, RULES } = StoryTools;
const to = title => forStory({ title })?.url ?? null;

// Real headlines from news.json and archive.json on 15 November 2026, and where each one points.
const CASES = [
  ["Node 26.13.1, 24.22.3 and 22.23.5 fix HTTPS memory disclosure and TLS/HTTP2 flaws", "node-tools.html"],
  ["Node.js security releases for 26.x, 24.x and 22.x are due on 11 November", "node-tools.html"],
  ["Node2Shell: Node.js Brotli flaw CVE-2026-111497 allows remote code execution", "node-tools.html"],
  ["CISA confirms exploitation of the Brotli flaw affecting Node.js and .NET", "node-tools.html"],
  ["OpenSSH \"SSHole\" CVE-2026-123158 opens key-only accounts on Alpine and is exploited; update to 10.6p2", "sshd-tools.html"],
  ["Dependabot alerts will pause on inactive repositories from 8 December", "dependabot-tools.html"],
  ["GitHub pull_request_target block takes effect 2 December; next brownout 16 November", "actions-tools.html"],
  ["Angular 22.2.6 fixes renderer memory leaks, hydration cleanup and Signal Forms updates", "ngversion-tools.html"],
  ["Angular CLI 22.2.7 fixes pnpm patches, Vitest imports and service-worker manifest links", "ngversion-tools.html"],
  ["@angular/upgrade XSS through downgradeComponent() in hybrid apps, fixed in 22.2.4, 21.2.26 and 20.3.35", "ngversion-tools.html"],
  ["Seven Angular CVEs fixed since September, and Angular 19 or older gets no community patch", "ngversion-tools.html"],
  ["Azure Service Bus legacy SDKs and the SBMP protocol retired on 30 September 2026", "servicebus-tools.html"],
  // news.json on 27 November 2026: Angular minor releases point to the deprecated APIs scan.
  ["Angular 22.3 ships route error boundaries and HTTP QUERY support", "ngdep-tools.html"],
  ["Angular CLI 22.3 adds a library builder and an ng-packagr migration", "ngdep-tools.html"],
  ["Angular 23 is out with zoneless by default", "ngdep-tools.html"],
  ["Angular 23.0.0-next.4 adds selectorless components", "ngversion-tools.html"],
  ["Angular 23 RC.1 adds selectorless components", null],
  ["Front Door Premium WAF can match custom rules on Azure service tags (GA)", "waf-tools.html"],
  ["API Management October release: backend secrets leave GET responses, WebSocket routing and certificate pinning arrive", "apim-tools.html"],
  [".NET November servicing fixes ASP.NET Core privilege escalation and denial of service", "runtime-tools.html"],
  [".NET and .NET Framework October 2026 servicing releases", "runtime-tools.html"],
  [".NET ships out-of-band security updates for a Brotli memory flaw", "runtime-tools.html"],
  // No tool fits these, so no link.
  ["Copilot retires selected models on 14 December; check workflows and model policies", null],
  ["Service Bus Premium geo-replication now works on partitioned namespaces (GA)", null],
  ["Angular 22.3 reaches rc.0 with HTTP QUERY and route error boundaries", null],
  ["Front Door negotiates post-quantum hybrid TLS 1.3 key exchange by default", null],
  ["NgRx 22 adds resource extensions and dynamic deep signals", null],
  ["MCP C# SDK 2.4.0 hardens OAuth and adds experimental Skills", null],
  [".NET 11 ships with C# 15 unions, asynchronous validation and OpenAPI 3.2", null],
  ["Copilot cloud sessions become resumable across clients and draw on shared Actions compute", null],
  ["Cisco ASA and FTD remote-access VPN flaw is exploited to reload firewalls", null],
  // Written for the rules that no current headline exercises.
  ["Azure OpenAI retires gpt-4o 2024-05-13 on 14 January", "aoai-tools.html"],
  ["Azure Functions in-process support ends; move to the isolated worker", "isolated-tools.html"]
];
for (const [title, url] of CASES) assert.equal(to(title), url, title);
assert.equal(forStory(null), null);
assert.equal(forStory({}), null);

// Every rule points at a real page, under the title its card has on the tools hub.
const hub = readFileSync(new URL("../public/tools.html", import.meta.url), "utf8");
for (const [, url, name] of RULES) {
  assert.ok(existsSync(new URL(`../public/${url}`, import.meta.url)), url);
  assert.ok(hub.includes(`<a href="${url}">${name} →</a>`), `${url} is "${name}" on tools.html`);
}
// The home page loads it and renders the link through esc().
const home = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
assert.match(home, /story-tools\.js\?v=/);
assert.match(home, /<a class="try" href="\$\{esc\(tool\.url\)\}">Check yours: \$\{esc\(tool\.title\)\} →<\/a>/);

console.log("story tools OK — real headlines to the tool that checks them, no link where none fits, every rule a real hub card.");
