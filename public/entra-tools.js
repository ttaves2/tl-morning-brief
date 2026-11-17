// Microsoft Entra app registrations: redirect URIs, implicit grant, public client flows, credentials, identifier URIs and
// requested permissions. Sources, read 2026-11-17 on Microsoft Learn: "Security best practices for application properties"
// (updated 2026-10-02), "Redirect URI (reply URL) outline and restrictions" (2026-06-15), the Microsoft Graph app manifest
// reference (2026-09-25), the Microsoft Graph permissions reference (2026-11-07; IDs in graph-permissions.js) and the Azure AD
// Graph retirement timeline (2025-09-13). Reads a manifest in either format (Microsoft Graph, or the older Azure AD Graph one
// that Teams Toolkit's aad.manifest.json still uses), az ad app show / list output, or a Graph API response. Secret values are
// never shown.
window.EntraApps = (() => {
  const ENTRA = "https://learn.microsoft.com/en-us/entra/identity-platform";
  const SRC = {
    practices: `${ENTRA}/security-best-practices-for-app-registration`,
    credentials: `${ENTRA}/security-best-practices-for-app-registration#credentials-including-certificates-and-secrets`,
    redirects: `${ENTRA}/security-best-practices-for-app-registration#redirect-uris`,
    implicit: `${ENTRA}/security-best-practices-for-app-registration#implicit-flow-configuration`,
    idUri: `${ENTRA}/security-best-practices-for-app-registration#application-id-uri-also-known-as-identifier-uri`,
    tokenVersion: `${ENTRA}/security-best-practices-for-app-registration#access-token-version`,
    lock: `${ENTRA}/security-best-practices-for-app-registration#application-instance-property-lock`,
    permissions: `${ENTRA}/security-best-practices-for-app-registration#permissions`,
    schemes: `${ENTRA}/reply-url#supported-schemes`,
    localhost: `${ENTRA}/reply-url#localhost-exceptions`,
    wildcards: `${ENTRA}/reply-url#restrictions-on-wildcards-in-redirect-uris`,
    publicClient: `${ENTRA}/reference-microsoft-graph-app-manifest#isfallbackpublicclient-attribute`,
    graph: "https://learn.microsoft.com/en-us/graph/permissions-reference",
    aadGraph: "https://learn.microsoft.com/en-us/graph/migrate-azure-ad-graph-overview"
  };
  const GRAPH = "00000003-0000-0000-c000-000000000000", AAD_GRAPH = "00000002-0000-0000-c000-000000000000";
  const APIS = { [GRAPH]: "Microsoft Graph", [AAD_GRAPH]: "Azure AD Graph" };
  // Application permissions that change who holds which role, permission or sign-in method: an app holding one can grant
  // itself (or anyone) more. Each reason restates the permission's own description in the Graph permissions reference.
  const ESCALATE = {
    "RoleManagement.ReadWrite.Directory": "manages directory role membership, Global Administrator included",
    "RoleAssignmentSchedule.ReadWrite.Directory": "manages privileged role assignments",
    "RoleEligibilitySchedule.ReadWrite.Directory": "manages who is eligible for directory roles",
    "AppRoleAssignment.ReadWrite.All": "grants application permissions to any API, Microsoft Graph included, so it can grant itself any of them",
    "DelegatedPermissionGrant.ReadWrite.All": "grants delegated permissions to any API",
    "Application.ReadWrite.All": "creates and updates every app and service principal, so it can add a secret to a more privileged one",
    "Policy.ReadWrite.PermissionGrant": "changes the consent and permission grant policies",
    "Policy.ReadWrite.ConditionalAccess": "rewrites Conditional Access policies",
    "UserAuthenticationMethod.ReadWrite.All": "changes any user's sign-in methods",
    "Domain.ReadWrite.All": "adds, verifies and removes domains"
  };
  // Shared hosting and tunnel domains: a name released there can be registered again by someone else.
  const SHARED = /\.(azurewebsites\.net|azurestaticapps\.net|cloudapp\.net|cloudapp\.azure\.com|trafficmanager\.net|azureedge\.net|azurefd\.net|blob\.core\.windows\.net|web\.core\.windows\.net|azurecontainerapps\.io|herokuapp\.com|vercel\.app|netlify\.app|github\.io)$/i;
  const TUNNEL = /\.(ngrok\.io|ngrok-free\.app|ngrok\.app|loca\.lt|devtunnels\.ms|trycloudflare\.com)$/i;
  const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/i;
  const SOON = 30;

  const lc = s => String(s ?? "").toLowerCase();
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const get = (o, key) => { if (!isObj(o)) return undefined; const k = Object.keys(o).find(x => lc(x) === lc(key)); return k === undefined ? undefined : o[k]; };
  const arr = v => Array.isArray(v) ? v : [];
  // Teams Toolkit placeholders, the sample scripts' "{auto}", <your-app-name>, ARM expressions and values masked with "***" are filled in
  // elsewhere or hidden; this page cannot judge them.
  const unresolved = v => typeof v === "string" && (/\$\{|\*\*|<[^<>]+>/.test(v) || /^\s*\[(?!\[)/.test(v) || /^\{\w+\}$/.test(v.trim()));
  const bool = v => v === true || lc(v) === "true" ? true : v === false || lc(v) === "false" ? false : null;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const day = iso => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

  // A permission ID or (in Teams Toolkit manifests) a name → { name, type }.
  let byName;
  function permission(api, id, type) {
    const table = window.GRAPH_PERMISSIONS || {};
    if (api !== GRAPH) return { name: String(id), known: false };
    const hit = table[lc(id)];
    if (hit) return { name: hit.split("|")[0], known: true };
    if (!byName) { byName = {}; for (const [g, v] of Object.entries(table)) { const [n, t] = v.split("|"); byName[`${lc(n)}|${t}`] = g; } }
    const g = byName[`${lc(id)}|${type === "Role" ? "a" : "d"}`];
    return g ? { name: table[g].split("|")[0], known: true } : { name: String(id), known: false };
  }
  function apiId(v) {
    const s = lc(v);
    if (s === "microsoft graph") return GRAPH;
    if (s === "windows azure active directory" || s === "azure ad graph") return AAD_GRAPH;
    return s;
  }

  const APP_KEYS = ["requiredResourceAccess", "replyUrlsWithType", "replyUrls", "publicClient", "signInAudience", "passwordCredentials",
    "keyCredentials", "oauth2AllowImplicitFlow", "identifierUris", "isFallbackPublicClient", "allowPublicClient", "availableToOtherTenants"];
  const isApp = o => isObj(o) && (APP_KEYS.some(k => get(o, k) !== undefined) || ["web", "spa"].some(k => get(get(o, k), "redirectUris") !== undefined));
  function apps(doc) {
    const out = [], walk = v => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (isApp(v)) out.push(v);
      else if (isObj(v)) Object.values(v).forEach(walk);
    };
    walk(doc);
    return out;
  }

  function analyze(text, now = Date.now()) {
    let doc;
    text = String(text).replace(/^\uFEFF/, "");
    try { doc = JSON.parse(window.Jsonc ? Jsonc.strict(text) : text); }
    catch (e) { throw new Error(`Not JSON: ${e.message}. Paste the manifest or az ad app show output.`); }
    const list = apps(doc);
    if (!list.length) throw new Error("No app registration found. Paste the app's manifest (App registrations → Manifest) or az ad app show output.");
    const findings = [], rows = [], grants = [];
    const add = (level, where, text, url) => findings.push({ level, where, text, url });
    const names = new Map();
    list.forEach((app, i) => {
      let name = [get(app, "displayName"), get(app, "name"), get(app, "x-ms-name"), get(app, "uniqueName"), get(app, "appId")].find(v => typeof v === "string" && v && !unresolved(v)) || `app ${i + 1}`;
      if (names.has(name)) name = `${name} (${names.set(name, names.get(name) + 1).get(name)})`; else names.set(name, 1);
      // appId, never id: in both manifest formats "id" is the directory object ID, which no default identifier URI uses.
      const appId = lc(get(app, "appId"));
      const at = path => `${name} · ${path}`;

      // Redirect URIs, by platform. Microsoft Graph format, then the Azure AD Graph format's replyUrlsWithType / replyUrls.
      const uris = [];
      for (const [key, platform] of [["web", "Web"], ["spa", "SPA"], ["publicClient", "Public client"]])
        arr(get(get(app, key), "redirectUris")).forEach((u, k) => uris.push({ uri: u, platform, path: `${key}.redirectUris[${k}]` }));
      arr(get(app, "replyUrlsWithType")).forEach((r, k) => uris.push({ uri: get(r, "url"), platform: lc(get(r, "type")) === "spa" ? "SPA" : lc(get(r, "type")) === "installedclient" ? "Public client" : "Web", path: `replyUrlsWithType[${k}]` }));
      if (!get(app, "replyUrlsWithType")) arr(get(app, "replyUrls")).forEach((u, k) => uris.push({ uri: u, platform: "Web", path: `replyUrls[${k}]` }));
      const loopback = new Map();
      for (const r of uris) {
        if (typeof r.uri !== "string" || !r.uri) continue;
        const m = /^([a-z][a-z0-9+.-]*):(?:\/\/([^/?#]*))?([^?#]*)/i.exec(r.uri.trim());
        if (!m) continue;
        const scheme = lc(m[1]), authority = m[2] ?? "";
        const hostKnown = !unresolved(authority);
        if (unresolved(r.uri)) continue;
        if (r.uri.includes("*")) add("high", at(r.path), `Wildcard redirect URI ${r.uri}: sign-ins can be sent to any address that matches it. Register each address, or use one address and the state parameter.`, SRC.wildcards);
        if (scheme === "urn") add("warn", at(r.path), `URN redirect URI ${r.uri}. Learn's guidance is not to use URN redirect URIs; the out-of-band flow they served is not needed with MSAL.`, SRC.redirects);
        if (scheme !== "http" && scheme !== "https" || !hostKnown) continue;
        const hostname = authority.replace(/^[^@]*@/, "").replace(/:\d+$/, "");
        if (LOOPBACK.test(hostname)) {
          const k = `${scheme}|${lc(m[3])}`;
          loopback.set(k, [...(loopback.get(k) || []), r]);
          continue;
        }
        if (scheme === "http") add("high", at(r.path), `${r.uri} uses http. Codes and tokens for it travel unencrypted; Microsoft Entra accepts http only for localhost.`, SRC.schemes);
        if (TUNNEL.test(hostname)) add("warn", at(r.path), `${hostname} is a tunnel address. Whoever holds that name next receives these sign-ins: remove it when the tunnel is gone.`, SRC.redirects);
        else if (SHARED.test(hostname)) add("info", at(r.path), `${hostname} is on a shared hosting domain. If that app or site is deleted, someone else can claim the name and receive sign-ins: keep it, or remove the URI.`, SRC.redirects);
      }
      const loopbackCount = [...loopback.values()].reduce((n, v) => n + v.length, 0);
      if (loopbackCount) add("info", at("redirect URIs"), `${loopbackCount} localhost redirect URI${loopbackCount === 1 ? "" : "s"}. Learn suggests a separate app registration for development, so production does not accept them.`, SRC.localhost);
      for (const group of loopback.values()) if (group.length > 1)
        add("info", at(group[1].path), `${group.map(r => r.uri).join(" and ")} differ only by port, which Microsoft Entra ignores for localhost: it picks one of them. Use different paths.`, SRC.localhost);

      // Implicit grant.
      const implicit = get(get(app, "web"), "implicitGrantSettings");
      const accessImplicit = bool(get(implicit, "enableAccessTokenIssuance") ?? get(app, "oauth2AllowImplicitFlow"));
      const idImplicit = bool(get(implicit, "enableIdTokenIssuance") ?? get(app, "oauth2AllowIdTokenImplicitFlow"));
      const implicitPath = implicit ? "web.implicitGrantSettings" : "oauth2AllowImplicitFlow";
      if (accessImplicit) add("warn", at(implicitPath), "Access tokens are issued by the implicit flow, in the URL. Use the authorization code flow with PKCE and turn this off.", SRC.implicit);
      if (idImplicit) add("info", at(implicit ? "web.implicitGrantSettings" : "oauth2AllowIdTokenImplicitFlow"), "ID tokens are issued by the implicit flow. Needed only for the hybrid flow; with MSAL and the code flow, turn it off.", SRC.implicit);

      // Credentials.
      const secrets = arr(get(app, "passwordCredentials")), certs = arr(get(app, "keyCredentials"));
      const fallback = bool(get(app, "isFallbackPublicClient") ?? get(app, "allowPublicClient"));
      if (fallback) add(secrets.length || certs.length ? "warn" : "info", at(get(app, "isFallbackPublicClient") !== undefined ? "isFallbackPublicClient" : "allowPublicClient"),
        secrets.length || certs.length ? "Public client flows are on and the app has credentials. A public client (desktop, mobile, device code) should have none; if this app is confidential, turn public client flows off."
          : "Public client flows are on: device code and password (ROPC) sign-ins are accepted without a client secret. Turn it off unless the app is a desktop, mobile or CLI client.", SRC.publicClient);
      let soonest = null;
      const creds = [...secrets.map((c, k) => ({ c, kind: "secret", path: `passwordCredentials[${k}]` })), ...certs.map((c, k) => ({ c, kind: "certificate", path: `keyCredentials[${k}]` }))];
      for (const { c, kind, path } of creds) {
        const value = get(c, "secretText") ?? (kind === "secret" ? get(c, "value") : undefined);
        if (typeof value === "string" && value.trim() && !unresolved(value))
          add("high", at(path), `This paste contains the secret's value${get(c, "hint") ? ` (starts ${get(c, "hint")})` : ""}. Treat it as leaked: add a new credential, switch the app over, then delete this one.`, SRC.credentials);
        const end = get(c, "endDateTime") ?? get(c, "endDate");
        if (typeof end !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(end) || isNaN(Date.parse(end))) continue;
        const label = `${kind}${get(c, "displayName") ? ` "${get(c, "displayName")}"` : ""}`;
        const days = Deadlines.daysLeft(end.slice(0, 10), now);
        if (Date.parse(end) <= now) add("info", at(path), `The ${label} expired on ${day(end)}. Delete it: an expired credential only adds to what has to be reviewed.`, SRC.credentials);
        else {
          if (days <= SOON) add("warn", at(path), `The ${label} expires ${days > 0 ? `on ${day(end)}, in ${days} day${days === 1 ? "" : "s"}` : "today"}. Add its replacement and switch over before then.`, SRC.credentials);
          if (!soonest || end < soonest) soonest = end;
        }
      }
      if (secrets.length) add("info", at("passwordCredentials"), `${secrets.length} client secret${secrets.length === 1 ? "" : "s"}. Learn's order of preference is a managed identity, then a federated credential (GitHub Actions, for example), then a certificate; it says not to use secrets.`, SRC.credentials);

      // Who can sign in.
      const audience = get(app, "signInAudience") ?? (bool(get(app, "availableToOtherTenants")) ? "AzureADMultipleOrgs" : undefined);
      if (/^AzureADMultipleOrgs$|^AzureADandPersonalMicrosoftAccount$/i.test(String(audience ?? "")))
        add("info", at(get(app, "signInAudience") !== undefined ? "signInAudience" : "availableToOtherTenants"), `Multitenant (${audience}): any organization${/personal/i.test(audience) ? " and any personal Microsoft account" : ""} can sign in. Check the tenant (tid) in your code if only some should, and set app instance lock so other tenants cannot add credentials to their copy.`, SRC.lock);

      // Identifier URIs and the access token version they call for.
      const idUris = arr(get(app, "identifierUris")).filter(u => typeof u === "string");
      const version = get(get(app, "api"), "requestedAccessTokenVersion") ?? get(app, "accessTokenAcceptedVersion");
      let custom = false;
      idUris.forEach((u, k) => {
        if (unresolved(u)) return;
        if (u.includes("*")) add("high", at(`identifierUris[${k}]`), `Wildcard identifier URI ${u}. Learn says not to use wildcards.`, SRC.idUri);
        if (u.endsWith("/")) add("warn", at(`identifierUris[${k}]`), `${u} ends with "/", which an application ID URI must not.`, SRC.idUri);
        if (/^http:/i.test(u)) add("warn", at(`identifierUris[${k}]`), `${u} uses http; use api:// or https://.`, SRC.idUri);
        if (appId && !new RegExp(`^api://([0-9a-f-]{36}/)?${appId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i").test(u)) custom = true;
      });
      if (custom && (version === null || version === undefined || String(version) === "1"))
        add("warn", at(get(app, "api") ? "api.requestedAccessTokenVersion" : "accessTokenAcceptedVersion"), `A custom identifier URI with v1.0 access tokens. Learn recommends v2.0 tokens (requestedAccessTokenVersion 2) for such apps, then accepting only the app ID as the audience.`, SRC.tokenVersion);

      // Requested permissions.
      let application = 0, delegated = 0;
      const routine = [];
      arr(get(app, "requiredResourceAccess")).forEach((res, k) => {
        const rawApi = get(res, "resourceAppId");
        if (unresolved(rawApi)) return;
        const api = apiId(rawApi), apiName = APIS[api] || String(rawApi);
        if (api === AAD_GRAPH) add("warn", at(`requiredResourceAccess[${k}]`), "Azure AD Graph permissions: Azure AD Graph was fully retired on 31 August 2025. Request the Microsoft Graph equivalents.", SRC.aadGraph);
        arr(get(res, "resourceAccess")).forEach(p => {
          if (unresolved(get(p, "id"))) return;
          const type = lc(get(p, "type")) === "role" ? "Role" : "Scope", perm = permission(api, get(p, "id"), type);
          grants.push({ app: name, api: apiName, permission: perm.name, type: type === "Role" ? "Application" : "Delegated" });
          if (type === "Role") application++; else delegated++;
          if (api !== GRAPH) return;
          if (!perm.known) { add("info", at(`requiredResourceAccess[${k}]`), `Microsoft Graph permission ${perm.name} is not in the permissions reference copied on 7 November 2026: check the ID.`, SRC.graph); return; }
          if (type === "Scope") { if (ESCALATE[perm.name]) add("info", at(`requiredResourceAccess[${k}]`), `Delegated ${perm.name}: when an administrator signs in, the app ${ESCALATE[perm.name]}.`, SRC.permissions); return; }
          if (ESCALATE[perm.name]) add("high", at(`requiredResourceAccess[${k}]`), `Application permission ${perm.name}: without a signed-in user, the app ${ESCALATE[perm.name]}. Whoever holds this app's credential can make themselves an administrator.`, SRC.permissions);
          else if (/ReadWrite|FullControl|^Mail\.Send$/.test(perm.name) && !/\.OwnedBy$/.test(perm.name)) add("warn", at(`requiredResourceAccess[${k}]`), `Application permission ${perm.name}: changes data across the whole tenant without a signed-in user. Use the delegated permission, or a narrower one such as Sites.Selected, if it will do.`, SRC.permissions);
          else routine.push(perm.name);
        });
      });
      if (routine.length) add("info", at("requiredResourceAccess"), `Application permissions (no signed-in user): ${routine.join(", ")}. Learn prefers delegated access whenever possible.`, SRC.permissions);

      rows.push({
        app: name,
        audience: unresolved(audience) ? "set at deployment" : audience || (get(app, "signInAudience") === undefined ? "not set" : String(audience)),
        redirects: uris.length ? Object.entries(uris.reduce((o, r) => (o[r.platform] = (o[r.platform] || 0) + 1, o), {})).map(([p, n]) => `${n} ${p}`).join(", ") : "none",
        credentials: creds.length ? `${secrets.length} secret${secrets.length === 1 ? "" : "s"}, ${certs.length} cert${certs.length === 1 ? "" : "s"}${soonest ? `; next expires ${day(soonest)}` : ""}` : "none",
        permissions: `${application} application, ${delegated} delegated`
      });
    });
    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level]);
    return { rows, grants, findings };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, ESCALATE, permission };
})();
