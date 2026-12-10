// Checks the "my stack" matcher. Run: node scripts/test-stack.mjs
//
// The matcher is the one piece of real logic on this site: it decides whether a story
// gets an "affects you" badge. A false positive is worse than no badge at all, so the
// cases below are mostly about keywords NOT matching longer words that contain them.
import { readFileSync } from "node:fs";

const url = f => new URL(`../public/${f}`, import.meta.url);
globalThis.window = {};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.fetch = () => Promise.resolve({
  json: () => Promise.resolve(JSON.parse(readFileSync(url("stack.json")))),
});

new Function(readFileSync(url("stack.js"), "utf8"))();
const S = globalThis.window.Stack;
await S.load();
["func", "php", "mcp", "net8", "java", "apim", "asb", "gpt4o", "sqlserver"].forEach(id => S.toggle(id, true));

const CASES = [
  [true,  "Azure Functions .NET in-process model retires 10 November 2026"],
  [true,  "PHP2Shell: critical PHP vulnerabilities patched, update now"],
  [true,  "Oracle ships emergency Java update for HTTPS certificate flaw"],
  [true,  "Both official MCP SDKs issued high-severity OAuth advisories"],
  [true,  ".NET 8 reaches end of support on 10 November 2026"],
  [true,  "API Management retired trusted service connectivity"],
  [true,  "Azure Service Bus legacy SDKs and SBMP retired"],
  [true,  "Azure gpt-4o (2024-05-13) retires 9 December"],
  // The dangerous direction: a short keyword swallowed by a longer word.
  [false, "PHPStorm 2026.3 adds new inspections"],
  [false, "JavaScript tooling roundup for the week"],
  [false, "Angular 22 release guide: Signal Forms go stable"],
  [false, "Node 24 drops out of Active LTS"],
  [true,  "SQL Server 2025 cumulative update fixes an elevation of privilege flaw"],
  [true,  "Azure SQL Database retires TLS 1.0 and 1.1"],
  [true,  "Microsoft.Data.SqlClient 6.1 changes the Encrypt default"],
  [true,  "node-mssql 12 drops tedious 16"],
  // SQL injection stories are everywhere; other databases' servers are not SQL Server.
  [false, "CISA confirms exploitation of the SQL injection flaw in VeloCloud"],
  [false, "MySQL Server 9.5 and PostgreSQL server patches"],
  [false, "NoSQL server misconfigurations leak data"],
];

let failed = 0;
for (const [want, text] of CASES) {
  const hits = S.hits(text);
  const got = hits.length > 0;
  if (got !== want) { failed++; console.error(`FAIL want=${want} got=${got}  ${text}`); }
}

// With nothing selected the site must behave exactly as it did before this feature.
S.clear();
if (S.hits("Azure Functions in-process model").length) { failed++; console.error("FAIL: matches with empty selection"); }

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log(`stack matcher OK — ${CASES.length + 1} cases`);
