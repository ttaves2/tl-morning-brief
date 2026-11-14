// Angular SSR security settings. Sources, read 2026-11-11: angular.dev's security guide ("Preventing Server-Side Request Forgery",
// allowedHosts, trustProxyHeaders, NG_ALLOWED_HOSTS / NG_TRUST_PROXY_HEADERS) and SSR guide (response body limit, HttpClient transfer
// cache options), both in angular/angular adev (0118dc6); @angular/ssr's source in angular/angular-cli (c4028e8): app-engine.ts
// (engine and angular.json hosts are merged, "*" warns), node app-engine.ts (options before the environment variables),
// common-engine.ts (CommonEngine deprecated since v22); and advisory GHSA-x288-3778-4hhx (CVE-2026-27739) for patched versions.
// TypeScript is read with comments masked, not compiled; angular.json via jsonc.js (loaded, not copied).
window.NgSsrCheck = (() => {
  const SEC = "https://angular.dev/best-practices/security";
  const SRC = {
    ssrf: `${SEC}#preventing-server-side-request-forgery-ssrf`,
    hosts: `${SEC}#configuring-allowed-hosts`,
    proxy: `${SEC}#configuring-trusted-proxy-headers`,
    cache: "https://angular.dev/guide/ssr#configuring-the-caching-options",
    body: "https://angular.dev/guide/ssr#configuring-the-response-body-size-limit",
    advisory: "https://github.com/angular/angular-cli/security/advisories/GHSA-x288-3778-4hhx",
    common: "https://github.com/angular/angular-cli/blob/main/packages/angular/ssr/node/src/common-engine/common-engine.ts"
  };
  const lc = s => String(s ?? "").toLowerCase();
  const list = a => a.length <= 6 ? a.join(", ") : `${a.slice(0, 6).join(", ")} and ${a.length - 6} more`;
  const SENSITIVE = ["authorization", "proxy-authorization", "cookie", "set-cookie"];

  // Comments become spaces (strings are kept: host names and header names live in them); positions and lines stay true.
  // Regex literals keep their slashes but their body becomes spaces: a quote or "//" in /["']/ or /\/browser\//
  // otherwise throws every later string and comment out of step (code review, 2026-11-14: 9 of 247 real files).
  function stripComments(src) {
    let out = "", i = 0, q = null, prev = "";
    while (i < src.length) {
      const c = src[i], d = src[i + 1];
      if (q) { out += c; if (c === "\\") { out += src[i + 1] ?? ""; i += 2; continue; } if (c === q) { q = null; prev = c; } i++; continue; }
      if (c === '"' || c === "'" || c === "`") { q = c; out += c; i++; continue; }
      if (c === "/" && d === "/") { while (i < src.length && src[i] !== "\n") { out += " "; i++; } continue; }
      if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2), end = e < 0 ? src.length : e + 2; out += src.slice(i, end).replace(/[^\n]/g, " "); i = end; continue; }
      // A slash where an expression starts is a regex; after a name, ")", "]" or a postfix ++/-- it is division.
      if (c === "/" && (!prev || (/[(,=:[!&|?{};+\-*%<>~^]/.test(prev) && !/(\+\+|--)\s*$/.test(out.slice(-8))) || (/\w/.test(prev) && /\b(return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await)\s*$/.test(out.slice(-16))))) {
        let j = i + 1, cls = false;
        while (j < src.length && src[j] !== "\n") { const x = src[j]; if (x === "\\" && src[j + 1] !== "\n") { j += 2; continue; } if (x === "[") cls = true; else if (x === "]") cls = false; else if (x === "/" && !cls) break; j++; }
        if (src[j] === "/") { out += "/" + src.slice(i + 1, j).replace(/[^\n]/g, " ") + "/"; i = j + 1; prev = "/"; continue; }
      }
      out += c; if (!/\s/.test(c)) prev = c; i++;
    }
    return out;
  }
  // The text between the bracket at `open` and its match.
  function inside(code, open) {
    const pairs = { "(": ")", "{": "}", "[": "]" }, close = pairs[code[open]];
    let depth = 0, q = null;
    for (let i = open; i < code.length; i++) {
      const c = code[i];
      if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === "`") { q = c; continue; }
      if (c === code[open]) depth++;
      else if (c === close && --depth === 0) return code.slice(open + 1, i);
    }
    return code.slice(open + 1);
  }
  const strings = text => [...String(text).matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)].map(m => m[2]);
  // The value text of `key:` inside an object literal's text (up to the next top-level comma).
  function prop(objText, key) {
    const m = new RegExp(`(^|[\\s,{])${key}\\s*:\\s*`).exec(objText);
    if (!m) return null;
    let i = m.index + m[0].length, depth = 0, q = null, start = i;
    for (; i < objText.length; i++) {
      const c = objText[i];
      if (q) { if (c === "\\") { i++; continue; } if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === "`") { q = c; continue; }
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) { if (depth === 0) break; depth--; }
      else if (c === "," && depth === 0) break;
    }
    return objText.slice(start, i).trim();
  }
  // A size written as digits, underscores and multiplications (5 * 1024 * 1024, 5_000_000); anything else is unknown.
  const size = expr => /^[\d_\s*]+$/.test(expr || "") ? expr.split("*").reduce((p, x) => p * Number(x.replace(/[_\s]/g, "")), 1) : null;

  function analyzeCode(text, add, state) {
    const code = stripComments(text);
    const lineAt = i => code.slice(0, i).split("\n").length;
    for (const m of code.matchAll(/new\s+(AngularNodeAppEngine|AngularAppEngine|CommonEngine)\s*(<[^>]*>)?\s*\(/g)) {
      const engine = m[1], where = `line ${lineAt(m.index)}`, args = inside(code, m.index + m[0].length - 1).trim();
      state.engines.push(engine);
      const obj = args.startsWith("{") ? inside(args, 0) : "";
      if (engine === "CommonEngine") add("warn", where, `CommonEngine is deprecated since Angular 22 ("Use AngularNodeAppEngine or AngularAppEngine instead"). Its allowedHosts option still works, but NG_ALLOWED_HOSTS overrides it there, the reverse of the newer engines.`, SRC.common);
      const hosts = prop(obj, "allowedHosts");
      if (hosts !== null) {
        const values = strings(hosts);
        state.hosts.push(...values.map(h => ({ host: h, where, from: engine })));
        if (!values.length) { state.hostsUnknown = true; add("info", where, `allowedHosts in ${engine} is ${hosts}, which this page cannot read; check that it never contains "*".`, SRC.hosts); }
      }
      const trust = prop(obj, "trustProxyHeaders");
      if (trust !== null) {
        if (/^true$/.test(trust)) add("warn", where, `trustProxyHeaders: true trusts Forwarded and every X-Forwarded-* header. angular.dev: enable it only behind a trusted proxy that strictly validates or overrides them, "otherwise, attackers can spoof these headers to cause Server-Side Request Forgery". Name only the headers your proxy sets.`, SRC.proxy);
        else if (strings(trust).length) add("info", where, `trustProxyHeaders trusts ${list(strings(trust))}. Right only if a proxy in front always sets or overrides ${strings(trust).length === 1 ? "it" : "them"}.`, SRC.proxy);
      }
    }
    for (const m of code.matchAll(/withHttpTransferCacheOptions\s*\(/g)) {
      const where = `line ${lineAt(m.index)}`, args = inside(code, m.index + m[0].length - 1).trim(), obj = args.startsWith("{") ? inside(args, 0) : "";
      const headers = strings(prop(obj, "includeHeaders") ?? "").filter(h => SENSITIVE.includes(lc(h)));
      if (headers.length) add("high", where, `includeHeaders copies ${headers.join(", ")} from server responses into the page's transfer cache. angular.dev: "Avoid including sensitive headers like authentication tokens. These can leak user-specific data between requests."`, SRC.cache);
      for (const [key, why] of [["includeRequestsWithAuthHeaders", "responses to requests carrying Authorization, Proxy-Authorization or Cookie"], ["includeRequestsWithCredentials", "responses to requests sent with credentials"], ["includeNonCacheableRequests", "responses marked no-store, no-cache or private, and those with Set-Cookie"]])
        if (/^true$/.test(prop(obj, key) ?? "")) add("warn", where, `${key}: true puts ${why} into the HTML the server sends. These are excluded by default because they are often user-specific; if a CDN or shared cache stores the page, the next visitor gets them. Enable it only when that data is the same for everyone.`, SRC.cache);
      if (/^true$/.test(prop(obj, "includePostRequests") ?? "")) add("info", where, "includePostRequests: true caches POST responses too. Use it only when those POSTs are idempotent reads, such as GraphQL queries.", SRC.cache);
    }
    for (const m of code.matchAll(/maxResponseBodySize\s*:\s*([^,}\n]+)/g)) {
      const bytes = size(m[1].trim()), where = `line ${lineAt(m.index)}`;
      if (bytes === null) add("info", where, `maxResponseBodySize is ${m[1].trim()}. The default is 1 MB; angular.dev: "Keep this limit as small as your application allows", since each larger response is buffered during rendering.`, SRC.body);
      else if (bytes > 1024 * 1024) add("info", where, `maxResponseBodySize is ${(bytes / 1024 / 1024).toFixed(bytes % (1024 * 1024) ? 1 : 0)} MB, above the 1 MB default. angular.dev: "Keep this limit as small as your application allows", since larger limits raise memory use and denial-of-service risk, and integrity checks buffer the whole body regardless.`, SRC.body);
    }
    if (/\bNG_ALLOWED_HOSTS\b/.test(code)) state.env = true;
  }

  function analyzeAngularJson(text, add, state) {
    let doc;
    try { doc = JSON.parse(window.Jsonc.strict(text)); } catch (e) { throw new Error(`angular.json: not valid JSON (${e.message}).`); }
    if (!doc || typeof doc.projects !== "object") throw new Error("angular.json: there is no \"projects\" object.");
    for (const [name, p] of Object.entries(doc.projects || {})) {
      const build = p?.architect?.build;
      if (!build) continue;
      const blocks = [["options", build.options], ...Object.entries(build.configurations || {}).map(([c, v]) => [`configurations.${c}`, v])];
      for (const [label, o] of blocks) {
        if (!o || typeof o !== "object") continue;
        if (o.ssr || o.server) state.ssr = true;
        const hosts = o.security?.allowedHosts;
        if (Array.isArray(hosts)) state.hosts.push(...hosts.map(h => ({ host: String(h), where: `${name} build ${label}`, from: "angular.json" })));
      }
    }
  }

  // CVE-2026-27739 (GHSA-x288-3778-4hhx): fixed in 21.1.5, 20.3.17 and 19.2.21; 18 and @nguniversal have no fix.
  function analyzePackage(text, add, state) {
    let pkg;
    try { pkg = JSON.parse(text); } catch (e) { throw new Error(`package.json: not valid JSON (${e.message}).`); }
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    for (const n of ["@nguniversal/express-engine", "@nguniversal/common"]) if (deps[n]) add("high", "package.json", `${n} ${deps[n]} has the header-based SSRF in GHSA-x288-3778-4hhx (critical) and no fix will come. Move to @angular/ssr 19.2.21 or later.`, SRC.advisory);
    const spec = deps["@angular/ssr"];
    if (!spec) return;
    state.ssr = true;
    const m = /(\d+)\.(\d+)\.(\d+)/.exec(spec);
    if (!m) return;
    const [maj, min, pat] = m.slice(1).map(Number), floating = /^[\^~]/.test(spec.trim());
    const fixed = maj <= 18 ? null : maj === 19 ? [19, 2, 21] : maj === 20 ? [20, 3, 17] : maj === 21 && min < 2 ? [21, 1, 5] : "ok";
    if (fixed === "ok") return;
    const below = !fixed || maj < fixed[0] || (maj === fixed[0] && (min < fixed[1] || (min === fixed[1] && pat < fixed[2])));
    if (!below) return;
    if (!fixed) add("high", "package.json", `@angular/ssr ${spec} is affected by CVE-2026-27739 (critical: Host and X-Forwarded-* headers steer server-side requests) and versions up to 18.2.21 get no fix. Upgrade to a supported major.`, SRC.advisory);
    else add(floating ? "warn" : "high", "package.json", `@angular/ssr ${spec} ${floating ? "allows versions" : "is a version"} before ${fixed.join(".")}, which fixes CVE-2026-27739 (critical: Host and X-Forwarded-* headers steer server-side requests).${floating ? " Check the version in the lockfile." : ""}`, SRC.advisory);
  }

  function analyze({ code = "", angularJson = "", packageJson = "" } = {}) {
    if (![code, angularJson, packageJson].some(s => String(s).trim())) throw new Error("Paste server.ts or app config code, angular.json or package.json.");
    for (const [n, s] of [["Code", code], ["angular.json", angularJson], ["package.json", packageJson]]) if (String(s).length > 400000) throw new Error(`${n}: keep it under 400,000 characters.`);
    const findings = [];
    const add = (level, where, text, url) => findings.push({ level, where, text, url });
    const state = { engines: [], hosts: [], env: false, ssr: false, hostsUnknown: false };
    if (String(code).trim()) analyzeCode(String(code), add, state);
    if (String(angularJson).trim()) analyzeAngularJson(String(angularJson).replace(/^﻿/, ""), add, state);
    if (String(packageJson).trim()) analyzePackage(String(packageJson).replace(/^﻿/, ""), add, state);
    // Allowed hosts: the engine's list and angular.json's are merged; "*" anywhere turns the check off.
    const star = state.hosts.filter(h => h.host.trim() === "*");
    if (star.length) add("high", star[0].where, `allowedHosts contains "*" (${star.map(h => h.from).join(", ")}), which accepts any Host and X-Forwarded-Host. angular.dev calls this a security risk, open to host header injection and Server-Side Request Forgery, acceptable only when a load balancer or proxy validates those headers first. List your hostnames instead ("example.com", "*.example.com").`, SRC.hosts);
    // Host names compare with URL.hostname, which keeps IPv6 brackets ("[::1]") and drops the port.
    const bareIpv6 = state.hosts.filter(h => /^[0-9a-f]*:[0-9a-f:.]*$/i.test(h.host) && h.host.split(":").length > 2);
    if (bareIpv6.length) add("warn", bareIpv6[0].where, `${list(bareIpv6.map(h => `"${h.host}"`))}: an IPv6 address is matched with its brackets, as a URL's host name has them, so write "[${bareIpv6[0].host}]".`, SRC.hosts);
    const odd = state.hosts.filter(h => h.host !== "*" && !bareIpv6.includes(h) && !/^\[[0-9a-f:.]+\]$/i.test(h.host) && /[/:\s]/.test(h.host));
    if (odd.length) add("warn", odd[0].where, `${list(odd.map(h => `"${h.host}"`))} ${odd.length === 1 ? "is not a host name" : "are not host names"}: allowedHosts takes names such as "example.com" or "*.example.com", without scheme, port or path.`, SRC.hosts);
    if ((state.engines.length || state.ssr) && !state.hosts.length && !state.hostsUnknown && (String(code).trim() || String(angularJson).trim()))
      add("info", "allowedHosts", `No allowedHosts in what is pasted${state.env ? " (the code reads NG_ALLOWED_HOSTS)" : ""}: requests for any hostname not allowed get 400 Bad Request. Set the production hostnames in angular.json (build options → security → allowedHosts) or NG_ALLOWED_HOSTS.`, SRC.hosts);
    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => rank[a.level] - rank[b.level]);
    return { findings, engines: [...new Set(state.engines)], hosts: state.hosts.map(h => h.host), ssr: state.ssr || state.engines.length > 0 };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, stripComments };
})();
