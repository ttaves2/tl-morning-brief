// Checks pasted HTTP response headers against OWASP's HTTP Headers and Session Management cheat
// sheets and MDN's CORS rules. It reads text only: nothing is fetched, so it works on headers
// from an internal API, a staging slot or a Front Door / APIM response captured with `curl -I`.
//
// Every finding names its source in the text. Values that are secrets in practice (cookie values,
// Authorization) are never echoed, only their names and attributes.
window.HeaderTools = (() => {
  const LIMIT = 32768;
  const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
  const SECRET = new Set(["set-cookie", "cookie", "authorization", "proxy-authorization"]);
  const YEAR = 31536000;

  // Every explicit status line starts a separate pasted response. The top-level fields
  // describe the last one for existing callers; responses keeps earlier blocks inspectable.
  function parse(input) {
    const text = String(input ?? "");
    if (!text.trim()) throw new Error("Paste the response headers, for example the output of curl -I.");
    if (text.length > LIMIT) throw new Error(`That is over ${LIMIT.toLocaleString("en-US")} characters, the limit for this tool.`);
    const fresh=status=>({status,headers:new Map(),names:new Map(),skipped:0,bodyLines:0});
    const responses=[];let block=fresh(null), last=null, ended=false;
    for (const raw of text.split(/\r?\n/)) {
      if (/^HTTP\/\d(\.\d)?\s+\d{3}\b/i.test(raw.trim())) {
        if(block.status!==null||block.headers.size)responses.push(block);
        block=fresh(raw.trim());last=null;ended=false;continue;
      }
      if (!raw.trim()) {if(block.status!==null)ended=true;last=null;continue;}
      if(ended){block.bodyLines++;continue;}
      const {headers,names}=block;
      if (/^[ \t]/.test(raw) && last) {                 // obsolete line folding: continue the last value
        const list = headers.get(last); list[list.length - 1] += " " + raw.trim(); continue;
      }
      const i = raw.indexOf(":");
      const name = i > 0 ? raw.slice(0, i).trim() : "";
      if (!TOKEN.test(name)) { block.skipped++; last = null; continue; }
      const key = name.toLowerCase();
      if (!headers.has(key)) { headers.set(key, []); names.set(key, name); }
      headers.get(key).push(raw.slice(i + 1).trim());
      last = key;
    }
    if(block.status!==null||block.headers.size)responses.push(block);
    if(!responses.length)throw new Error("No headers found. Each line should look like Name: value.");
    return {...responses.at(-1),responses};
  }

  const directives = csp => new Map(csp.split(";").map(d => d.trim()).filter(Boolean)
    .map(d => { const [k, ...v] = d.split(/\s+/); return [k.toLowerCase(), v.map(x => x.toLowerCase())]; }));

  function cookieFindings(values, out) {
    for (const value of values) {
      const [pair, ...attrs] = value.split(";").map(s => s.trim());
      const name = pair.split("=")[0].trim() || "(unnamed)";
      const has = a => attrs.some(x => x.toLowerCase().split("=")[0].trim() === a);
      const same = (attrs.find(x => /^samesite\s*=/i.test(x)) || "").split("=")[1]?.trim().toLowerCase();
      const issues = [];
      if (!has("secure")) issues.push("no Secure, so it can travel over plain HTTP");
      if (!has("httponly")) issues.push("no HttpOnly, so scripts can read it (fine only if they must)");
      if (!same) issues.push("no SameSite; OWASP says session cookies must set Strict or Lax");
      if (same === "none" && !has("secure"))
        out.push({ level: "high", header: "Set-Cookie", text: `Cookie "${name}": SameSite=None without Secure. OWASP: never use SameSite=None without Secure.` });
      if (/^__host-/i.test(name) && (!has("secure") || has("domain") ||
          (attrs.find(x => /^path\s*=/i.test(x)) || "").split("=")[1]?.trim() !== "/"))
        out.push({ level: "high", header: "Set-Cookie", text: `Cookie "${name}" breaks the __Host- rules: it must have Secure, no Domain and Path=/. Browsers reject it.` });
      if (has("domain")) issues.push("sets Domain, which widens it to subdomains; OWASP says leave Domain unset");
      out.push(issues.length
        ? { level: "warn", header: "Set-Cookie", text: `Cookie "${name}": ${issues.join("; ")}.` }
        : { level: "ok", header: "Set-Cookie", text: `Cookie "${name}" has Secure, HttpOnly and SameSite=${same}.` });
    }
  }

  // → [{ level: "high" | "warn" | "ok" | "info", header, text }]
  function check(parsed) {
    const { headers } = parsed;
    const get = k => headers.get(k)?.[0];
    const out = [];

    const hsts = get("strict-transport-security");
    if (!hsts) out.push({ level: "warn", header: "Strict-Transport-Security", text: "Missing. Browsers will keep trying plain HTTP first. OWASP: max-age=63072000; includeSubDomains (only meaningful on HTTPS responses)." });
    else {
      const age = Number((/max-age\s*=\s*"?(\d+)/i.exec(hsts) || [])[1]);
      if (!Number.isFinite(age)) out.push({ level: "warn", header: "Strict-Transport-Security", text: "Has no valid max-age, so browsers ignore it." });
      else if (age < YEAR) out.push({ level: "warn", header: "Strict-Transport-Security", text: `max-age is ${Math.round(age / 86400)} days. OWASP's value is two years (63072000).` });
      else out.push({ level: "ok", header: "Strict-Transport-Security", text: `max-age ${Math.round(age / 86400)} days${/includesubdomains/i.test(hsts) ? ", includes subdomains" : ""}.` });
    }

    const cspText = get("content-security-policy");
    if (!cspText) out.push({ level: "warn", header: "Content-Security-Policy", text: headers.has("content-security-policy-report-only")
      ? "Only Content-Security-Policy-Report-Only is set: it reports violations but blocks nothing."
      : "Missing. A CSP is the main defence against injected script; OWASP's X-XSS-Protection advice relies on one." });
    let csp = new Map();
    if (cspText) {
      csp = directives(cspText);
      const script = csp.get("script-src") || csp.get("default-src") || [];
      const nonceOrHash = script.some(s => /^'(nonce-|sha(256|384|512)-)/.test(s));
      if (script.includes("'unsafe-inline'") && !nonceOrHash) out.push({ level: "warn", header: "Content-Security-Policy", text: "Scripts allow 'unsafe-inline', so an injected inline script runs. Use nonces or hashes." });
      if (script.includes("'unsafe-eval'")) out.push({ level: "warn", header: "Content-Security-Policy", text: "Scripts allow 'unsafe-eval' (eval, new Function)." });
      if (script.some(s => s === "*" || s === "https:" || s === "http:" || s === "data:"))
        out.push({ level: "warn", header: "Content-Security-Policy", text: "Scripts may load from any host (*, https: or data:), which defeats the policy." });
      if (!csp.has("script-src") && !csp.has("default-src")) out.push({ level: "warn", header: "Content-Security-Policy", text: "Has neither script-src nor default-src, so scripts are not restricted at all." });
      if (out.every(f => f.header !== "Content-Security-Policy")) out.push({ level: "ok", header: "Content-Security-Policy", text: "Present, and scripts are restricted." });
    }

    const xfo = (get("x-frame-options") || "").toUpperCase();
    if (csp.has("frame-ancestors")) out.push({ level: "ok", header: "Framing", text: "CSP frame-ancestors controls who may frame the page (OWASP's preferred way)." });
    else if (xfo === "DENY" || xfo === "SAMEORIGIN") out.push({ level: "ok", header: "Framing", text: `X-Frame-Options ${xfo}. OWASP prefers CSP frame-ancestors where possible.` });
    else out.push({ level: "warn", header: "Framing", text: "Neither CSP frame-ancestors nor X-Frame-Options, so the page can be framed (clickjacking). Matters for pages, less for pure JSON APIs." });

    const nosniff = get("x-content-type-options");
    out.push(nosniff?.toLowerCase() === "nosniff"
      ? { level: "ok", header: "X-Content-Type-Options", text: "nosniff." }
      : { level: "warn", header: "X-Content-Type-Options", text: nosniff ? `"${nosniff}" is not a valid value; it must be nosniff.` : "Missing. OWASP: X-Content-Type-Options: nosniff." });

    const ref = get("referrer-policy")?.toLowerCase();
    if (!ref) out.push({ level: "info", header: "Referrer-Policy", text: "Not set, so the browser default applies. OWASP: set it explicitly, strict-origin-when-cross-origin." });
    else if (/unsafe-url|no-referrer-when-downgrade/.test(ref)) out.push({ level: "warn", header: "Referrer-Policy", text: `"${ref}" sends full URLs, including paths and query strings, to other sites.` });

    const xss = get("x-xss-protection");
    if (xss !== undefined && xss.trim() !== "0") out.push({ level: "warn", header: "X-XSS-Protection", text: `"${xss}": OWASP says do not set this header, or set it to 0, and rely on a CSP.` });

    const server = get("server");
    if (server && /\d/.test(server)) out.push({ level: "warn", header: "Server", text: `"${server}" reveals a version. OWASP: remove it or use a non-informative value.` });
    for (const [key, fix] of [["x-powered-by", "remove all X-Powered-By headers"],
        ["x-aspnet-version", 'disable it: <httpRuntime enableVersionHeader="false" /> in web.config'],
        ["x-aspnetmvc-version", "disable it: MvcHandler.DisableMvcResponseHeader = true; in Global.asax"]])
      if (headers.has(key)) out.push({ level: "warn", header: parsed.names.get(key), text: `"${get(key)}" tells attackers what to target. OWASP: ${fix}.` });
    for (const key of ["public-key-pins", "public-key-pins-report-only", "expect-ct"])
      if (headers.has(key)) out.push({ level: "warn", header: parsed.names.get(key), text: "Obsolete. OWASP: remove it from production." });

    if (headers.has("set-cookie")) cookieFindings(headers.get("set-cookie"), out);

    const acao = get("access-control-allow-origin");
    if (acao !== undefined) {
      const credentials = get("access-control-allow-credentials")?.toLowerCase() === "true";
      if (acao === "*" && credentials) out.push({ level: "high", header: "CORS", text: "Allow-Origin * with Allow-Credentials true is an error: browsers refuse it (MDN). Servers that hit this often start reflecting any Origin instead, which is worse. Echo specific origins." });
      else if (acao.toLowerCase() === "null") out.push({ level: "high", header: "CORS", text: "Allow-Origin null: any page can get a null origin from a sandboxed iframe or data: URL. MDN: never use null." });
      else if (acao === "*") out.push({ level: "info", header: "CORS", text: "Allow-Origin * is fine for public, unauthenticated data. Otherwise OWASP: set specific origins." });
      else if (!(get("vary") || "").toLowerCase().split(/\s*,\s*/).includes("origin"))
        out.push({ level: "info", header: "CORS", text: `Allow-Origin is ${acao} without Vary: Origin, so a cache can serve one origin's response to another (MDN recommends Vary: Origin).` });
    }

    const optional = ["permissions-policy", "cross-origin-opener-policy", "cross-origin-resource-policy"].filter(k => !headers.has(k));
    if (optional.length) out.push({ level: "info", header: "Optional hardening", text: `Not set: ${optional.map(k => k.replace(/(^|-)\w/g, s => s.toUpperCase())).join(", ")}. OWASP recommends them where the site allows.` });
    return out;
  }

  // The header list for display, with secret values replaced.
  function display(parsed) {
    const rows = [];
    for (const [key, values] of parsed.headers) for (const v of values)
      rows.push([parsed.names.get(key), SECRET.has(key)
        ? (key === "set-cookie" ? `${v.split("=")[0].trim()}=… (value hidden)${v.includes(";") ? "; " + v.split(";").slice(1).map(s => s.trim()).join("; ") : ""}` : "(value hidden)")
        : v]);
    return rows;
  }

  return { parse, check, display };
})();
