// Azure Storage account security settings: an ARM template (Bicep after az bicep build), a storage account resource, or az
// storage account show / list output, checked against Microsoft Learn. Sources, read 2026-11-27: "Security recommendations for
// Blob storage" (updated 2026-07-17), "Prevent anonymous read access to containers and blobs" (2026-11-24), "Prevent Shared Key
// authorization" (2026-08-15), "Enforce a minimum required version of TLS" (2026-10-26), "Require secure transfer"
// (2026-10-26) and "Create an expiration policy for SAS" (2025-12-05). Values written as ARM expressions are not judged.
window.StorageAccounts = (() => {
  const L = "https://learn.microsoft.com/en-us/azure/storage/";
  const SRC = {
    recs: `${L}blobs/security-recommendations`,
    protection: `${L}blobs/security-recommendations#data-protection`,
    identity: `${L}blobs/security-recommendations#identity-and-access-management`,
    networking: `${L}blobs/security-recommendations#networking`,
    anonymous: `${L}blobs/anonymous-read-access-prevent`,
    sharedKey: `${L}common/shared-key-authorization-prevent`,
    tls: `${L}common/transport-layer-security-configure-minimum-version`,
    https: `${L}common/storage-require-secure-transfer`,
    sas: `${L}common/sas-expiration-policy`
  };
  const lc = s => String(s ?? "").toLowerCase();
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const get = (o, key) => { if (!isObj(o)) return undefined; const k = Object.keys(o).find(x => lc(x) === lc(key)); return k === undefined ? undefined : o[k]; };
  const expr = v => typeof v === "string" && /^\s*\[(?!\[)/.test(v);
  const bool = v => v === true || lc(v) === "true" ? true : v === false || lc(v) === "false" ? false : null;
  const asList = v => Array.isArray(v) ? v : isObj(v) ? Object.values(v) : null;
  const isAccountType = t => lc(t) === "microsoft.storage/storageaccounts";

  // → [{ name, props, blob, containers[] }], from a template, a resource, or az / Resource Graph output.
  function accounts(doc) {
    const out = [];
    const make = (r, children = []) => {
      const acct = { name: String(get(r, "name") ?? "storage account"), kind: get(r, "kind"), props: get(r, "properties") || {}, blob: null, containers: [] };
      for (const c of children) {
        const t = lc(get(c, "type")), cp = get(c, "properties") || {};
        if (t.endsWith("/blobservices")) acct.blob = cp;
        else if (t.endsWith("/blobservices/containers") || t.endsWith("/containers")) {
          // "acct/default/logs", or an expression such as [concat(parameters('a'), '/default/logs')]: its last string literal.
          const raw = String(get(c, "name") ?? "container");
          const literals = [...raw.matchAll(/'([^']*)'/g)].filter(m => !/(?:variables|parameters)\(\s*$/.test(raw.slice(0, m.index)));
          const literal = expr(raw) ? (literals.pop() || [])[1] : raw;
          acct.containers.push({ name: (literal || "").split("/").pop() || "(set by an expression)", props: cp });
        }
      }
      return acct;
    };
    const resources = isObj(doc) ? asList(get(doc, "resources")) : null;
    if (resources) {
      const flat = [];
      (function walk(list) { for (const r of list || []) { if (!isObj(r)) continue; flat.push(r); walk(asList(get(r, "resources"))); walk(asList(get(get(get(r, "properties"), "template"), "resources"))); } })(resources);
      const accts = flat.filter(r => isAccountType(get(r, "type")));
      const children = flat.filter(r => lc(get(r, "type")).startsWith("microsoft.storage/storageaccounts/"));
      for (const r of accts) {
        const nm = lc(get(r, "name"));
        // A literal "account/default/x" names its account; with one account in the file, every child is its.
        const mine = accts.length === 1 ? children : children.filter(c => !expr(nm) && lc(get(c, "name")).startsWith(nm + "/"));
        out.push(make(r, mine));
      }
      if (!out.length) throw new Error("The template has no Microsoft.Storage/storageAccounts resource.");
      return out;
    }
    const list = Array.isArray(doc) ? doc : isObj(get(doc, "value")) || Array.isArray(get(doc, "value")) ? asList(get(doc, "value")) : [doc];
    for (const r of list) {
      if (!isObj(r)) continue;
      if (isAccountType(get(r, "type")) && isObj(get(r, "properties"))) out.push(make(r));
      // az storage account show: the properties sit at the top level.
      else if ("primaryEndpoints" in r || "enableHttpsTrafficOnly" in r || "allowBlobPublicAccess" in r || "minimumTlsVersion" in r || "networkRuleSet" in r)
        out.push({ name: String(get(r, "name") ?? "storage account"), kind: get(r, "kind"), props: r, blob: null, containers: [] });
    }
    if (!out.length) throw new Error("No storage account found. Paste an ARM template (Bicep: az bicep build), a storage account resource, or az storage account show output.");
    return out;
  }

  function analyze(text) {
    const src = String(text ?? "").replace(/^\uFEFF/, "").trim();
    if (!src) throw new Error("Paste an ARM template, a storage account resource, or az storage account show output.");
    if (src.length > 3000000) throw new Error("Keep it under 3 MB.");
    let doc;
    try { doc = JSON.parse(window.Jsonc ? Jsonc.strict(src) : src); }
    catch (e) { throw new Error(`Not JSON: ${e.message}. Bicep? Run az bicep build first, or paste az storage account show output.`); }
    const findings = [], rows = [];
    for (const a of accounts(doc)) {
      const add = (level, where, msg, url) => findings.push({ level, where: `${a.name} · ${where}`, text: msg, url });
      const p = a.props, val = k => get(p, k);
      const judged = k => val(k) !== undefined && !expr(val(k));

      // Anonymous read access: account setting first, then containers.
      const anon = bool(val("allowBlobPublicAccess"));
      // null is what az and Resource Graph show for an account where it was never set; Learn's own audit script counts that as
      // not disallowing anonymous access. Absent from a template is different: a new account defaults to off.
      if (val("allowBlobPublicAccess") === null) add("warn", "allowBlobPublicAccess", `allowBlobPublicAccess is not set (null) on this account. Learn's audit script counts that as not disallowing anonymous access, so a container can still be made public; set it to false.`, SRC.anonymous);
      if (anon === true) add("high", "allowBlobPublicAccess", `Anonymous read access is allowed for the account, so any container set to Blob or Container can be read by anyone. Learn recommends disallowing it unless a scenario needs it.`, SRC.anonymous);
      for (const c of a.containers) {
        const pa = lc(get(c.props, "publicAccess"));
        if (pa === "blob" || pa === "container")
          add(anon === true ? "high" : "info", `containers/${c.name}`, anon === true ? `Container "${c.name}" allows anonymous ${pa === "container" ? "listing and reading" : "reading"} of its blobs.` : `Container "${c.name}" asks for anonymous ${pa} access; while the account disallows anonymous access (the default) it has no effect, but it becomes live the moment the account setting changes.`, SRC.anonymous);
      }

      // Transport.
      const https = val("supportsHttpsTrafficOnly") ?? val("enableHttpsTrafficOnly");
      if (bool(https) === false) add("high", val("supportsHttpsTrafficOnly") !== undefined ? "supportsHttpsTrafficOnly" : "enableHttpsTrafficOnly", `Secure transfer is off: requests over plain HTTP, account keys and SAS tokens included, are accepted. Learn: always require secure transfer (it is on by default).`, SRC.https);
      const tls = val("minimumTlsVersion");
      if (judged("minimumTlsVersion") && /^TLS1_[01]$/i.test(String(tls)))
        add("warn", "minimumTlsVersion", `minimumTlsVersion is ${tls}. Learn: Azure Storage now supports TLS 1.2 and 1.3 only and recommends TLS 1.2 as the minimum; set TLS1_2 so the setting (and policy audits) match what the service does.`, SRC.tls);

      // Authorization.
      const sharedKey = val("allowSharedKeyAccess");
      if (!expr(sharedKey) && bool(sharedKey) !== false)
        add("warn", "allowSharedKeyAccess", `${sharedKey === undefined || sharedKey === null ? "allowSharedKeyAccess is not set, which Azure treats as allowed" : "Shared Key authorization is allowed"}: anyone with an account key has full access, and SAS tokens signed with it cannot be revoked one by one. Learn recommends Microsoft Entra ID and disallowing Shared Key (check Azure Files and tools first).`, SRC.sharedKey);
      if (!expr(sharedKey) && bool(sharedKey) !== false && get(p, "sasPolicy") === undefined)
        add("info", "sasPolicy", `No SAS expiration policy. With Shared Key on, an account SAS can be issued for any length of time; a sasPolicy (expirationAction Log or Block) records or refuses ones longer than you allow.`, SRC.sas);
      if (bool(val("allowCrossTenantReplication")) === true)
        add("warn", "allowCrossTenantReplication", `Object replication to accounts in other Microsoft Entra tenants is allowed. Learn recommends disallowing cross-tenant object replication.`, SRC.protection);

      // Network.
      const net = get(p, "networkAcls") || get(p, "networkRuleSet");
      const publicAccess = val("publicNetworkAccess"), defaultAction = get(net, "defaultAction");
      const open = !expr(publicAccess) && lc(publicAccess) !== "disabled" && !expr(defaultAction) && lc(defaultAction ?? "allow") === "allow";
      if (open)
        add("info", get(p, "networkAcls") ? "networkAcls" : get(p, "networkRuleSet") ? "networkRuleSet" : "publicNetworkAccess", `${lc(publicAccess) === "enabled" ? "publicNetworkAccess is Enabled and the" : "The"} network rules' default action is ${defaultAction ? "Allow" : "Allow (not set)"}: the account accepts requests from any network that has a valid credential. Learn recommends firewall rules or private endpoints to limit network access.`, SRC.networking);

      // Data protection, only where the blob service is in the paste.
      if (a.blob) {
        const soft = get(get(a.blob, "deleteRetentionPolicy"), "enabled"), csoft = get(get(a.blob, "containerDeleteRetentionPolicy"), "enabled");
        if (!expr(soft) && bool(soft) !== true) add("info", "blobServices.deleteRetentionPolicy", `Blob soft delete is not turned on here${soft === false ? "" : " (the property is absent)"}, so a deleted or overwritten blob cannot be recovered. Learn recommends turning it on.`, SRC.protection);
        if (!expr(csoft) && bool(csoft) !== true) add("info", "blobServices.containerDeleteRetentionPolicy", `Container soft delete is not turned on here${csoft === false ? "" : " (the property is absent)"}, so a deleted container is gone. Learn recommends turning it on.`, SRC.protection);
      }
      rows.push({
        name: a.name,
        https: https === undefined ? "default (on)" : https === null ? "not set" : expr(https) ? "parameter" : String(https),
        tls: tls === undefined ? "default" : tls === null ? "not set" : String(tls),
        sharedKey: sharedKey === undefined || sharedKey === null ? "not set (allowed)" : String(sharedKey),
        anonymous: anon === null ? (val("allowBlobPublicAccess") === undefined ? "default (off)" : val("allowBlobPublicAccess") === null ? "not set" : "parameter") : String(anon),
        network: open ? "any network" : expr(publicAccess) || expr(defaultAction) ? "parameter" : lc(publicAccess) === "disabled" ? "public access disabled" : "restricted"
      });
    }
    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((x, y) => order[x.level] - order[y.level]);
    return { rows, findings };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC };
})();
