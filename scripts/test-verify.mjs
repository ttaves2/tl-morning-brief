// Explicit verifier regression check; uses only a loopback fixture, not production.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const exec = promisify(execFile);
let fault = "";
let contentRequests = 0;
// Like Pages, send the policy from public/_headers, unless the "csp" fault drops it.
const csp = /^\s*Content-Security-Policy:\s*(.+)$/m.exec(readFileSync(new URL("../public/_headers", import.meta.url), "utf8"))[1].trim();
// Like Pages, answer the _redirects aliases, unless the "alias" fault breaks the first one.
const aliases = new Map(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8").split(/\r?\n/)
  .map(l => l.trim()).filter(l => l && !l.startsWith("#")).map(l => l.split(/\s+/).slice(0, 2)));
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (aliases.has(path)) {
    const broken = fault === "alias" && path === [...aliases.keys()][0];
    res.writeHead(broken ? 404 : 302, broken ? {} : { location: aliases.get(path) });
    return res.end();
  }
  const missing = path.startsWith("/__verify_missing__/");
  const file = missing ? (fault === "404" ? "index.html" : "404.html") : path === "/" ? "index.html" : path.slice(1);
  res.statusCode = missing && fault !== "404" ? 404 : 200;
  res.setHeader("cache-control", "no-cache");
  if (fault !== "csp") res.setHeader("content-security-policy", csp);
  // Like Pages, a type by extension; the manifest's and the OpenSearch description's come from _headers.
  const type = file === "opensearch.xml" ? "application/opensearchdescription+xml"
    : /^feed(-[a-z]+)?\.xml$/.test(file) ? "application/atom+xml; charset=utf-8"
    : { png: "image/png", webmanifest: "application/manifest+json" }[file.split(".").pop()];
  if (type) res.setHeader("content-type", type);
  try {
    if (file === "news.json" && ["content", "invalid-json", "recover"].includes(fault)) {
      contentRequests++;
      if (fault === "invalid-json") return res.end("{broken");
      if (fault !== "recover" || contentRequests === 1) {
        const news = JSON.parse(readFileSync(new URL("../public/news.json", import.meta.url)));
        news.stories[0].summary = "An older summary with exactly the same updated timestamp.";
        return res.end(JSON.stringify(news));
      }
    }
    if (fault === "icon" && file === "icon-192.png") return res.end("not the icon");
    res.end(fault === "deadline" && file === "deadlines.js" ? "stale script" :
      readFileSync(new URL(`../public/${file}`, import.meta.url)));
  } catch { res.statusCode = 404; res.end("missing"); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
// 90 s per run: a faulty file is retried for 12 s on top of a full pass over every page, and at 44 pages (November 2026)
// the icon case no longer fitted in the 30 s this started with, so its stderr came back empty.
const verify = () => exec(process.execPath, [fileURLToPath(new URL("./verify-live.mjs", import.meta.url)), base], { timeout: 90000 });
try {
  assert.match((await verify()).stdout, /Live site OK/);
  for (const [mode, expected] of [["deadline", /deadlines\.js: live code differs/], ["404", /expected 404/],
                                  ["csp", /Content-Security-Policy: live is missing/],
                                  ["alias", /expected 302 to \/json-tools, got 404/],
                                  ["content", /news\.json: live content differs/],
                                  ["invalid-json", /news\.json: live copy is not valid JSON/],
                                  ["icon", /\/icon-192\.png: live icon differs/]]) {
    fault = mode;
    await assert.rejects(verify(), e => { assert.match(e.stderr, expected); return true; });
  }
  fault = "recover"; contentRequests = 0;
  assert.match((await verify()).stdout, /Live site OK/);
  assert.ok(contentRequests > 1, "same-stamp stale content is retried until the full file lands");
  console.log("live verifier OK — code, 404, CSP, aliases, manifest icons, same-stamp content drift, malformed JSON and propagation recovery");
} finally { await new Promise(resolve => server.close(resolve)); }
