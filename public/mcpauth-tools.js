// MCP authorization discovery: an MCP server's 401 challenge, its OAuth Protected Resource Metadata and its authorization server's
// metadata, checked against the MCP specification 2026-07-28 (modelcontextprotocol/modelcontextprotocol 0b22bfe: authorization,
// authorization server discovery, client registration, security considerations) and RFC 9728 (§1.2 resource identifiers, §2
// parameters, §3.1 well-known URLs, §3.3 validation, §5.1 resource_metadata). Nothing is fetched: the page shows which URLs a
// client would request, in the order the specification gives, and checks what is pasted.
window.McpAuthCheck = (() => {
  const SPEC = "https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization";
  const SRC = {
    auth: SPEC,
    discovery: `${SPEC}/authorization-server-discovery`,
    registration: `${SPEC}/client-registration`,
    security: `${SPEC}/security-considerations`,
    rfc9728: "https://datatracker.ietf.org/doc/html/rfc9728",
    rfc9728v: "https://datatracker.ietf.org/doc/html/rfc9728#section-3.3"
  };
  const lc = s => String(s ?? "").toLowerCase();
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const local = u => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
  const parseUrl = s => { try { return new URL(String(s)); } catch { return null; } };

  // WWW-Authenticate: the first challenge's scheme and auth-params (quoted or token values).
  function parseChallenge(text) {
    const s = String(text || "").trim().replace(/^www-authenticate\s*:\s*/i, "");
    if (!s) return null;
    const m = /^([A-Za-z][\w-]*)\s*(.*)$/s.exec(s);
    if (!m) return null;
    const params = {};
    for (const p of m[2].matchAll(/([\w-]+)\s*=\s*("(?:[^"\\]|\\.)*"|[^\s,]+)/g)) {
      const v = p[2].startsWith('"') ? p[2].slice(1, -1).replace(/\\(.)/g, "$1") : p[2];
      if (!(lc(p[1]) in params)) params[lc(p[1])] = v;
    }
    return { scheme: m[1], params };
  }
  // RFC 9728 §3.1: insert /.well-known/oauth-protected-resource between host and path (path first, then the root, per MCP).
  function prmUrls(endpoint) {
    const u = parseUrl(endpoint);
    if (!u) return [];
    const path = u.pathname.replace(/\/$/, "") + u.search;
    return path ? [`${u.origin}/.well-known/oauth-protected-resource${path}`, `${u.origin}/.well-known/oauth-protected-resource`] : [`${u.origin}/.well-known/oauth-protected-resource`];
  }
  // MCP authorization server discovery order (RFC 8414 path insertion, then OpenID Connect).
  function asUrls(issuer) {
    const u = parseUrl(issuer);
    if (!u) return [];
    const path = u.pathname.replace(/\/$/, "");
    return path ? [`${u.origin}/.well-known/oauth-authorization-server${path}`, `${u.origin}/.well-known/openid-configuration${path}`, `${u.origin}${path}/.well-known/openid-configuration`]
      : [`${u.origin}/.well-known/oauth-authorization-server`, `${u.origin}/.well-known/openid-configuration`];
  }
  const parseJson = (text, name) => {
    const s = String(text || "").trim().replace(/^﻿/, "");
    if (!s) return null;
    let v;
    try { v = JSON.parse(s); } catch (e) { throw new Error(`${name}: not valid JSON (${e.message}).`); }
    if (!isObj(v)) throw new Error(`${name}: a metadata document is a JSON object.`);
    return v;
  };

  function analyze({ endpoint = "", header = "", prm: prmText = "", as: asText = "" } = {}) {
    if (![endpoint, header, prmText, asText].some(s => String(s).trim())) throw new Error("Enter the MCP server URL, or paste its 401 header or a metadata document.");
    const findings = [];
    const add = (level, where, text, url) => findings.push({ level, where, text, url });
    const prm = parseJson(prmText, "Protected resource metadata"), as = parseJson(asText, "Authorization server metadata");
    if (prm && ("issuer" in prm) && !("resource" in prm)) throw new Error("The protected resource box holds authorization server metadata (it has issuer, not resource).");
    if (as && ("resource" in as) && !("issuer" in as)) throw new Error("The authorization server box holds protected resource metadata (it has resource, not issuer).");

    // The MCP endpoint the client calls.
    const ep = String(endpoint).trim() ? parseUrl(String(endpoint).trim()) : null;
    if (String(endpoint).trim() && !ep) throw new Error(`"${String(endpoint).trim()}" is not an absolute URL; the MCP server URL starts with https://.`);
    if (ep && ep.protocol !== "https:" && !local(ep)) add("high", "MCP server URL", "The MCP server URL is not https: a resource identifier uses the https scheme (RFC 9728 §1.2), and tokens would cross the network in clear.", SRC.rfc9728);
    if (ep && ep.hash) add("high", "MCP server URL", "The MCP server URL has a fragment: a canonical server URI must not.", `${SPEC}#canonical-server-uri`);

    // The 401 challenge.
    const ch = parseChallenge(header);
    if (String(header).trim() && !ch) throw new Error("The WWW-Authenticate value could not be read: it starts with a scheme such as Bearer, then name=value pairs.");
    let viaHeader = false;
    if (ch) {
      const rm = ch.params.resource_metadata;
      if (lc(ch.scheme) !== "bearer" && lc(ch.scheme) !== "dpop") add("warn", "WWW-Authenticate", `The challenge's scheme is ${ch.scheme}; MCP access tokens are Bearer tokens (OAuth 2.1).`, SPEC);
      if (!rm) add("info", "WWW-Authenticate", "No resource_metadata parameter: clients fall back to probing the well-known URLs below, so the protected resource metadata must be at one of them.", SRC.discovery);
      else {
        viaHeader = true;
        const u = parseUrl(rm);
        if (!u) add("high", "resource_metadata", `"${rm}" is not an absolute URL.`, SRC.rfc9728);
        else if (u.protocol !== "https:" && !local(u)) add("high", "resource_metadata", "resource_metadata is not an https URL.", SRC.security);
        else if (ep && u.origin !== ep.origin) add("info", "resource_metadata", `resource_metadata points to another origin (${u.origin}). That is allowed, but the document there must still name this server as its resource.`, SRC.rfc9728v);
      }
      if (!ch.params.scope) add("info", "WWW-Authenticate", "No scope parameter: MCP servers SHOULD say which scopes this request needs, so clients ask for no more than that.", `${SPEC}#scope-selection-strategy`);
      else if (ch.params.scope.split(/\s+/).includes("offline_access")) add("warn", "WWW-Authenticate scope", "The challenge asks for offline_access. MCP servers SHOULD NOT: refresh tokens are the client's business, not a resource requirement.", `${SPEC}#refresh-tokens`);
    }

    // Protected Resource Metadata.
    const issuers = [];
    if (prm) {
      const r = prm.resource;
      if (typeof r !== "string" || !r) add("high", "resource", "resource is missing: RFC 9728 makes it REQUIRED, and clients check it against the server they called.", SRC.rfc9728);
      else {
        const u = parseUrl(r);
        if (!u) add("high", "resource", `"${r}" is not an absolute URL.`, SRC.rfc9728);
        else {
          if (u.protocol !== "https:" && !local(u)) add("high", "resource", "resource is not https: a resource identifier uses the https scheme (RFC 9728 §1.2).", SRC.rfc9728);
          if (u.hash) add("high", "resource", "resource has a fragment, which a resource identifier must not have.", SRC.rfc9728);
          if (/^[a-z]+:\/\/[^/]*[A-Z]/.test(r) || /^[A-Z]/.test(r)) add("info", "resource", "resource has upper-case letters in the scheme or host; the canonical form is lower case.", `${SPEC}#canonical-server-uri`);
          if (ep) {
            // RFC 9728 §3.3 compares the strings themselves: no normalisation.
            if (r !== String(endpoint).trim()) {
              const rootOnly = u.origin === ep.origin && (u.pathname === "/" || u.pathname === "") && ep.pathname.replace(/\/$/, "") !== "";
              const slashOnly = r.replace(/\/$/, "") === String(endpoint).trim().replace(/\/$/, "");
              if (viaHeader) add("warn", "resource", `resource is ${r} but the client called ${String(endpoint).trim()}. For metadata found through resource_metadata, RFC 9728 §3.3 says the resource "MUST be identical to the URL that the client used to make the request" or the data "MUST NOT be used", so strict clients stop here.${slashOnly ? " The difference is only the trailing slash." : rootOnly ? " Name the endpoint itself as the resource, or point resource_metadata at a document that does." : ""}`, SRC.rfc9728v);
              else if (rootOnly) add("info", "resource", `resource is the host root (${r}) while the server is at ${ep.pathname}. That validates only for a client that fell back to the root well-known URL; a document at the path URL must name ${ep.origin}${ep.pathname.replace(/\/$/, "")}.`, SRC.rfc9728v);
              else add("warn", "resource", `resource is ${r}, which is not the MCP server URL ${String(endpoint).trim()}${slashOnly ? " (only the trailing slash differs)" : ""}. RFC 9728 §3.3: a client that requested this document for that server MUST NOT use it.`, SRC.rfc9728v);
            }
          }
          if (r.endsWith("/") && u.pathname === "/") add("info", "resource", "resource ends with a slash after the host. MCP implementations SHOULD use the form without it, and an exact-match client calling the URL without the slash rejects it.", `${SPEC}#canonical-server-uri`);
        }
      }
      const servers = prm.authorization_servers;
      if (!Array.isArray(servers) || !servers.length) add("high", "authorization_servers", "authorization_servers is missing or empty. The MCP specification requires at least one: it is how clients find where to get a token.", SRC.discovery);
      else for (const s of servers) {
        const u = parseUrl(s);
        if (!u) add("high", "authorization_servers", `"${s}" is not an absolute URL.`, SRC.discovery);
        else { issuers.push(String(s)); if (u.protocol !== "https:" && !local(u)) add("high", "authorization_servers", `${s} is not https: all authorization server endpoints MUST be served over HTTPS.`, SRC.security); }
      }
      if (Array.isArray(prm.bearer_methods_supported) && prm.bearer_methods_supported.includes("query")) add("high", "bearer_methods_supported", "bearer_methods_supported includes query, but access tokens MUST NOT be sent in the URI query string to an MCP server.", `${SPEC}#token-requirements`);
      if (!Array.isArray(prm.scopes_supported)) add("info", "scopes_supported", "No scopes_supported (RECOMMENDED by RFC 9728). Without it or a scope in the 401, clients fall back to whatever the authorization server offers.", `${SPEC}#scope-selection-strategy`);
      else if (prm.scopes_supported.includes("offline_access")) add("warn", "scopes_supported", "scopes_supported lists offline_access. MCP servers SHOULD NOT: refresh tokens are not a resource requirement.", `${SPEC}#refresh-tokens`);
    }

    // Authorization server metadata.
    if (as) {
      const iss = as.issuer;
      if (typeof iss !== "string" || !iss) add("high", "issuer", "issuer is missing: clients compare it with the authorization server they started from and reject the document without it.", SRC.discovery);
      else {
        if (prm && issuers.length && !issuers.includes(iss)) add("high", "issuer", `issuer ${iss} is not identical to any entry in authorization_servers (${issuers.join(", ")}). Clients MUST check that it is identical to the issuer they built the metadata URL from, so they reject this document${issuers.some(x => x.replace(/\/$/, "") === iss.replace(/\/$/, "")) ? " (the difference is a trailing slash)" : ""}.`, SRC.discovery);
        const u = parseUrl(iss);
        if (u && u.protocol !== "https:" && !local(u)) add("high", "issuer", "issuer is not https.", SRC.security);
      }
      for (const k of ["authorization_endpoint", "token_endpoint", "registration_endpoint", "jwks_uri", "revocation_endpoint", "introspection_endpoint", "userinfo_endpoint"]) {
        if (typeof as[k] !== "string") continue;
        const u = parseUrl(as[k]);
        if (!u || (u.protocol !== "https:" && !local(u))) add("high", k, `${k} (${as[k]}) is not an https URL: all authorization server endpoints MUST be served over HTTPS.`, SRC.security);
      }
      for (const k of ["authorization_endpoint", "token_endpoint"]) if (typeof as[k] !== "string") add("warn", k, `${k} is missing: the authorization code flow needs it.`, SRC.discovery);
      const pkce = as.code_challenge_methods_supported;
      const oidc = "subject_types_supported" in as || "id_token_signing_alg_values_supported" in as;
      if (!Array.isArray(pkce)) add("high", "code_challenge_methods_supported", `code_challenge_methods_supported is missing, so MCP clients cannot confirm PKCE support and MUST refuse to proceed.${oidc ? " This looks like OpenID Connect discovery, which must include it for MCP compatibility." : ""}`, SRC.security);
      else if (!pkce.includes("S256")) add("high", "code_challenge_methods_supported", `code_challenge_methods_supported is ${JSON.stringify(pkce)} without S256, which MCP clients MUST use when they can.`, SRC.security);
      else if (pkce.includes("plain")) add("info", "code_challenge_methods_supported", "plain is offered next to S256. MCP clients still MUST use S256; offering plain adds nothing for them.", SRC.security);
      if (Array.isArray(as.response_types_supported) && !as.response_types_supported.includes("code")) add("warn", "response_types_supported", "response_types_supported does not include code: MCP authorization is the OAuth 2.1 authorization code flow.", SPEC);
      const old = (as.grant_types_supported || []).filter(g => g === "implicit" || g === "password");
      if (old.length) add("warn", "grant_types_supported", `grant_types_supported includes ${old.join(" and ")}, which OAuth 2.1 removes. MCP authorization servers MUST implement OAuth 2.1.`, SRC.security);
      const cimd = as.client_id_metadata_document_supported === true, dcr = typeof as.registration_endpoint === "string";
      if (!cimd && !dcr) add("warn", "client registration", "Neither client_id_metadata_document_supported nor a registration_endpoint: a client can only use a client ID registered in advance, so most MCP clients cannot connect on their own.", SRC.registration);
      else if (!cimd) add("info", "client registration", "Only Dynamic Client Registration (registration_endpoint). It is deprecated in the 2026-07-28 revision; authorization servers SHOULD support Client ID Metadata Documents (client_id_metadata_document_supported: true).", SRC.registration);
      if (as.authorization_response_iss_parameter_supported !== true) add("info", "authorization_response_iss_parameter_supported", "The authorization server does not advertise the iss parameter in authorization responses (RFC 9207). MCP says it SHOULD, and a future revision is expected to make it MUST.", `${SPEC}#authorization-response-validation`);
      if (prm && typeof prm.resource === "string" && Array.isArray(as.protected_resources) && !as.protected_resources.includes(prm.resource)) add("warn", "protected_resources", `protected_resources does not list ${prm.resource}, while the resource names this authorization server. RFC 9728 §4: when both lists are used they should agree.`, SRC.rfc9728);
    }

    // What a client requests, in the specification's order.
    const steps = [];
    if (ch?.params.resource_metadata) steps.push({ what: "Protected resource metadata (from the 401's resource_metadata)", urls: [ch.params.resource_metadata] });
    else if (ep) steps.push({ what: "Protected resource metadata (no resource_metadata in a 401: well-known URLs, path first)", urls: prmUrls(ep.href) });
    for (const i of issuers.length ? issuers : as?.issuer ? [as.issuer] : []) steps.push({ what: `Authorization server metadata for ${i} (first that answers)`, urls: asUrls(i) });
    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => rank[a.level] - rank[b.level]);
    return { findings, steps, issuers, challenge: ch };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, parseChallenge, prmUrls, asUrls };
})();
