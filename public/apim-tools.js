// API Management policy explainer: what runs, in what order, and what Microsoft Learn warns about.
// APIM accepts C# expressions unescaped inside its XML (condition="@(x.Get("a") == "b")",
// <value>@(Body.As<JObject>())</value>), which a strict XML parser refuses, so this reads the
// policy with a small tolerant parser that skips @(...) and @{...} as units.
// Every finding names the Learn page it comes from; secret detection reuses window.Redact.
window.ApimPolicy = (() => {
  const LIMIT = 200000;
  const LEARN = "https://learn.microsoft.com/en-us/azure/api-management/";
  const SRC = {
    base: LEARN + "set-edit-policies#use-base-element-to-set-policy-evaluation-order",
    scopes: LEARN + "api-management-howto-policies#scopes",
    sections: LEARN + "api-management-howto-policies#understanding-policy-configuration",
    backend: LEARN + "set-edit-policies#configure-policies-at-different-scopes",
    expressions: LEARN + "api-management-policy-expressions#ContextVariables",
    owasp: LEARN + "mitigate-owasp-api-threats#security-misconfiguration",
    owaspAuth: LEARN + "mitigate-owasp-api-threats#broken-authentication",
    owaspResource: LEARN + "mitigate-owasp-api-threats#unrestricted-resource-consumption",
    owaspConsume: LEARN + "mitigate-owasp-api-threats#unsafe-consumption-of-apis",
    named: LEARN + "api-management-howto-properties#use-a-named-value",
    index: LEARN + "api-management-policies"
  };

  // Element → [reference page, what it does]. From Learn's policy reference index, as read on
  // 2026-10-30; descriptions are ours. Dapr's set-backend-service variant shares a name and is omitted.
  const POLICIES = {
    "rate-limit": ["rate-limit-policy", "Limits calls per subscription in a time window."],
    "rate-limit-by-key": ["rate-limit-by-key-policy", "Limits calls per key you compute (IP, user, claim) in a time window."],
    "quota": ["quota-policy", "Caps calls and/or bandwidth per subscription over a renewable or lifetime period."],
    "quota-by-key": ["quota-by-key-policy", "Caps calls and/or bandwidth per computed key over a period."],
    "limit-concurrency": ["limit-concurrency-policy", "Runs its enclosed policies for at most N requests at a time."],
    "llm-token-limit": ["llm-token-limit-policy", "Limits LLM tokens per computed key."],
    "check-header": ["check-header-policy", "Rejects requests where a header is missing or has the wrong value."],
    "get-authorization-context": ["get-authorization-context-policy", "Gets a token from a credential manager connection."],
    "ip-filter": ["ip-filter-policy", "Allows or forbids callers by IP address or range."],
    "validate-azure-ad-token": ["validate-azure-ad-token-policy", "Rejects requests without a valid Microsoft Entra token."],
    "validate-jwt": ["validate-jwt-policy", "Rejects requests without a valid JWT."],
    "validate-client-certificate": ["validate-client-certificate-policy", "Checks the caller's client certificate against rules and identities."],
    "authentication-basic": ["authentication-basic-policy", "Calls the backend with Basic authentication."],
    "authentication-certificate": ["authentication-certificate-policy", "Calls the backend with a client certificate."],
    "authentication-managed-identity": ["authentication-managed-identity-policy", "Calls the backend with a managed identity token."],
    "llm-content-safety": ["llm-content-safety-policy", "Sends prompts to Azure AI Content Safety before the LLM backend."],
    "validate-content": ["validate-content-policy", "Checks body size or content against the API schema."],
    "validate-graphql-request": ["validate-graphql-request-policy", "Validates and authorizes a GraphQL request."],
    "validate-odata-request": ["validate-odata-request-policy", "Checks a request conforms to OData."],
    "validate-parameters": ["validate-parameters-policy", "Checks header, query and path parameters against the API schema."],
    "validate-headers": ["validate-headers-policy", "Checks response headers against the API schema."],
    "validate-status-code": ["validate-status-code-policy", "Checks response status codes against the API schema."],
    "forward-request": ["forward-request-policy", "Sends the request to the backend. Without it, nothing is forwarded."],
    "set-backend-service": ["set-backend-service-policy", "Changes which backend URL or backend entity receives the request."],
    "proxy": ["proxy-policy", "Routes forwarded requests through an HTTP proxy."],
    "cache-lookup": ["cache-lookup-policy", "Returns a cached response when there is one."],
    "cache-store": ["cache-store-policy", "Stores the response in the cache."],
    "cache-lookup-value": ["cache-lookup-value-policy", "Reads a cached item by key."],
    "cache-store-value": ["cache-store-value-policy", "Stores an item in the cache by key."],
    "cache-remove-value": ["cache-remove-value-policy", "Removes a cached item by key."],
    "llm-semantic-cache-lookup": ["llm-semantic-cache-lookup-policy", "Returns a semantically similar cached LLM response."],
    "llm-semantic-cache-store": ["llm-semantic-cache-store-policy", "Stores an LLM response in the semantic cache."],
    "set-method": ["set-method-policy", "Changes the HTTP method."],
    "set-status": ["set-status-policy", "Changes the status code."],
    "set-variable": ["set-variable-policy", "Stores a value in a context variable for later policies."],
    "set-body": ["set-body-policy", "Replaces the request or response body."],
    "set-header": ["set-header-policy", "Adds, replaces or deletes a header."],
    "set-query-parameter": ["set-query-parameter-policy", "Adds, replaces or deletes a query parameter."],
    "rewrite-uri": ["rewrite-uri-policy", "Rewrites the public URL into the backend's form."],
    "json-to-xml": ["json-to-xml-policy", "Converts a JSON body to XML."],
    "xml-to-json": ["xml-to-json-policy", "Converts an XML body to JSON."],
    "find-and-replace": ["find-and-replace-policy", "Replaces text in the body."],
    "redirect-content-urls": ["redirect-content-urls-policy", "Rewrites links in the response body to point through the gateway."],
    "xsl-transform": ["xsl-transform-policy", "Applies an XSLT to an XML body."],
    "return-response": ["return-response-policy", "Stops the pipeline and returns this response to the caller."],
    "mock-response": ["mock-response-policy", "Stops the pipeline and returns a mocked response."],
    "cross-domain": ["cross-domain-policy", "Allows Flash and Silverlight cross-domain calls."],
    "cors": ["cors-policy", "Answers CORS preflights and adds CORS headers for browser callers."],
    "jsonp": ["jsonp-policy", "Adds JSONP support for browser callers."],
    "send-request": ["send-request-policy", "Calls another URL and waits for the response."],
    "send-one-way-request": ["send-one-way-request-policy", "Calls another URL without waiting."],
    "log-to-eventhub": ["log-to-eventhub-policy", "Sends a message to an event hub logger."],
    "send-service-bus-message": ["send-service-bus-message-policy", "Sends a message to a Service Bus queue or topic (preview)."],
    "publish-to-dapr": ["publish-to-dapr-policy", "Publishes to a Dapr pub/sub topic (self-hosted gateway)."],
    "invoke-dapr-binding": ["invoke-dapr-binding-policy", "Invokes a Dapr output binding (self-hosted gateway)."],
    "trace": ["trace-policy", "Writes a custom entry to request tracing and telemetry."],
    "emit-metric": ["emit-metric-policy", "Sends a custom metric to Application Insights."],
    "llm-emit-token-metric": ["llm-emit-token-metric-policy", "Sends LLM token usage metrics to Application Insights."],
    "sql-data-source": ["sql-data-source-policy", "GraphQL resolver backed by Azure SQL."],
    "cosmosdb-data-source": ["cosmosdb-data-source-policy", "GraphQL resolver backed by Cosmos DB."],
    "http-data-source": ["http-data-source-policy", "GraphQL resolver backed by an HTTP call."],
    "publish-event": ["publish-event-policy", "Publishes an event to GraphQL subscriptions."],
    "choose": ["choose-policy", "Runs the first branch whose condition is true, else otherwise."],
    "include-fragment": ["include-fragment-policy", "Inserts a policy fragment here."],
    "retry": ["retry-policy", "Repeats its enclosed policies until the condition is met or the count runs out."],
    "wait": ["wait-policy", "Waits for its enclosed send-request, cache or choose policies to finish."]
  };
  // Policies whose children are statements that run, not settings.
  const CONTAINERS = new Set(["retry", "wait", "limit-concurrency"]);
  const SECTIONS = ["inbound", "backend", "outbound", "on-error"];
  const SCOPES = ["global", "workspace", "product", "api", "operation"];
  const SECRET_HEADERS = new Set(["authorization", "ocp-apim-subscription-key", "x-api-key", "api-key", "x-functions-key"]);
  const URL_KEYS = new Set(["code", "key", "api-key", "apikey", "subscription-key", "access_token", "sig"]);

  // ---- Parser ------------------------------------------------------------------------------

  function decode(s) {
    return s.replace(/&(lt|gt|amp|quot|apos|#\d{1,7}|#x[0-9a-f]{1,6});/gi, (m, e) => {
      const k = e.toLowerCase();
      if (k[0] === "#") { const n = k[1] === "x" ? parseInt(k.slice(2), 16) : +k.slice(1); return n <= 0x10ffff ? String.fromCodePoint(n) : m; }
      return { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }[k];
    });
  }

  // → { root, lineOf } or throws Error with a line number in the message.
  function parse(text) {
    text = String(text);
    if (text.length > LIMIT) throw new Error(`Keep the policy under ${LIMIT.toLocaleString("en")} characters.`);
    const breaks = [];
    for (let k = 0; k < text.length; k++) if (text[k] === "\n") breaks.push(k);
    const lineOf = pos => { let lo = 0, hi = breaks.length; while (lo < hi) { const m = (lo + hi) >> 1; if (breaks[m] < pos) lo = m + 1; else hi = m; } return lo + 1; };
    const fail = (pos, msg) => { throw new Error(`Line ${lineOf(pos)}: ${msg}`); };

    // C# expression starting at "@(" or "@{": returns the index just past its closing bracket.
    function skipExpr(i) {
      const open = text[i + 1], close = open === "(" ? ")" : "}";
      let depth = 0, k = i + 1;
      while (k < text.length) {
        const c = text[k];
        if (c === '"' || (c === "@" && text[k + 1] === '"') || (c === "$" && text[k + 1] === '"')) {
          const verbatim = c === "@"; k += c === '"' ? 1 : 2;
          for (;;) {
            while (k < text.length && text[k] !== '"') k += !verbatim && text[k] === "\\" ? 2 : 1;
            if (verbatim && text[k + 1] === '"') { k += 2; continue; }
            break;
          }
        } else if (c === "'") {
          k += text[k + 1] === "\\" ? 3 : 2;
          while (k < text.length && text[k] !== "'") k++;
        } else if (c === "/" && text[k + 1] === "/") { while (k < text.length && text[k] !== "\n") k++; }
        else if (c === "/" && text[k + 1] === "*") { const e = text.indexOf("*/", k + 2); k = e < 0 ? text.length : e + 1; }
        else if (c === open) depth++;
        else if (c === close && --depth === 0) return k + 1;
        k++;
      }
      fail(i, `the expression starting here never closes (unbalanced ${open}${close}).`);
    }
    const isExpr = i => text[i] === "@" && (text[i + 1] === "(" || text[i + 1] === "{");

    const root = { name: "#document", attrs: new Map(), children: [], text: "", line: 1 };
    const stack = [root];
    let i = 0;
    while (i < text.length) {
      const top = stack[stack.length - 1];
      if (text[i] !== "<") {
        // Text up to the next tag; an expression at the start of a text run is skipped whole.
        let k = i; while (k < text.length && /\s/.test(text[k])) k++;
        if (isExpr(k)) k = skipExpr(k);
        const lt = text.indexOf("<", k), end = lt < 0 ? text.length : lt;
        const chunk = text.slice(i, end);
        if (top === root && chunk.trim()) fail(i, "text outside the root element.");
        top.text += decode(chunk);
        i = end; continue;
      }
      if (text.startsWith("<!--", i)) { const e = text.indexOf("-->", i + 4); if (e < 0) fail(i, "comment never closes."); i = e + 3; continue; }
      if (text.startsWith("<![CDATA[", i)) { const e = text.indexOf("]]>", i); if (e < 0) fail(i, "CDATA never closes."); top.text += text.slice(i + 9, e); i = e + 3; continue; }
      if (text.startsWith("<?", i) || text.startsWith("<!", i)) { const e = text.indexOf(">", i); if (e < 0) fail(i, "declaration never closes."); i = e + 1; continue; }
      if (text[i + 1] === "/") {
        const m = /^<\/([A-Za-z_][\w.:-]*)\s*>/.exec(text.slice(i, i + 300));
        if (!m) fail(i, "malformed closing tag.");
        if (top === root) fail(i, `</${m[1]}> has no opening tag.`);
        if (m[1] !== top.name) fail(i, `</${m[1]}> closes <${top.name}> from line ${top.line}.`);
        stack.pop(); i += m[0].length; continue;
      }
      const nm = /^<([A-Za-z_][\w.:-]*)/.exec(text.slice(i, i + 300));
      if (!nm) fail(i, "a \"<\" that does not start a tag. Inside an expression, write it as part of @( ) or escape it as &lt;.");
      if (top === root && root.children.length) fail(i, "a second root element; a policy has one.");
      const node = { name: nm[1], attrs: new Map(), children: [], text: "", line: lineOf(i) };
      let k = i + nm[0].length;
      for (;;) {
        while (/\s/.test(text[k] || "")) k++;
        if (text.startsWith("/>", k)) { k += 2; top.children.push(node); break; }
        if (text[k] === ">") { k++; top.children.push(node); stack.push(node); break; }
        const an = /^[A-Za-z_][\w.:-]*/.exec(text.slice(k, k + 200));
        if (!an) fail(k, `unexpected "${text[k] || "end of text"}" in <${node.name}>.`);
        k += an[0].length;
        while (/\s/.test(text[k] || "")) k++;
        if (text[k] !== "=") fail(k, `attribute ${an[0]} on <${node.name}> has no value.`);
        k++; while (/\s/.test(text[k] || "")) k++;
        const q = text[k];
        if (q !== '"' && q !== "'") fail(k, `attribute ${an[0]} on <${node.name}> is not quoted.`);
        let v = k + 1;
        if (isExpr(v)) v = skipExpr(v);
        const close = text.indexOf(q, v);
        if (close < 0) fail(k, `attribute ${an[0]} on <${node.name}> never closes.`);
        if (node.attrs.has(an[0])) fail(k, `<${node.name}> has ${an[0]} twice.`);
        node.attrs.set(an[0], decode(text.slice(k + 1, close)));
        k = close + 1;
      }
      i = k;
    }
    if (stack.length > 1) { const open = stack[stack.length - 1]; throw new Error(`Line ${open.line}: <${open.name}> is never closed.`); }
    if (!root.children.length) throw new Error("No XML element found. Paste a policy: <policies>…</policies> or a <fragment>.");
    return { root: root.children[0], lineOf };
  }

  // ---- Analysis ----------------------------------------------------------------------------

  const attr = (n, a) => n.attrs.has(a) ? n.attrs.get(a).trim() : null;
  const isFalse = v => v != null && v.toLowerCase() === "false";
  const literal = v => v && !v.includes("{{") && !v.startsWith("@");
  const cut = (s, n = 70) => (s = s.replace(/\s+/g, " ").trim()).length > n ? s.slice(0, n - 1) + "…" : s;
  // Shown attribute values pass through the redactor, so a pasted password is never echoed.
  const shown = s => window.Redact ? window.Redact.redact(s).text : s;

  function describe(n) {
    const p = POLICIES[n.name];
    const attrs = [...n.attrs].slice(0, 4).map(([k, v]) => shown(`${k}="${cut(v, 60)}"`));
    return { name: n.name, line: n.line, known: !!p, what: p ? p[1] : "Not in Microsoft's policy reference index.", url: p ? LEARN + p[0] : SRC.index, attrs };
  }

  function analyze(input, scope = "api") {
    if (!SCOPES.includes(scope)) throw new Error("Unknown scope.");
    const { root } = parse(input);
    const text = String(input);
    const findings = [];
    const add = (level, line, where, msg, url) => findings.push({ level, line, where, text: msg, url });
    const isFragment = root.name === "fragment";
    if (!isFragment && root.name !== "policies") throw new Error(`Line ${root.line}: the root is <${root.name}>; a policy starts with <policies> (or <fragment> for a policy fragment).`);

    const broader = SCOPES.slice(0, SCOPES.indexOf(scope));

    // Statement list for a section or container: choose becomes branches, containers recurse.
    function statements(nodes) {
      return nodes.map(n => {
        const s = describe(n);
        if (n.name === "base") return { ...s, base: true, known: true, url: SRC.base };
        if (!s.known) add("info", n.line, n.name, "Not in Microsoft's policy reference index (as read on 30 October 2026). Check the spelling, or the gateway will refuse it.", SRC.index);
        if (n.name === "choose") s.branches = n.children.filter(c => c.name === "when" || c.name === "otherwise").map(b => ({
          label: b.name === "when" ? `when ${shown(cut(attr(b, "condition") || "", 90))}` : "otherwise", line: b.line,
          items: statements(b.children) }));
        else if (CONTAINERS.has(n.name)) s.items = statements(n.children);
        return s;
      });
    }

    // Per-policy rules, on every element (a set-header inside send-request counts too).
    function walk(n, section) {
      const a = k => attr(n, k);
      // A fragment runs wherever include-fragment puts it, so its section is unknown here.
      if (n.name === "cors" && section !== "inbound" && section !== "fragment")
        add("high", n.line, "cors", `Only valid in inbound, but this one is in ${section}.`, LEARN + "cors-policy#usage");
      if (n.name === "cors") {
        const wild = [];
        for (const g of n.children) for (const c of g.children) if (c.text.trim() === "*") wild.push(g.name);
        if (wild.length) add("warn", n.line, "cors", `Wildcard * in ${[...new Set(wild)].join(", ")}. Learn's OWASP guidance: don't use * for any CORS option; list the allowed values.`, SRC.owasp);
      }
      if (n.name === "validate-jwt") {
        if (isFalse(a("require-expiration-time"))) add("high", n.line, "validate-jwt", "require-expiration-time=\"false\" accepts tokens that never expire. Learn's OWASP guidance says set it to true (the default).", SRC.owaspAuth);
        if (isFalse(a("require-signed-tokens"))) add("high", n.line, "validate-jwt", "require-signed-tokens=\"false\" accepts unsigned tokens, which anyone can write. Set it to true (the default).", SRC.owaspAuth);
        if (!n.children.some(c => c.name === "audiences" || c.name === "required-claims"))
          add("warn", n.line, "validate-jwt", "No audiences or required-claims: a valid token issued for any other app is accepted. Learn's guidance: enforce claims and audiences.", SRC.owasp);
        const h = a("header-name");
        if (h && h.toLowerCase() !== "authorization" && a("require-scheme"))
          add("warn", n.line, "validate-jwt", `require-scheme is ignored with a custom header (${cut(h, 40)}); it only applies to Authorization.`, LEARN + "validate-jwt-policy#usage-notes");
        for (const g of n.children) if (g.name === "issuer-signing-keys" || g.name === "decryption-keys")
          for (const k of g.children) if (k.name === "key" && literal(k.text.trim()))
            add("high", k.line, "validate-jwt", `A ${g.name === "decryption-keys" ? "decryption" : "signing"} key is written into the policy. Reference a secret or Key Vault named value ({{name}}), as Learn's own examples do.`, SRC.owasp);
      }
      if (n.name === "validate-azure-ad-token" && !n.children.some(c => c.name === "client-application-ids" || c.name === "audiences"))
        add("warn", n.line, "validate-azure-ad-token", "No client-application-ids or audiences: any token from the tenant is accepted. Learn: without a client application ID, specify one or more audiences.", LEARN + "validate-azure-ad-token-policy#elements");
      if (n.name === "validate-client-certificate") {
        const off = ["validate-revocation", "validate-trust", "validate-not-before", "validate-not-after"].filter(k => isFalse(a(k)));
        if (off.length) add("warn", n.line, "validate-client-certificate", `${off.join(", ")} turned off. Learn's OWASP guidance: keep all four true (the default).`, SRC.owasp);
      }
      if (n.name === "ip-filter" && (a("action") || "").toLowerCase() === "forbid")
        add("info", n.line, "ip-filter", "A blocklist: every address not listed is allowed. Learn's OWASP guidance prefers an allowlist (action=\"allow\").", SRC.owasp);
      if (n.name === "set-header" && SECRET_HEADERS.has((a("name") || "").toLowerCase()) && (a("exists-action") || "").toLowerCase() !== "delete")
        for (const v of n.children) if (v.name === "value" && literal(v.text.trim()))
          add("high", v.line, "set-header", `${a("name")} is set to a value written into the policy. Use a secret or Key Vault named value, or managed identity for the backend.`, SRC.owasp);
      if (n.name === "set-query-parameter" && URL_KEYS.has((a("name") || "").toLowerCase()) && (a("exists-action") || "").toLowerCase() !== "delete")
        add("warn", n.line, "set-query-parameter", `Puts ${a("name")} in the URL, where logs and proxies keep it. Learn's guidance: pass keys and tokens in headers, not URLs.`, SRC.owaspAuth);
      if (n.name === "set-backend-service" && /^http:\/\//i.test(a("base-url") || ""))
        add("warn", n.line, "set-backend-service", `Backend over plain HTTP (${cut(a("base-url"), 50)}). Learn's guidance: secure transport to backends.`, SRC.owaspConsume);
      if (n.name === "send-request") {
        const u = n.children.find(c => c.name === "set-url");
        if (u && /^\s*http:\/\//i.test(u.text)) add("warn", u.line, "send-request", "Calls a URL over plain HTTP. Learn's guidance: secure transport for downstream calls.", SRC.owaspConsume);
        if (a("timeout") == null) add("info", n.line, "send-request", "No timeout, so it waits up to the 60-second default. Learn's guidance: set the shortest acceptable timeout.", SRC.owaspResource);
      }
      if (n.name === "forward-request" && a("timeout") == null && a("timeout-ms") == null)
        add("info", n.line, "forward-request", "No timeout, so the 300-second default applies and a slow backend holds the connection. Learn's guidance: the shortest acceptable value.", SRC.owaspResource);
      if (n.name === "mock-response") add("info", n.line, "mock-response", "Requests that reach it never get to the backend. Fine while designing an API; check it is not left in production.", LEARN + "mock-response-policy");
      if (n.name === "include-fragment") add("info", n.line, "include-fragment", `Fragment ${cut(a("fragment-id") || "(no id)", 40)} runs here; paste it separately to check what it does.`, LEARN + "include-fragment-policy");
      for (const c of n.children) walk(c, section);
    }

    const sections = [];
    if (isFragment) { sections.push({ name: "fragment", line: root.line, items: statements(root.children) }); for (const c of root.children) walk(c, "fragment"); }
    else {
      const seen = new Set();
      for (const s of root.children) {
        if (!SECTIONS.includes(s.name)) { add("warn", s.line, s.name, `Not a policy section. The four are ${SECTIONS.join(", ")}.`, SRC.sections); continue; }
        if (seen.has(s.name)) add("high", s.line, s.name, "This section appears twice.", SRC.sections);
        seen.add(s.name);
        sections.push({ name: s.name, line: s.line, items: statements(s.children), node: s });
        for (const c of s.children) walk(c, s.name);
      }
      for (const s of sections) {
        const els = s.node.children, bases = els.filter(c => c.name === "base");
        if (scope === "global" && bases.length) add("info", bases[0].line, s.name, "base has no effect at the global scope: there is no parent.", SRC.base);
        if (scope !== "global" && !bases.length)
          add("warn", s.line, s.name, `No <base />, so ${s.name} policies from ${broader.join(", ")} scope${broader.length > 1 ? "s" : ""} do not run here (a global validate-jwt or rate limit, for example). Learn: always inherit through base unless you mean to cut it off.`, SRC.base);
        if (bases.length && els[0] !== bases[0])
          add("info", bases[0].line, s.name, `base comes after ${els[0].name}, so this scope's ${els[0].name} runs before the parent scope's ${s.name} policies. Learn's best practice puts base first.`, SRC.scopes);
        if (s.name === "backend" && els.length > 1) add("high", els[1].line, "backend", `${els.length} policies in backend; it can contain only one policy element.`, SRC.backend);
        if (s.name === "inbound") {
          const cors = els.filter(c => c.name === "cors");
          if (cors.length > 1) add("high", cors[1].line, "cors", "cors appears twice in inbound; it can be used once per section.", LEARN + "cors-policy#usage-notes");
          const firstReal = els.find(c => c.name !== "base");
          if (cors.length && firstReal !== cors[0]) add("warn", cors[0].line, "cors", `cors is not the first policy in inbound (${firstReal.name} runs before it). Learn: that can cause unexpected behaviour; put cors first.`, LEARN + "cors-policy#common-configuration-issues");
        }
      }
    }

    // Body reads that consume the stream: later policies and the backend then see no body.
    const bodyRe = /\b(Body\s*\.\s*(?:As\s*<[^<>()]{1,40}>|AsFormUrlEncodedContent)\s*\(\s*(?:false\s*)?\))/g;
    for (const m of text.matchAll(bodyRe)) add("warn", lineAt(text, m.index), "expression", `${cut(m[1].replace(/\s+/g, ""), 50)} reads the body without preserveContent: true, so nothing after it (the backend included) gets the body.`, SRC.expressions);

    // Secrets in any form the redactor knows. A {{named value}} is blanked first (same length, so
    // lines hold): it is where a secret should be, as in ?code={{fn-key}}, not a secret itself.
    if (window.Redact) {
      for (const f of window.Redact.redact(text.replace(/\{\{[^{}\r\n]{1,256}\}\}/g, m => " ".repeat(m.length))).found)
        add("high", f.line, "secret", `${f.kind} written into the policy (${f.length} characters). Learn: don't store secrets in policy files or source control; use a secret or Key Vault named value.`, SRC.owasp);
    }

    const named = [...new Set([...text.matchAll(/\{\{([^{}\s]{1,256})\}\}/g)].map(m => m[1]))];
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level) || x.line - y.line);
    return { kind: isFragment ? "fragment" : "policies", scope, broader, sections: sections.map(({ node, ...s }) => s), findings, named };
  }
  const LEVELS = ["high", "warn", "info"];
  function lineAt(text, pos) { let n = 1; for (let k = 0; k < pos; k++) if (text[k] === "\n") n++; return n; }

  // Every Learn page this tool links, for `npm run links`: they are built here, not written into the page.
  const links = () => [...new Set([...Object.values(POLICIES).map(p => LEARN + p[0]), ...Object.values(SRC).map(u => u.split("#")[0])])];

  return { parse, analyze, links, POLICIES, SCOPES, LIMIT, LEARN };
})();
