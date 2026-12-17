// Works out why a browser allowed or blocked a cross-origin fetch, from the request and the pasted response headers. The steps
// are the Fetch standard's (fetch.spec.whatwg.org, read 2026-12-17): CORS-safelisted request-header, CORS-preflight fetch and
// CORS check, in that order. Server advice is Microsoft Learn's "Enable Cross-Origin Requests in ASP.NET Core".
// Response blocks are read by HeaderTools.parse (header-tools.js, loaded, not copied). Nothing is fetched.
window.CorsTools = (() => {
  const SPEC = "https://fetch.spec.whatwg.org/";
  const SRC = {
    check: `${SPEC}#cors-check`,
    preflight: `${SPEC}#cors-preflight-fetch`,
    safelist: `${SPEC}#cors-safelisted-request-header`,
    forbidden: `${SPEC}#forbidden-request-header`,
    exposed: `${SPEC}#cors-safelisted-response-header-name`,
    method: `${SPEC}#concept-method-normalize`,
    wildcard: `${SPEC}#cors-non-wildcard-request-header-name`,
    mixed: "https://www.w3.org/TR/mixed-content/",
    learn: "https://learn.microsoft.com/en-us/aspnet/core/security/cors"
  };
  const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
  const SAFE_METHODS = ["GET", "HEAD", "POST"];
  const NORMALIZED = ["DELETE", "GET", "HEAD", "OPTIONS", "POST", "PUT"];
  const FORBIDDEN = new Set(("accept-charset accept-encoding access-control-request-headers access-control-request-method connection " +
    "content-length cookie cookie2 date dnt expect host keep-alive origin referer set-cookie te trailer transfer-encoding upgrade via").split(" "));
  const READABLE = new Set("cache-control content-language content-length content-type expires last-modified pragma".split(" "));
  const FORM_TYPES = ["application/x-www-form-urlencoded", "multipart/form-data", "text/plain"];
  const UNSAFE_BYTE = /[\x00-\x08\x0a-\x1f"():<>?@[\\\]{}\x7f]/;
  const list = v => v.split(",").map(s => s.trim()).filter(Boolean);

  // → null when the header needs no preflight, otherwise the reason it does.
  function unsafeReason(name, value) {
    const n = name.toLowerCase();
    if (!["accept", "accept-language", "content-language", "content-type", "range"].includes(n)) return "not on the safelist";
    if (value.length > 128) return "its value is over 128 bytes";
    if (n === "accept") return UNSAFE_BYTE.test(value) ? "its value has a character the safelist refuses" : null;
    if (n.endsWith("language")) return /^[0-9A-Za-z *,\-.;=]*$/.test(value) ? null : "its value has a character the safelist refuses";
    if (n === "content-type") {
      if (UNSAFE_BYTE.test(value)) return "its value has a character the safelist refuses";
      const essence = value.split(";")[0].trim().toLowerCase();
      return FORM_TYPES.includes(essence) ? null : `${essence || "an empty type"} is not one of the three form types`;
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(value);
    return range && (!range[2] || Number(range[1]) <= Number(range[2])) ? null : "only a single bytes=start-end range is safelisted";
  }

  function requestHeaders(text) {
    const headers = [], dropped = [];
    for (const [n, raw] of String(text ?? "").split(/\r?\n/).entries()) {
      if (!raw.trim()) continue;
      const i = raw.indexOf(":"), name = raw.slice(0, i < 0 ? 0 : i).trim(), value = raw.slice(i + 1).trim();
      if (!TOKEN.test(name)) throw new Error(`Request headers: line ${n + 1} is not Name: value.`);
      if (FORBIDDEN.has(name.toLowerCase()) || /^(proxy|sec)-/i.test(name)) dropped.push(name);
      else headers.push({ name: name.toLowerCase(), value });
    }
    return { headers, dropped };
  }

  // https://host/path or "null" → the origin a browser sends.
  function readOrigin(text) {
    const s = String(text ?? "").trim();
    if (s === "null") return "null";
    let u;
    try { u = new URL(s); } catch { throw new Error("Page origin: enter it with its scheme, such as https://app.contoso.com."); }
    if (!/^https?:$/.test(u.protocol)) throw new Error("Page origin: only http and https pages are covered (a file: page or sandboxed frame sends null).");
    return u.origin;
  }

  function readResponse(text, label) {
    if (!String(text ?? "").trim()) return null;
    let r;
    try { r = HeaderTools.parse(text); } catch (e) { throw new Error(`${label}: ${e.message}`); }
    // "combined" is what the browser compares: repeated headers joined with ", ".
    const get = k => r.headers.has(k) ? r.headers.get(k).join(", ") : null;
    return { get, names: [...r.headers.keys()], status: r.status ? Number(/\s(\d{3})\b/.exec(r.status)[1]) : null };
  }

  // The CORS check, with what exactly is wrong. → null when it passes.
  function checkProblem(res, origin, credentials) {
    const acao = res.get("access-control-allow-origin");
    if (acao === null) return "There is no Access-Control-Allow-Origin header, so the browser blocks the response whatever else it says.";
    if (!credentials && acao === "*") return null;
    if (acao !== origin) {
      if (acao === "*") return "Access-Control-Allow-Origin is *, which never matches a request with credentials. Send the exact origin instead.";
      if (acao.includes(",")) return `Access-Control-Allow-Origin has more than one value ("${acao}"). Only one origin is allowed; two layers (the app and a gateway, or App Service's own CORS setting) may each be adding it.`;
      if (acao.replace(/\/+$/, "").toLowerCase() === origin.toLowerCase()) return `Access-Control-Allow-Origin is "${acao}" but the browser compares it byte for byte with "${origin}": ${acao.endsWith("/") ? "drop the trailing slash" : "match the lower case"}.`;
      if (/^https?:\/\/[^/]*\*/.test(acao)) return `Access-Control-Allow-Origin is "${acao}". A wildcard inside an origin means nothing to a browser: the server has to answer with the exact origin.`;
      const other = /^https?:\/\/[^/]+/.test(acao) ? new URL(acao).hostname === (origin === "null" ? "" : new URL(origin).hostname) : false;
      return `Access-Control-Allow-Origin is "${acao}", not "${origin}"${other ? ": same host, but the scheme or port differs, which makes it another origin" : ""}.`;
    }
    if (!credentials) return null;
    const acac = res.get("access-control-allow-credentials");
    if (acac === "true") return null;
    return acac === null ? "The request sends credentials, but there is no Access-Control-Allow-Credentials: true."
      : `Access-Control-Allow-Credentials is "${acac}"; only the exact lower-case value true counts.`;
  }

  // Comma-separated tokens, as the preflight reads them. → null when absent, false when a value is malformed.
  const tokens = v => { if (v === null) return null; const l = list(v); return l.every(x => TOKEN.test(x)) ? l : false; };

  const shell = s => `'${s.replace(/'/g, `'\\''`)}'`;
  const cs = s => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

  // input: { origin, url, method, credentials, headers, preflight, response } (all text but credentials)
  // → { verdict: "allowed" | "blocked" | "same-origin" | "incomplete", summary, steps, options, curl, policy }
  function analyze(input) {
    const origin = readOrigin(input.origin);
    let url;
    try { url = new URL(String(input.url ?? "").trim()); } catch { throw new Error("Request URL: enter the full URL, such as https://api.contoso.com/orders."); }
    if (!/^https?:$/.test(url.protocol)) throw new Error("Request URL: only http and https are covered.");
    if (url.username || url.password) throw new Error("Request URL: fetch refuses a URL with a user name or password in it.");
    url.hash = "";
    const credentials = input.credentials === true;
    const typed = String(input.method || "GET").trim();
    if (!TOKEN.test(typed)) throw new Error("Method: not a valid HTTP method.");
    if (/^(connect|trace|track)$/i.test(typed)) throw new Error(`Method: browsers refuse ${typed.toUpperCase()} from scripts.`);
    const method = NORMALIZED.includes(typed.toUpperCase()) ? typed.toUpperCase() : typed;
    const { headers, dropped } = requestHeaders(input.headers);
    const steps = [], add = (level, where, text, src) => steps.push({ level, where, text, url: src });
    const done = (verdict, summary, extra = {}) => ({ verdict, summary, steps, options: null, curl: null, policy: null, ...extra });

    if (dropped.length) add("info", "Request headers", `A script cannot set ${dropped.join(", ")}: the browser ignores the attempt and sends its own value, if any.`, SRC.forbidden);
    if (method !== typed.toUpperCase() && !NORMALIZED.includes(method)) add("warn", "Method", `"${method}" goes out exactly as written. Only DELETE, GET, HEAD, OPTIONS, POST and PUT are upper-cased for you, and Access-Control-Allow-Methods is case-sensitive.`, SRC.method);

    if (url.origin === origin) {
      add("ok", "Origin", `The page and the URL share ${origin}, so CORS does not apply. If a request fails here, the cause is something else.`, SRC.check);
      return done("same-origin", "Same origin: CORS does not apply.");
    }
    const local = /^(localhost|127(\.\d+){3}|\[::1\])$|\.localhost$/.test(url.hostname);
    if (origin.startsWith("https:") && url.protocol === "http:" && !local) {
      add("high", "Mixed content", "An https page cannot fetch an http URL. The browser blocks it before CORS is considered, so no response header can help: serve the API over https.", SRC.mixed);
      return done("blocked", "Blocked as mixed content, before CORS.");
    }

    // What makes the browser ask first.
    const unsafe = headers.map(h => ({ ...h, why: unsafeReason(h.name, h.value) }));
    if (headers.reduce((n, h, i) => n + (unsafe[i].why ? 0 : h.value.length), 0) > 1024)
      for (const h of unsafe) h.why ??= "safelisted values total over 1,024 bytes";
    const names = [...new Set(unsafe.filter(h => h.why).map(h => h.name))].sort();
    const reasons = [...(SAFE_METHODS.includes(method) ? [] : [`the method is ${method}`]),
      ...names.map(n => `${n} (${unsafe.find(h => h.name === n && h.why).why})`)];
    const needed = reasons.length > 0;
    const options = needed ? [`OPTIONS ${url.pathname}${url.search} HTTP/1.1`, `Host: ${url.host}`, `Origin: ${origin}`,
      `Access-Control-Request-Method: ${method}`, ...(names.length ? [`Access-Control-Request-Headers: ${names.join(",")}`] : [])].join("\n") : null;
    const curl = needed ? ["curl -i -X OPTIONS", shell(url.href), "-H", shell(`Origin: ${origin}`), "-H", shell(`Access-Control-Request-Method: ${method}`),
      ...(names.length ? ["-H", shell(`Access-Control-Request-Headers: ${names.join(",")}`)] : [])].join(" ") : null;
    const policy = origin === "null" ? null : [
      `policy.WithOrigins(${cs(origin)})`,
      ...(SAFE_METHODS.includes(method) ? [] : [`      .WithMethods(${cs(method)})`]),
      ...(names.length ? [`      .WithHeaders(${names.map(cs).join(", ")})`] : []),
      ...(credentials ? ["      .AllowCredentials()"] : [])].join("\n") + ";";
    const extra = { options, curl, policy };
    add("info", "Preflight", needed ? `The browser sends an OPTIONS request first. Why: ${reasons.join("; ")}. It carries no cookies and no Authorization value.`
      : "No preflight: the method and every header are safelisted, so the request goes straight to the server. It runs there even if the browser then hides the response.", needed ? SRC.preflight : SRC.safelist);

    const pre = readResponse(input.preflight, "Preflight response"), res = readResponse(input.response, "Response");
    let blocked = false;
    const fail = (where, text, src) => { blocked = true; add("high", where, text, src); };
    if (needed && pre) {
      // Status first: a 401 or a redirect is the cause, and the headers it lacks are the effect.
      if (pre.status === null) add("info", "Preflight status", "No status line was pasted, so a 2xx is assumed. Include the HTTP/… line to check it.", SRC.preflight);
      else if (pre.status < 200 || pre.status > 299) fail("Preflight status",
        pre.status >= 300 && pre.status < 400 ? `The preflight was redirected (${pre.status}). Browsers do not follow that: call the final URL directly. In ASP.NET Core, UseHttpsRedirection does this to http URLs.`
        : pre.status === 401 || pre.status === 403 ? `The preflight got ${pre.status}. It never carries credentials, so it must be answered before authentication. In ASP.NET Core, UseCors goes after UseRouting and before UseAuthorization.`
        : pre.status === 404 || pre.status === 405 ? `The preflight got ${pre.status}: nothing handles OPTIONS at this URL. Turn on CORS in the app or the gateway.`
        : `The preflight got ${pre.status}; only 200 to 299 passes.`, pre.status >= 500 || pre.status < 300 ? SRC.preflight : SRC.learn);
      const bad = checkProblem(pre, origin, credentials);
      if (bad) fail("Preflight origin", bad, SRC.check);
      const methods = tokens(pre.get("access-control-allow-methods")), allowed = tokens(pre.get("access-control-allow-headers"));
      if (methods === false) fail("Access-Control-Allow-Methods", "The value is not a comma-separated list of methods, so the whole preflight fails.", SRC.preflight);
      else if (!SAFE_METHODS.includes(method) && !(methods ?? []).includes(method) && (credentials || !(methods ?? []).includes("*")))
        fail("Access-Control-Allow-Methods", methods === null ? `The header is missing, and ${method} needs it.`
          : methods.includes("*") ? `With credentials, * is an ordinary name and not a wildcard. List ${method}.`
          : methods.some(m => m.toUpperCase() === method.toUpperCase()) ? `It lists "${methods.find(m => m.toUpperCase() === method.toUpperCase())}", but the request's method is "${method}" and the comparison is case-sensitive.`
          : `${method} is not in "${methods.join(", ")}".`, SRC.preflight);
      if (allowed === false) fail("Access-Control-Allow-Headers", "The value is not a comma-separated list of header names, so the whole preflight fails.", SRC.preflight);
      else {
        const have = new Set((allowed ?? []).map(h => h.toLowerCase()));
        const star = have.has("*") && !credentials;
        const missing = star ? [] : names.filter(n => !have.has(n));
        if (missing.length) fail("Access-Control-Allow-Headers", `${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not allowed${allowed === null ? ": the header is missing" : ""}.` +
          (have.has("*") ? " With credentials, * is an ordinary name and not a wildcard." : ""), SRC.preflight);
        // The standard excludes Authorization from the wildcard, but no major browser enforces it (MDN compatibility data,
        // 2026-12-17; Chromium 156 let it through here), so it is a warning and not a block.
        if (star && names.includes("authorization") && !have.has("authorization")) add("warn", "Access-Control-Allow-Headers",
          "The standard says * never covers Authorization. Browsers still let it through today, but any of them may start enforcing it: name Authorization.", SRC.wildcard);
      }
      if (!blocked) {
        add("ok", "Preflight", "The preflight passes, so the browser sends the real request.", SRC.preflight);
        if (pre.get("access-control-max-age") === null) add("info", "Access-Control-Max-Age", "Not set, so the browser remembers this answer for 5 seconds and then asks again. A longer value saves a round trip per call.", SRC.preflight);
      }
    }
    if (needed && blocked) {
      if (res) add("info", "Response", "Not judged: after a failed preflight the browser never sends the real request.", SRC.preflight);
      return done("blocked", "Blocked at the preflight: the real request is never sent.", extra);
    }

    if (res) {
      const bad = checkProblem(res, origin, credentials);
      if (bad) {
        fail("Response", bad + (needed && pre ? " The preflight passing is not enough: the real response needs the headers too." : "") +
          (res.status >= 400 ? ` The status is ${res.status}, which the console reports as a CORS error; fix that error first, then make sure error responses carry CORS headers too.` : ""), SRC.check);
        return done("blocked", "Blocked: the server may have done the work, but the script cannot read the response.", extra);
      }
      if (res.status !== null && [301, 302, 303, 307, 308].includes(res.status)) {
        add("warn", "Redirect", `The response is a ${res.status}. The browser follows it, and the next URL must pass CORS as well${res.get("location") ? ` (${res.get("location").slice(0, 120)})` : ""}. A redirect to a sign-in page never will: an API should answer 401 instead.`, SRC.check);
        return done("incomplete", "This response passes, but it is a redirect: check the final URL's response.", extra);
      }
      add("ok", "Response", `The response passes the CORS check, so the script can read it${res.status >= 400 ? ` (it is still a ${res.status})` : ""}.`, SRC.check);
      const exposed = new Set(list(res.get("access-control-expose-headers") ?? "").map(h => h.toLowerCase()));
      const hidden = res.names.filter(n => !READABLE.has(n) && !n.startsWith("access-control-") && n !== "set-cookie" && n !== "set-cookie2" && !exposed.has(n) && !(exposed.has("*") && !credentials));
      if (hidden.length) add("info", "Access-Control-Expose-Headers", `The script cannot see these response headers: ${hidden.join(", ")}. Name the ones it needs${exposed.has("*") ? " (with credentials, * is not a wildcard)" : ""}; in ASP.NET Core, WithExposedHeaders.`, SRC.exposed);
      if (res.get("access-control-allow-origin") !== "*" && !list(res.get("vary") ?? "").some(v => v.toLowerCase() === "origin" || v === "*"))
        add("info", "Vary", "Allow-Origin names one origin but there is no Vary: Origin, so a cache could hand this copy to a page on another origin, where it fails.", `${SPEC}#cors-protocol-and-http-caches`);
    }
    if (needed && !pre) return done("incomplete", res ? "The response passes, but a preflight comes first: paste the OPTIONS response too." : "A preflight comes first: paste the OPTIONS response, then the real one.", extra);
    if (!res) return done("incomplete", needed ? "The preflight passes. Paste the real response to finish." : "No preflight needed. Paste the response to check it.", extra);
    return done("allowed", "Allowed: the script can read the response.", extra);
  }

  return { analyze, unsafeReason, links: () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))] };
})();
