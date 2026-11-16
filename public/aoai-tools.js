// Azure OpenAI (Foundry) accounts and model deployments, from Bicep, an ARM template, az cognitiveservices output or Terraform:
// each deployment's model, version, deployment type and upgrade option, checked against Learn's model retirement schedule
// (public/models.json, which scripts/models.mjs copies each morning), and the account's key and network settings.
// Sources, read 15 November 2026 on Microsoft Learn: "Working with Azure OpenAI models" (versionUpgradeOption: NoAutoUpgrade
// "stops working" at retirement; null is OnceCurrentVersionExpired; automatic updates only for Standard deployment types),
// "Deployment types" (SKU names), "Disable local authentication" (disableLocalAuth), "Authentication" (Microsoft Entra
// "always needs to be used together with custom subdomain name"), and "Configure virtual networks" (resources "accept connections
// from clients on any network" by default).
window.AoaiDeployments = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/azure";
  const SRC = {
    upgrade: `${LEARN}/foundry/openai/how-to/working-with-models#model-deployment-upgrade-configuration`,
    types: `${LEARN}/foundry/foundry-models/concepts/deployment-types`,
    schedule: `${LEARN}/foundry/openai/concepts/model-retirement-schedule`,
    localAuth: `${LEARN}/ai-services/disable-local-auth`,
    entra: `${LEARN}/ai-services/authentication#authenticate-with-microsoft-entra-id`,
    network: `${LEARN}/ai-services/cognitive-services-virtual-networks#change-the-default-network-access-rule`
  };
  const LIMIT = 500000;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const day = iso => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
  const lc = s => String(s ?? "").toLowerCase();
  const PROVISIONED = /provisioned/i, AUTO = /^(standard|globalstandard|datazonestandard)$/i;

  // Comments blanked (same length, so lines stay true) and every {…} block's span, skipping strings: Bicep '…' and '''…''',
  // JSON/Terraform "…", //, /* */, and # in Terraform. A commented-out setting is not a setting.
  function blocks(text, tf) {
    const spans = [], stack = [], out = text.split("");
    const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== "\n") out[k] = " "; };
    for (let i = 0; i < text.length; i++) {
      const c = text[i], d = text[i + 1];
      if (c === "/" && d === "/" || tf && c === "#") { const s = i; while (i < text.length && text[i] !== "\n") i++; blank(s, i); continue; }
      if (c === "/" && d === "*") { const e = text.indexOf("*/", i + 2), end = e < 0 ? text.length : e + 2; blank(i, end); i = end - 1; continue; }
      if (c === "'" && text.startsWith("'''", i)) { const e = text.indexOf("'''", i + 3); i = e < 0 ? text.length : e + 2; continue; }
      if (c === '"' || c === "'") { for (i++; i < text.length && text[i] !== c && text[i] !== "\n"; i++) if (text[i] === "\\") i++; continue; }
      if (c === "{") stack.push(i);
      else if (c === "}" && stack.length) spans.push([stack.pop(), i + 1]);
    }
    return { clean: out.join(""), spans: spans.sort((a, b) => a[0] - b[0]) };
  }
  // A block's own text, with nested blocks blanked, so a key found there belongs to it.
  const own = (text, span, spans) => {
    let out = text.slice(span[0] + 1, span[1] - 1);
    for (const s of spans) if (s[0] > span[0] && s[1] < span[1]) out = out.slice(0, s[0] - span[0] - 1) + " ".repeat(s[1] - s[0]) + out.slice(s[1] - span[0] - 1);
    return out;
  };
  // key: 'v', "key": "v", key = "v" — a literal string, number or boolean; anything else is an expression this page does not judge.
  function value(src, key) {
    // A quoted value is read whole (ARM expressions hold commas) when nothing but a separator follows it; otherwise up to one.
    const m = new RegExp(`(?:^|[\\s,{])["']?(?:${key})["']?[ \\t]*[:=][ \\t]*("(?:[^"\\\\\\n]|\\\\.)*"(?=[ \\t]*(?:[,}\\n]|$))|'(?:[^'\\\\\\n]|\\\\.)*'(?=[ \\t]*(?:[,}\\n]|$))|[^\\n,}]*)`, "i").exec(src);
    if (!m) return undefined;
    // One quoted literal: 'a' | 'b' (a Bicep union type) starts and ends with a quote but is not one.
    const v = m[1].trim(), q = /^(["'])((?:(?!\1)[^\\]|\\.)*)\1$/.exec(v);
    if (q) return /\$\{|^\[(?!\[)/.test(q[2]) ? { expr: q[2] } : { text: q[2] };
    if (/^(true|false)$/i.test(v)) return { bool: lc(v) === "true" };
    if (/^-?\d+(\.\d+)?$/.test(v)) return { text: v };
    if (/^null$/i.test(v)) return { null: true };
    return { expr: v };
  }
  const header = (text, span) => text.slice(text.lastIndexOf("\n", span[0]) + 1, span[0]);
  const child = (text, span, spans, key) => spans.find(s => s[0] > span[0] && s[1] < span[1] && new RegExp(`["']?(?:${key})["']?\\s*[:=]?\\s*$`, "i").test(text.slice(Math.max(span[0], s[0] - 40), s[0]))
    && !spans.some(p => p[0] > span[0] && p[1] < span[1] && p[0] < s[0] && p[1] > s[1]));
  const lineAt = (text, i) => text.slice(0, i).split("\n").length;

  function read(raw) {
    const tf = /\bresource\s+"azurerm_/.test(raw), { clean: text, spans } = blocks(raw, tf);
    const deployments = [], accounts = [];
    const models = spans.filter(s => /(?:^|[\s,{(])["']?model["']?\s*[:=]?\s*$/.test(text.slice(Math.max(0, s[0] - 30), s[0])));
    for (const m of models) {
      const body = own(text, m, spans), name = value(body, "name");
      if (!name) continue;
      // The deployment: the largest block around this model that holds no other model.
      const around = spans.filter(s => s[0] < m[0] && s[1] > m[1]).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      const ctx = around.find(s => models.every(o => o === m || o[0] < s[0] || o[1] > s[1])) || m;
      // Nearest first: the deployment's own name, sku and upgrade option sit in the closest block that has them.
      const inner = around.filter(s => s[0] >= ctx[0] && s[1] <= ctx[1]).reverse();
      const find = key => { for (const s of inner) { const v = value(own(text, s, spans), key); if (v) return v; } };
      const skuBlock = inner.map(s => child(text, s, spans, "sku|scale")).find(Boolean);
      const sku = skuBlock ? value(own(text, skuBlock, spans), "name") || value(own(text, skuBlock, spans), "type") : undefined;
      deployments.push({
        line: lineAt(text, m[0]), model: name, version: value(body, "version"), format: value(body, "format"), sku,
        upgrade: find("versionUpgradeOption|version_upgrade_option"), name: find("name")
      });
    }
    for (const s of spans) {
      const body = own(text, s, spans), head = header(text, s), type = value(body, "type"), kind = value(body, "kind");
      const isAccount = /Microsoft\.CognitiveServices\/accounts@/i.test(head) || /resource\s+"azurerm_(cognitive_account|ai_services)"/.test(head)
        || type?.text && /^Microsoft\.CognitiveServices\/accounts$/i.test(type.text); // az output carries the type too; kind alone also matches projects and data
      if (!isAccount || kind?.text && !/^(OpenAI|AIServices)$/i.test(kind.text)) continue;
      const props = child(text, s, spans, "properties");
      const settings = props ? own(text, props, spans) : body;
      const find = key => value(settings, key);
      const acls = child(text, props || s, spans, "networkAcls|network_acls");
      accounts.push({
        line: lineAt(text, s[0]), tf: /azurerm_/.test(head), name: value(body, "name") || value(body, "custom_subdomain_name"),
        disableLocalAuth: find("disableLocalAuth"), localAuthEnabled: find("local_auth_enabled"), subdomain: find("customSubDomainName|custom_subdomain_name"),
        publicNetworkAccess: find("publicNetworkAccess"), publicEnabled: find("public_network_access_enabled"),
        defaultAction: acls ? value(own(text, acls, spans), "defaultAction|default_action") : undefined
      });
    }
    return { deployments, accounts };
  }

  // public/models.json: the Azure OpenAI table of Learn's retirement schedule, copied by scripts/models.mjs each morning.
  function schedule(data) {
    const models = (data?.models || []).filter(m => m.model && m.version && /^\d{4}-\d{2}-\d{2}$/.test(m.retires));
    if (!models.length) throw new Error("The model retirement schedule (models.json) has no rows to check against.");
    return models.map(m => ({ ...m, key: `${lc(m.model)}@${lc(m.version)}` }));
  }

  function analyze(text, data, today = new Date()) {
    text = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (!text.trim()) throw new Error("Paste a Bicep file, an ARM template, az cognitiveservices output or Terraform.");
    if (text.length > LIMIT) throw new Error("Keep the input under 500,000 characters.");
    // Learn lists a few model versions twice with different dates; the earlier one is the one to plan for.
    const utcDay = today.toISOString().slice(0, 10);
    const table = schedule(data), byKey = new Map(), known = new Set(table.map(m => lc(m.model)));
    for (const m of [...table].sort((a, b) => a.retires.localeCompare(b.retires))) if (!byKey.has(m.key)) byKey.set(m.key, m);
    const { deployments, accounts } = read(text);
    if (!deployments.length && !accounts.length) throw new Error("No Azure OpenAI account or model deployment found. Paste the Bicep, ARM template, Terraform or az cognitiveservices account deployment list output that defines them.");
    const findings = [], rows = [], read_ = data.updated ? day(String(data.updated).slice(0, 10)) : "recently";
    const add = (level, line, where, msg, url) => findings.push({ level, line, where: `line ${line} · ${where}`, text: msg, url });

    for (const d of deployments) {
      const model = d.model.text, version = d.version?.text, sku = d.sku?.text, upgrade = d.upgrade?.text ?? (d.upgrade?.null ? "null" : undefined);
      const label = d.name?.text || model || "deployment";
      const row = { line: d.line, deployment: d.name?.text || (d.name ? "(expression)" : "—"), model: model || d.model.expr, version: version || (d.version ? d.version.expr : "default"),
        sku: sku || (d.sku ? d.sku.expr : "—"), upgrade: upgrade || (d.upgrade?.expr) || "not set (OnceCurrentVersionExpired)", status: "" };
      rows.push(row);
      if (!model) { row.status = "model is an expression"; continue; }
      const provisioned = sku && PROVISIONED.test(sku), never = lc(upgrade) === "noautoupgrade", follows = lc(upgrade) === "oncenewdefaultversionavailable";
      const openai = !d.format || lc(d.format.text) === "openai";
      if (!openai) { row.status = "provider outside this schedule or unresolved"; continue; }
      const hit = version && byKey.get(`${lc(model)}@${lc(version)}`);
      if (upgrade && provisioned) add("info", d.line, label, `versionUpgradeOption has no effect here: automatic model updates are only supported for Standard deployment types, and this is ${sku}. Provisioned deployments are migrated by hand.`, SRC.upgrade);
      if (!hit) {
        row.status = !version ? (d.version?.expr ? "version is an expression" : "default version") : known.has(lc(model)) ? "version not on the schedule" : "not on the schedule";
        if (version && known.has(lc(model))) add("info", d.line, label, `${model} version ${version} is not in the Azure OpenAI table of Learn's retirement schedule (copied ${read_}), which lists ${table.filter(m => lc(m.model) === lc(model)).map(m => m.version).join(", ")}. Check that the version still exists.`, SRC.schedule);
        else if (version && d.format) add("info", d.line, label, `${model} is not in the Azure OpenAI table of Learn's retirement schedule (copied ${read_}), which lists the models Azure OpenAI still offers with their retirement dates. If it is an older Azure OpenAI model, it has been retired.`, SRC.schedule);
        if (never && !provisioned) add("warn", d.line, label, `NoAutoUpgrade: "Once the retirement date is reached the model deployment stops working." Keep an eye on this version's date in Learn's retirement schedule.`, SRC.upgrade);
        continue;
      }
      const days = Deadlines.daysLeft(hit.retires, today), when = `${day(hit.retires)}${days > 0 ? `, in ${days} day${days === 1 ? "" : "s"}` : days === 0 ? ", today" : ""}`;
      const next = hit.replacement ? ` Microsoft names ${hit.replacement} as the replacement.` : "", note = hit.note ? ` Learn: ${hit.note}` : "";
      if (lc(sku) === "standard" && /Regional Standard/i.test(hit.note || "")) {
        row.status = "see Regional Standard retirement note";
        add("warn", d.line, label, `${model} ${version} has a separate Regional Standard retirement note. Check the deployment's region and current status.${note}`, SRC.schedule);
        continue;
      }
      row.status = days < 0 ? `retired ${day(hit.retires)}` : `${hit.lifecycle}, retires ${day(hit.retires)}`;
      if (days < 0) { add("high", d.line, label, `${model} ${version} retired on ${day(hit.retires)}. Check the version currently serving traffic and update this configuration to a supported version.${next}${note}`, SRC.schedule); continue; }
      if (never || provisioned) {
        add(days <= 180 ? "high" : days <= 365 ? "warn" : "info", d.line, label, `${model} ${version} retires on ${when}. ${provisioned ? `This is a provisioned deployment (${sku}), and automatic updates are only for Standard deployment types, so it will not be moved for you.` : `This deployment is NoAutoUpgrade: "Once the retirement date is reached the model deployment stops working."`} Deploy a newer version and move traffic before then.${next}${note}`, SRC.upgrade);
        continue;
      }
      const knownPolicy = !d.upgrade || d.upgrade.null || follows || lc(upgrade) === "oncecurrentversionexpired";
      if (!AUTO.test(sku || "") || !knownPolicy) {
        add(days <= 90 ? "warn" : "info", d.line, label, `${model} ${version} retires on ${when}. Check the deployed type and upgrade policy before relying on an automatic migration.${next}${note}`, SRC.upgrade);
        continue;
      }
      if (days <= 365) add(days <= 90 ? "warn" : "info", d.line, label, `${model} ${version} retires on ${when}. ${follows ? "It follows the default version, so it moves when a new default is designated, at the latest by retirement." : "At retirement it moves to the default version on its own, so test your prompts against that version first."}${next}${note}`, SRC.schedule);
    }

    for (const a of accounts) {
      const where = a.name?.text || "account";
      const keysOff = a.tf ? a.localAuthEnabled?.bool === false : a.disableLocalAuth?.bool === true;
      const keysJudged = a.tf ? (a.localAuthEnabled === undefined || "bool" in a.localAuthEnabled) : (a.disableLocalAuth === undefined || "bool" in a.disableLocalAuth);
      if (!keysOff && keysJudged) add("warn", a.line, where, `Keys are ${(a.tf ? a.localAuthEnabled : a.disableLocalAuth) ? "on" : "on (the default)"}: anyone holding one of the account's two keys can call every deployment. Set ${a.tf ? "local_auth_enabled = false" : "disableLocalAuth: true"} and use Microsoft Entra ID (managed identity) instead; the Azure Policy "Azure AI Services resources should have key access disabled" enforces it.`, SRC.localAuth);
      if (keysOff && !a.subdomain) add("warn", a.line, where, `Keys are off but no custom subdomain is set. Microsoft Entra authentication "always needs to be used together with custom subdomain name" and "regional endpoints do not support" it, so nothing can call this account. Set ${a.tf ? "custom_subdomain_name" : "customSubDomainName"}.`, SRC.entra);
      const publicOff = a.tf ? a.publicEnabled?.bool === false : lc(a.publicNetworkAccess?.text) === "disabled";
      const publicJudged = a.tf ? !a.publicEnabled || "bool" in a.publicEnabled : !a.publicNetworkAccess || "text" in a.publicNetworkAccess;
      const deny = lc(a.defaultAction?.text) === "deny";
      if (!publicOff && !deny && publicJudged && (!a.defaultAction || "text" in a.defaultAction)) add("info", a.line, where, `Reachable from any network: "By default, Foundry Tools resources accept connections from clients on any network." Set ${a.tf ? "network_acls { default_action = \"Deny\" }" : "networkAcls.defaultAction: 'Deny'"} with the networks that need it, or turn public network access off and use a private endpoint.`, SRC.network);
    }
    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => rank[a.level] - rank[b.level] || a.line - b.line);
    return { deployments: rows, accounts: accounts.length, findings, schedule: { versions: table.length, copied: read_, soonest: table.filter(m => m.retires >= utcDay).sort((a, b) => a.retires.localeCompare(b.retires)).slice(0, 3) } };
  }
  const links = () => Object.values(SRC);
  return { analyze, links, SRC, read, blocks };
})();
