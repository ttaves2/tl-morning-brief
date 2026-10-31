// Azure Front Door WAF policy explainer: every custom rule in words, in the order the WAF evaluates them, then
// the managed rule sets, with findings from Microsoft Learn. Reads the JSON people actually have: an ARM
// template, a resource from the REST API or `az ... show`, or just the custom rules. Nothing is sent anywhere.
window.WafPolicy = (() => {
  const LIMIT = 500000;
  const L = "https://learn.microsoft.com/en-us/azure/";
  const SRC = {
    custom: L + "web-application-firewall/afds/waf-front-door-custom-rules",
    settings: L + "web-application-firewall/afds/waf-front-door-policy-settings",
    drs: L + "web-application-firewall/afds/waf-front-door-drs",
    tag: L + "web-application-firewall/afds/service-tag-match-condition",
    rate: L + "web-application-firewall/afds/waf-front-door-rate-limit",
    exclusion: L + "web-application-firewall/afds/waf-front-door-exclusion",
    arm: L + "templates/microsoft.network/frontdoorwebapplicationfirewallpolicies"
  };
  const TYPE = "microsoft.network/frontdoorwebapplicationfirewallpolicies";
  const STATUS = [200, 403, 405, 406, 429];

  // Property lookup ignoring case: ARM and REST use camelCase, PowerShell output uses PascalCase.
  function get(o, key) {
    if (!o || typeof o !== "object") return undefined;
    if (key in o) return o[key];
    const k = Object.keys(o).find(n => n.toLowerCase() === key.toLowerCase());
    return k === undefined ? undefined : o[k];
  }
  const list = v => Array.isArray(v) ? v : [];
  const str = v => v == null ? "" : String(v);
  const is = (v, want) => str(v).toLowerCase() === want.toLowerCase();

  // → { sku, props, onlyRules } from any of the accepted shapes.
  function locate(json) {
    if (Array.isArray(json)) return { sku: "", props: { customRules: { rules: json } }, onlyRules: true };
    if (!json || typeof json !== "object") throw new Error("Paste a WAF policy as JSON: an ARM template, a resource, or its custom rules.");
    const resources = list(get(json, "resources"));
    if (resources.length) {
      const r = resources.find(x => is(get(x, "type"), TYPE));
      if (!r) throw new Error("This template has no Microsoft.Network/FrontDoorWebApplicationFirewallPolicies resource. Application Gateway WAF policies are a different resource type.");
      json = r;
    }
    const props = get(json, "properties") && typeof get(json, "properties") === "object" ? get(json, "properties") : json;
    const sku = str(get(get(json, "sku"), "name"));
    if (get(props, "rules") && !get(props, "customRules")) return { sku, props: { customRules: props }, onlyRules: true };
    if (["customRules", "managedRules", "policySettings"].some(k => get(props, k) !== undefined)) return { sku, props, onlyRules: false };
    if (get(json, "matchConditions")) return { sku: "", props: { customRules: { rules: [json] } }, onlyRules: true };
    throw new Error("No customRules, managedRules or policySettings found. Paste the policy resource, its properties, or its custom rules.");
  }

  const VARIABLE = {
    remoteaddr: () => "client IP from X-Forwarded-For (RemoteAddr)",
    socketaddr: () => "connecting IP (SocketAddr)",
    requestmethod: () => "method",
    querystring: s => s ? `query parameter ${s}` : "query string",
    postargs: s => s ? `POST argument ${s}` : "POST arguments",
    requesturi: () => "URL",
    requestheader: s => `header ${s || "(no name)"}`,
    requestbody: () => "body",
    cookies: s => s ? `cookie ${s}` : "cookies",
    ja4: () => "JA4 TLS fingerprint"
  };
  // Operator → [when true, when negated].
  const OPERATOR = {
    any: ["matches every request", "matches nothing"],
    ipmatch: ["is in", "is not in"], geomatch: ["is from", "is not from"],
    servicetagmatch: ["is in service tag", "is not in service tag"], asnmatch: ["is in AS number", "is not in AS number"],
    clientfingerprint: ["is fingerprint", "is not fingerprint"],
    equal: ["equals", "does not equal"], contains: ["contains", "does not contain"],
    beginswith: ["begins with", "does not begin with"], endswith: ["ends with", "does not end with"],
    regex: ["matches regex", "does not match regex"],
    lessthan: ["is shorter than (bytes)", "is not shorter than (bytes)"], greaterthan: ["is longer than (bytes)", "is not longer than (bytes)"],
    lessthanorequal: ["is at most (bytes)", "is more than (bytes)"], greaterthanorequal: ["is at least (bytes)", "is less than (bytes)"]
  };
  const IP_OPS = new Set(["ipmatch", "geomatch", "servicetagmatch", "asnmatch"]);
  const cut = (s, n = 60) => (s = str(s)).length > n ? s.slice(0, n - 1) + "…" : s;

  function condition(c) {
    const v = str(get(c, "matchVariable")), op = str(get(c, "operator")).toLowerCase(), neg = get(c, "negateCondition") === true;
    const values = list(get(c, "matchValue")).map(str);
    const who = (VARIABLE[v.toLowerCase()] || (() => v || "(no variable)"))(str(get(c, "selector")));
    const verb = (OPERATOR[op] || [op || "(no operator)", `not ${op}`])[neg ? 1 : 0];
    const shown = values.slice(0, 6).map(x => cut(x)).join(" or ") + (values.length > 6 ? ` (+${values.length - 6} more)` : "");
    const transforms = list(get(c, "transforms")).map(str);
    return `${who} ${verb}${op === "any" ? "" : " " + (shown || "(no values)")}${transforms.length ? ` (after ${transforms.join(", ")})` : ""}`;
  }

  function action(a, redirect) {
    switch (str(a).toLowerCase()) {
      case "allow": return "Allow: no later custom rule or managed rule set looks at the request";
      case "block": return "Block";
      case "log": return "Log, then carry on to the next rule";
      case "redirect": return `Redirect to ${redirect || "(no redirect URL set)"}`;
      case "jschallenge": return "JavaScript challenge";
      case "captcha": return "CAPTCHA";
      case "anomalyscoring": return "Add to the anomaly score";
      default: return str(a) || "(no action)";
    }
  }

  // Regex features Front Door's engine refuses, per the custom rules page.
  const UNSUPPORTED_RE = [[/\\[1-9]|\\k</, "backreferences"], [/\(\?<?[=!]/, "lookaround assertions"], [/\(\?>|[*+?}][+]/, "atomic groups or possessive quantifiers"],
    [/\\K/, "\\K"], [/\\R/, "\\R"], [/\\C/, "\\C"], [/\(\?\(/, "conditional patterns"], [/\(\?R\)|\(\?[0-9]+\)/, "recursion"]];

  function analyze(text) {
    text = String(text);
    if (text.length > LIMIT) throw new Error(`Keep the policy under ${LIMIT.toLocaleString("en")} characters.`);
    let json;
    try { json = JSON.parse(text); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
    const { sku, props, onlyRules } = locate(json);
    const findings = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });

    const s = get(props, "policySettings") || {};
    const settings = {
      state: str(get(s, "enabledState")) || "Enabled", mode: str(get(s, "mode")) || (onlyRules ? "" : "(not set)"),
      requestBodyCheck: str(get(s, "requestBodyCheck")), redirectUrl: str(get(s, "redirectUrl")),
      status: get(s, "customBlockResponseStatusCode"), body: str(get(s, "customBlockResponseBody"))
    };
    if (!onlyRules) {
      if (is(settings.state, "Disabled")) add("high", "policy", "The policy is disabled: requests bypass the WAF and go straight to the origin.", SRC.settings + "#waf-state");
      if (is(settings.mode, "Detection")) add("warn", "policy", "Detection mode: nothing is blocked, challenged or redirected; matches are only logged. Right while tuning, not as the end state.", SRC.settings + "#waf-mode");
      if (is(settings.requestBodyCheck, "Disabled")) add("warn", "policy", "requestBodyCheck is Disabled, so the managed rules don't inspect request bodies, where most injection payloads travel.", SRC.arm);
      if (settings.status != null && !STATUS.includes(+settings.status)) add("warn", "policy", `customBlockResponseStatusCode ${settings.status} is not one Front Door supports (${STATUS.join(", ")}).`, SRC.settings + "#waf-response-for-blocked-requests");
      if (/^classic/i.test(sku)) add("warn", "policy", "A Front Door (classic) policy. Classic is retiring; the release radar has the date and Microsoft's migration guide.", "releases.html#item-radar-Front_20_Door_20__28_classic_29_");
    }

    // Custom rules, in evaluation order.
    const raw = list(get(get(props, "customRules"), "rules"));
    const rules = raw.map((r, i) => ({ r, i, priority: Number(get(r, "priority")) })).sort((a, b) => (a.priority - b.priority) || (a.i - b.i));
    const seen = new Map();
    let stopper = null;
    const out = rules.map(({ r, priority }) => {
      const name = str(get(r, "name")) || `(rule ${priority})`;
      const enabled = !is(get(r, "enabledState"), "Disabled");
      const rate = is(get(r, "ruleType"), "RateLimitRule");
      const act = str(get(r, "action"));
      const conds = list(get(r, "matchConditions"));
      const where = `rule ${name}`;
      if (!Number.isInteger(priority)) add("high", where, "No numeric priority; every custom rule needs a unique one.", SRC.custom);
      else if (seen.has(priority)) add("high", where, `Priority ${priority} is also used by ${seen.get(priority)}; priorities must be unique.`, SRC.custom + "#priority-action-types-and-match-conditions");
      else seen.set(priority, name);
      if (!enabled) add("info", where, "Disabled: kept in the policy but never evaluated.", SRC.custom);
      if (enabled && stopper) add("warn", where, `Never reached: ${stopper} matches every request first and stops evaluation.`, SRC.custom + "#priority-action-types-and-match-conditions");
      if (is(act, "Redirect") && !settings.redirectUrl && !onlyRules) add("high", where, "Redirect action, but the policy has no redirectUrl; one is required for any Redirect rule.", SRC.settings + "#uri-for-redirect-action");

      for (const c of conds) {
        const v = str(get(c, "matchVariable")).toLowerCase(), op = str(get(c, "operator")).toLowerCase(), neg = get(c, "negateCondition") === true;
        if (v === "remoteaddr" && IP_OPS.has(op)) {
          // Granting access: Allow when it matches, or Block unless it matches. Either way, a forged header gets in.
          const grants = (is(act, "Allow") && !neg) || (!is(act, "Allow") && !is(act, "Log") && neg);
          add(grants ? "high" : "warn", where, grants
            ? "Grants access by RemoteAddr, which comes from X-Forwarded-For: any caller can set that header to an allowed address. Match on SocketAddr instead."
            : "Matches on RemoteAddr (from X-Forwarded-For, which callers set themselves), so a caller can dodge it. SocketAddr is the address that actually connected.", SRC.tag + "#choose-the-right-match-variable");
        }
        if (op === "servicetagmatch" && !neg && is(act, "Allow") && list(get(c, "matchValue")).some(x => /^azurecloud$/i.test(str(x))))
          add("warn", where, "Allows the AzureCloud service tag: every public Azure address, including other customers'. Use the narrowest tag, and add a path or method condition.", SRC.tag + "#considerations");
        if (op === "regex") for (const x of list(get(c, "matchValue")).map(str))
          for (const [re, what] of UNSUPPORTED_RE) if (re.test(x)) add("warn", where, `Regex uses ${what}, which Front Door's engine does not support: ${cut(x, 40)}`, SRC.custom + "#priority-action-types-and-match-conditions");
        if (list(get(c, "matchValue")).some(x => /^\[.*\]$/.test(str(x).trim())))
          add("info", where, "A match value is an ARM template expression; it is shown as written, not evaluated.", SRC.arm);
      }
      const matchAll = conds.length > 0 && conds.every(c => is(get(c, "operator"), "Any") && get(c, "negateCondition") !== true);
      if (enabled && is(act, "Allow")) add(matchAll ? "high" : "info", where, matchAll
        ? "Allows every request: from here on no custom rule, Default Rule Set or bot rule runs."
        : "An Allow skips the Default Rule Set and bot protection for matching requests. Keep its conditions narrow.", SRC.tag + "#allow-traffic-from-a-trusted-azure-service");
      if (enabled && !rate && matchAll && !is(act, "Log") && !stopper) stopper = `rule ${name} (priority ${priority})`;

      let rateText = "";
      if (rate) {
        const mins = get(r, "rateLimitDurationInMinutes") ?? 1, limit = Number(get(r, "rateLimitThreshold"));
        const group = list(get(r, "groupBy")).map(g => str(get(g, "variableName"))).filter(Boolean)[0] || "SocketAddr";
        if (![1, 5].includes(Number(mins))) add("warn", where, `A ${mins}-minute window; Front Door counts over one minute or five.`, SRC.rate + "#configure-a-rate-limit-policy");
        if (Number.isFinite(limit) && limit / Number(mins || 1) < 200) add("info", where, `${limit} requests per ${mins} minute${mins == 1 ? "" : "s"} is a low threshold: counters are per Front Door server, so some requests over it can get through.`, SRC.rate + "#rate-limits-and-azure-front-door-servers");
        if (!is(group, "SocketAddr")) add("info", where, `Counts by ${group}, a preview grouping (Premium only). Learn: keep a per-IP rule alongside it.`, SRC.rate + "#group-rate-limit-traffic-preview");
        rateText = `more than ${Number.isFinite(limit) ? limit : "?"} requests per ${mins} minute${mins == 1 ? "" : "s"}, counted per ${group === "None" ? "rule (all matching requests together)" : group}, among requests where `;
      }
      return { name, priority, enabled, rate, action: act, when: rateText + (conds.length ? conds.map(condition).join(" AND ") : "(no conditions)"), then: action(act, settings.redirectUrl) };
    });
    if (onlyRules) add("info", "policy", "Only custom rules were pasted, so policy mode, state and managed rule sets are not checked.", SRC.settings);

    // Managed rule sets: only reached when no custom rule ended evaluation.
    const sets = list(get(get(props, "managedRules"), "managedRuleSets")).map(m => {
      const type = str(get(m, "ruleSetType")), version = str(get(m, "ruleSetVersion")), act = str(get(m, "ruleSetAction"));
      const exclusions = list(get(m, "exclusions"));
      const overrides = list(get(m, "ruleGroupOverrides"));
      const where = `${type} ${version}`.trim();
      const drs = /defaultruleset/i.test(type), major = parseFloat(version);
      if (drs && major < 2) add("warn", where, `DRS ${version} runs in traditional mode, without anomaly scoring, and lacks the newer signatures. DRS 2.2 is the current version. Upgrade with the CLI, PowerShell or a template, because the portal resets rule overrides and exclusions.`, SRC.drs + "#upgrading-or-changing-ruleset-version");
      if (drs && major >= 2 && is(act, "Log")) add("warn", where, "ruleSetAction is Log: requests that reach the anomaly threshold are only logged, never blocked.", SRC.drs + "#anomaly-scoring");
      for (const x of [...exclusions, ...overrides.flatMap(g => list(get(g, "exclusions"))), ...overrides.flatMap(g => list(get(g, "rules")).flatMap(r => list(get(r, "exclusions"))))])
        if (is(get(x, "selectorMatchOperator"), "EqualsAny")) add("warn", where, `Exclusion with EqualsAny on ${str(get(x, "matchVariable"))}: every such field goes uninspected. Learn: make exclusions as narrow as possible.`, SRC.exclusion + "#operators");
      if (exclusions.length) add("info", where, `${exclusions.length} exclusion${exclusions.length === 1 ? "" : "s"} for the whole rule set; Learn prefers per-rule exclusions.`, SRC.exclusion + "#exclusion-scopes");
      const disabled = overrides.flatMap(g => list(get(g, "rules"))).filter(r => is(get(r, "enabledState"), "Disabled")).length;
      return { type, version, action: act, exclusions: exclusions.length, overrides: overrides.length, disabled };
    });
    if (!onlyRules) {
      if (!sets.some(m => /defaultruleset/i.test(m.type))) add("warn", "managed rules", "No Default Rule Set: only the custom rules inspect traffic, so nothing checks for SQL injection, XSS or the other OWASP attack classes.", SRC.drs + "#default-rule-sets");
      if (!sets.some(m => /botmanager/i.test(m.type))) add("info", "managed rules", "No Bot Manager rule set.", SRC.drs + "#bot-manager-11");
    }

    const order = ["high", "warn", "info"];
    findings.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
    return { sku, settings: onlyRules ? null : settings, rules: out, sets, findings, onlyRules };
  }

  // Every Learn page linked, for `npm run links`.
  const links = () => [...new Set(Object.values(SRC))];
  return { analyze, links, LIMIT };
})();
