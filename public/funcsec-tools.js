// Azure Functions (and App Service) site security settings. Sources, read 2026-11-14 in MicrosoftDocs/azure-docs (2acd0be):
// azure-functions/security-concepts.md (require HTTPS and the latest TLS, function access keys, /admin endpoints, CORS wildcards,
// secrets in app settings vs Key Vault and identities, remote debugging, FTP, the scm endpoint, access restrictions),
// app-service/overview-tls.md (TLS 1.0/1.1 "no longer considered secure", 1.2 default), app-service/deploy-ftp.md (ftpsState),
// app-service/configure-basic-auth-disable.md (basicPublishingCredentialsPolicies), azure-functions/functions-app-settings.md
// (AzureWebJobsStorage, identity-based storage, functionsRuntimeAdminIsolationEnabled, WEBSITE_RUN_FROM_PACKAGE_BLOB_MI_RESOURCE_ID)
// and azure-functions/functions-versions.md (2.x and 3.x out of support). Reads an ARM template, an ARM resource, az functionapp /
// webapp show or config show output, or an app settings list. Secret values are never shown.
window.FuncSecurity = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/azure";
  const SRC = {
    security: `${LEARN}/azure-functions/security-concepts`,
    https: `${LEARN}/azure-functions/security-concepts#require-https`,
    tls: `${LEARN}/app-service/overview-tls`,
    ftp: `${LEARN}/app-service/deploy-ftp`,
    basic: `${LEARN}/app-service/configure-basic-auth-disable`,
    admin: `${LEARN}/azure-functions/security-concepts#disable-administrative-endpoints`,
    cors: `${LEARN}/azure-functions/security-concepts#restrict-cors-access`,
    debug: `${LEARN}/azure-functions/security-concepts#disable-remote-debugging`,
    secrets: `${LEARN}/azure-functions/security-concepts#managing-secrets`,
    restrictions: `${LEARN}/azure-functions/security-concepts#set-access-restrictions`,
    scm: `${LEARN}/azure-functions/security-concepts#secure-the-scm-endpoint`,
    settings: `${LEARN}/azure-functions/functions-app-settings`,
    versions: `${LEARN}/azure-functions/functions-versions`
  };
  const lc = s => String(s ?? "").toLowerCase();
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const get = (o, key) => { if (!isObj(o)) return undefined; const k = Object.keys(o).find(x => lc(x) === lc(key)); return k === undefined ? undefined : o[k]; };
  // An ARM expression ("[parameters('x')]") is not a value this page can judge.
  const expr = v => typeof v === "string" && /^\s*\[(?!\[)/.test(v);
  // true/false as booleans or the strings ARM also accepts; anything else is not judged (null).
  const bool = v => v === true || lc(v) === "true" ? true : v === false || lc(v) === "false" ? false : null;
  const SECRET = /(AccountKey|SharedAccessKey|SharedAccessSignature|Password|Pwd|ClientSecret)\s*=|[?&]sig=/i;

  // Normalise any accepted input to a list of sites: { name, props, config, settings[], policies{}, kind }.
  function sites(doc) {
    const out = [];
    const fromResource = (r, children = []) => {
      const props = get(r, "properties") || {};
      const site = { name: String(get(r, "name") ?? "site"), kind: lc(get(r, "kind")), props, config: { ...(get(props, "siteConfig") || {}) }, settings: [], policies: {}, identity: get(r, "identity") };
      const settingsArr = get(site.config, "appSettings");
      if (Array.isArray(settingsArr)) site.settings.push(...settingsArr.map(s => ({ name: String(get(s, "name") ?? ""), value: get(s, "value") })));
      for (const c of [...children, ...(get(r, "resources") || [])]) {
        const t = lc(get(c, "type")), n = lc(String(get(c, "name") ?? "").split("/").pop());
        const cp = get(c, "properties") || {};
        if (/(^|\/)config$/.test(t) && (n === "web" || n.endsWith("web"))) Object.assign(site.config, cp);
        else if (/(^|\/)config$/.test(t) && n.endsWith("appsettings")) for (const [k, v] of Object.entries(cp)) site.settings.push({ name: k, value: v });
        else if (/basicpublishingcredentialspolicies$/.test(t)) site.policies[n.endsWith("ftp") ? "ftp" : n.endsWith("scm") ? "scm" : n] = get(cp, "allow");
      }
      return site;
    };
    if (Array.isArray(doc)) {
      if (doc.every(x => isObj(x) && "name" in x && "value" in x)) return [{ name: "app settings", kind: "", props: {}, config: {}, settings: doc.map(s => ({ name: String(s.name), value: s.value })), policies: {}, onlySettings: true }];
      throw new Error("A JSON array here should be app settings ([{ \"name\": …, \"value\": … }]), as az functionapp config appsettings list prints them.");
    }
    if (!isObj(doc)) throw new Error("Paste a JSON object: an ARM template, a resource, or az functionapp show output.");
    // Templates list resources as an array, or (languageVersion 2.0, as Bicep compiles) as an object keyed by symbolic name;
    // nested deployments carry their own template.
    const asList = v => Array.isArray(v) ? v : isObj(v) ? Object.values(v) : null;
    const resources = asList(get(doc, "resources"));
    if (resources) {
      const flat = []; (function walk(list) { for (const r of list || []) { if (!isObj(r)) continue; flat.push(r); walk(asList(get(r, "resources"))); walk(asList(get(get(get(r, "properties"), "template"), "resources"))); } })(resources);
      const siteRes = flat.filter(r => lc(get(r, "type")) === "microsoft.web/sites");
      for (const r of siteRes) {
        const nm = lc(String(get(r, "name")));
        const children = flat.filter(c => lc(get(c, "type")).startsWith("microsoft.web/sites/") && (lc(String(get(c, "name"))).startsWith(nm + "/") || (Array.isArray(get(c, "dependsOn")) && get(c, "dependsOn").some(d => lc(d).includes(nm.replace(/^\[|\]$/g, ""))))));
        out.push(fromResource(r, children));
      }
      if (!out.length) throw new Error("The template has no Microsoft.Web/sites resource.");
      return out;
    }
    if (lc(get(doc, "type")) === "microsoft.web/sites" || get(doc, "properties") && (get(get(doc, "properties"), "siteConfig") || "httpsOnly" in (get(doc, "properties") || {}))) return [fromResource(doc)];
    if ("httpsOnly" in doc || get(doc, "defaultHostName") || get(doc, "siteConfig")) return [fromResource({ name: get(doc, "name"), kind: get(doc, "kind"), identity: get(doc, "identity"), properties: doc })];
    if ("minTlsVersion" in doc || "ftpsState" in doc || "remoteDebuggingEnabled" in doc) return [{ name: String(get(doc, "name") ?? "web"), kind: "", props: {}, config: doc, settings: [], policies: {}, onlyConfig: true }];
    throw new Error("This JSON has no Microsoft.Web/sites resource, site properties or site config.");
  }

  function analyze(text) {
    const src = String(text || "").replace(/^﻿/, "").trim();
    if (!src) throw new Error("Paste an ARM template, az functionapp show output, or an app settings list.");
    if (src.length > 3000000) throw new Error("Keep it under 3 MB.");
    let doc;
    try { doc = JSON.parse(window.Jsonc.strict(src)); } catch (e) { throw new Error(`Not valid JSON: ${e.message}. Bicep is not read; run az bicep build first.`); }
    const findings = [], rows = [];
    for (const s of sites(doc)) {
      const add = (level, where, msg, url) => findings.push({ level, where: `${s.name} · ${where}`, text: msg, url });
      const P = k => get(s.props, k), C = k => get(s.config, k);
      // Some real templates write the TLS version as a JSON number (1.2), and 1.0 parses to 1 (code review, 2026-11-14).
      const tls = k => { const v = C(k); return typeof v === "number" ? v.toFixed(1) : v; };
      const full = !s.onlySettings && !s.onlyConfig;
      const fn = s.kind.includes("functionapp") || s.settings.some(x => lc(x.name) === "functions_extension_version");
      // Transport.
      const https = P("httpsOnly");
      if (full && (https === undefined || bool(https) === false)) add("high", "httpsOnly", `httpsOnly is ${https === undefined ? "not set (false)" : "false"}: clients can connect over plain HTTP. Microsoft: "By default, clients can connect to function endpoints by using either HTTP or HTTPS. Redirect HTTP to HTTPS".`, SRC.https);
      for (const k of ["minTlsVersion", "scmMinTlsVersion"]) {
        const v = tls(k);
        if (v !== undefined && !expr(v) && ["1.0", "1.1"].includes(String(v))) add("high", k, `${k} is ${v}. TLS 1.0 and 1.1 "are legacy protocols and are no longer considered secure"; 1.2 is the default and 1.3 is supported.`, SRC.tls);
      }
      const ftps = C("ftpsState");
      if (!s.onlySettings) {
        if (lc(ftps) === "allallowed") add("high", "ftpsState", "ftpsState is AllAllowed: plain FTP is accepted, so deployment credentials and code cross the network unencrypted. Set Disabled (or FtpsOnly if you really deploy with FTP).", SRC.ftp);
        else if (ftps === undefined && full) add("warn", "ftpsState", "ftpsState is not set. Microsoft: \"By default, each function app has an FTP endpoint enabled\" and \"When you're not using FTP, keep it disabled.\"", SRC.security);
      }
      // Deployment credentials, debugging, admin endpoints.
      for (const p of ["ftp", "scm"]) {
        if (!(p in s.policies)) continue;
        if (bool(s.policies[p]) === true) add("warn", `basicPublishingCredentialsPolicies/${p}`, `Basic authentication with deployment credentials is allowed for ${p === "ftp" ? "FTP" : "SCM (Web Deploy, local Git, Kudu)"}. Microsoft Entra tokens "have a limited usable lifetime" and can come from a managed identity; set allow to false.`, SRC.basic);
      }
      if (full && !("ftp" in s.policies) && !("scm" in s.policies) && get(doc, "resources") !== undefined) add("info", "basicPublishingCredentialsPolicies", "The template does not set basicPublishingCredentialsPolicies, so basic-auth publishing stays as the platform default. Add ftp and scm policies with allow: false to deploy only with Entra credentials.", SRC.basic);
      if (bool(C("remoteDebuggingEnabled")) === true) add("warn", "remoteDebuggingEnabled", "Remote debugging is on. Microsoft: keep it disabled \"except when you're actively debugging your functions\".", SRC.debug);
      if (fn && full && bool(P("functionsRuntimeAdminIsolationEnabled")) !== true && bool(C("functionsRuntimeAdminIsolationEnabled")) !== true && !expr(P("functionsRuntimeAdminIsolationEnabled"))) add("info", "functionsRuntimeAdminIsolationEnabled", "The /admin endpoints are reachable by anyone holding the master key. Setting functionsRuntimeAdminIsolationEnabled to true closes them (ARM, with Azure RBAC, still works). It can't be set on Linux Consumption.", SRC.admin);
      // CORS.
      const cors = C("cors");
      const origins = get(cors, "allowedOrigins");
      if (Array.isArray(origins) && origins.includes("*")) add("warn", "cors.allowedOrigins", `CORS allows "*". Microsoft: a wildcard "defeats the purpose of CORS"; add one entry per web app domain that calls the endpoints.${bool(get(cors, "supportCredentials")) === true ? " supportCredentials is true as well." : ""}`, SRC.cors);
      // Network.
      const pna = P("publicNetworkAccess"), rules = C("ipSecurityRestrictions"), scmRules = C("scmIpSecurityRestrictions"), scmMain = C("scmIpSecurityRestrictionsUseMain");
      const allows = Array.isArray(rules) && rules.some(r => lc(get(r, "action")) === "allow" && lc(get(r, "ipAddress")) !== "any");
      if (full && lc(pna) !== "disabled" && !allows && !expr(pna)) add("info", "access restrictions", "No access restrictions: \"If you don't define any rules, your app accepts traffic from any address.\" Fine for a public API; otherwise restrict it or put it behind API Management or a private endpoint.", SRC.restrictions);
      if (allows && bool(scmMain) !== true && !(Array.isArray(scmRules) && scmRules.some(r => lc(get(r, "action")) === "allow" && lc(get(r, "ipAddress")) !== "any")))
        add("warn", "scmIpSecurityRestrictions", "The main site has allow rules but the scm (Kudu) site has none and scmIpSecurityRestrictionsUseMain is not true, so the deployment endpoint is open to any address.", SRC.scm);
      // Identity.
      if (full && lc(get(s.identity, "type") ?? "none") === "none") add("info", "identity", "No managed identity: connections need secrets in app settings. Microsoft: \"Use managed identities instead of secrets for connections from some triggers and bindings.\"", SRC.security);
      // App settings (values never shown).
      const setting = n => s.settings.find(x => lc(x.name) === lc(n));
      const ver = setting("FUNCTIONS_EXTENSION_VERSION");
      if (ver && /^~?[123]$/.test(String(ver.value).trim())) add("high", "FUNCTIONS_EXTENSION_VERSION", `FUNCTIONS_EXTENSION_VERSION is ${ver.value}: ${String(ver.value).includes("1") ? "runtime 1.x is retired" : "2.x and 3.x \"reached end of extended support on December 13, 2022\""}. Move to ~4.`, SRC.versions);
      const wr = setting("FUNCTIONS_WORKER_RUNTIME");
      if (wr && lc(wr.value) === "dotnet") add("warn", "FUNCTIONS_WORKER_RUNTIME", "FUNCTIONS_WORKER_RUNTIME is dotnet: the in-process model, whose support ended on 10 November 2026. Moving to dotnet-isolated: the Functions in-process to isolated tool on this site.", SRC.settings);
      const storage = setting("AzureWebJobsStorage");
      if (storage && typeof storage.value === "string" && /AccountKey=|listKeys\s*\(/i.test(storage.value) && !/@Microsoft\.KeyVault/i.test(storage.value)) add("info", "AzureWebJobsStorage", "AzureWebJobsStorage is a connection string with an account key. The runtime can use an identity instead (AzureWebJobsStorage__accountName with a managed identity), so there is no key to leak or rotate.", SRC.settings);
      const leaky = s.settings.filter(x => typeof x.value === "string" && !expr(x.value) && SECRET.test(x.value) && !/@Microsoft\.KeyVault/i.test(x.value) && !["azurewebjobsstorage", "website_run_from_package"].includes(lc(x.name)));
      if (leaky.length) add("warn", "app settings", `${leaky.map(x => x.name).join(", ")} ${leaky.length === 1 ? "holds" : "hold"} a key, password or SAS signature written into the ${s.onlySettings ? "settings" : "template"} (values not shown). Use a Key Vault reference (@Microsoft.KeyVault(...)) or an identity-based connection; in a template, take secrets from parameters marked secure.`, SRC.secrets);
      const pkg = setting("WEBSITE_RUN_FROM_PACKAGE");
      if (pkg && typeof pkg.value === "string" && /[?&]sig=/i.test(pkg.value)) add("info", "WEBSITE_RUN_FROM_PACKAGE", "WEBSITE_RUN_FROM_PACKAGE is a blob URL with a SAS token, which expires and can be copied. WEBSITE_RUN_FROM_PACKAGE_BLOB_MI_RESOURCE_ID lets the app fetch the package with a managed identity instead.", SRC.settings);
      rows.push({ site: s.name, httpsOnly: https === undefined ? (full ? "false (default)" : "—") : String(https), minTls: tls("minTlsVersion") === undefined ? (s.onlySettings ? "—" : "1.2 (default)") : String(tls("minTlsVersion")), ftps: ftps === undefined ? (s.onlySettings ? "—" : "not set") : String(ftps), identity: s.onlySettings || s.onlyConfig ? "—" : String(get(s.identity, "type") ?? "None"), settings: s.settings.length });
    }
    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => rank[a.level] - rank[b.level]);
    return { findings, rows };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC };
})();
