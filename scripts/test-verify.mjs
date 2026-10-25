// Explicit verifier regression check; uses only a loopback fixture, not production.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const exec = promisify(execFile);
let fault = "";
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const missing = path.startsWith("/__verify_missing__/");
  const file = missing ? (fault === "404" ? "index.html" : "404.html") : path === "/" ? "index.html" : path.slice(1);
  res.statusCode = missing && fault !== "404" ? 404 : 200;
  res.setHeader("cache-control", "no-cache");
  try {
    res.end(fault === "deadline" && file === "deadlines.js" ? "stale script" :
      readFileSync(new URL(`../public/${file}`, import.meta.url)));
  } catch { res.statusCode = 404; res.end("missing"); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const verify = () => exec(process.execPath, [fileURLToPath(new URL("./verify-live.mjs", import.meta.url)), base], { timeout: 30000 });
try {
  assert.match((await verify()).stdout, /Live site OK/);
  for (const [mode, expected] of [["deadline", /deadlines\.js: live code differs/], ["404", /expected 404/]]) {
    fault = mode;
    await assert.rejects(verify(), e => { assert.match(e.stderr, expected); return true; });
  }
  console.log("live verifier OK — complete deployment, stale shared script, soft 404");
} finally { await new Promise(resolve => server.close(resolve)); }
