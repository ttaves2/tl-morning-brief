// Azure Functions host.json checker. Rules from Learn's "host.json reference for Azure Functions 2.x" (functionTimeout
// format, extensions, logging, functions, overrides), "Extension bundles" (bundle versions and their support state) and
// "Azure Functions scale and hosting" (default and maximum timeout per plan, the 230-second HTTP limit). Keys are
// compared without case, as .NET configuration reads them. Each setting's app-setting override name
// (AzureFunctionsJobHost__…) comes from AppSettings.flatten, the same flattening the appsettings tool uses.
window.HostJson = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/azure/azure-functions/";
  const HOST = LEARN + "functions-host-json";
  const SRC = {
    version: HOST + "#version", timeout: HOST + "#functiontimeout", extensions: HOST + "#extensions",
    functions: HOST + "#functions", logging: HOST + "#logging", sampling: HOST + "#applicationinsights",
    sql: HOST + "#applicationinsightsdependencytrackingoptions", managed: HOST + "#manageddependency",
    telemetry: HOST + "#telemetrymode", override: HOST + "#override-hostjson-values", sample: HOST + "#sample-hostjson-file",
    bundles: LEARN + "extension-bundles#bundle-versions", preview: LEARN + "extension-bundles#work-with-preview-extension-bundles",
    plans: LEARN + "functions-scale#function-app-timeout-duration", os: LEARN + "functions-scale#operating-system-support",
    retry: LEARN + "functions-bindings-error-pages#retry-policies"
  };
  // Minutes, from the scale page's timeout table. null = unbounded.
  const PLANS = {
    flex: { name: "Flex Consumption", def: 30, max: null },
    premium: { name: "Premium", def: 30, max: null },
    dedicated: { name: "Dedicated (App Service)", def: 30, max: null },
    containerapps: { name: "Container Apps", def: 30, max: null },
    consumption: { name: "Consumption (legacy)", def: 5, max: 10 }
  };
  const KNOWN = ["$schema", "version", "aggregator", "concurrency", "customHandler", "extensions", "extensionBundle", "functions",
    "functionTimeout", "healthMonitor", "logging", "managedDependency", "singleton", "telemetryMode", "watchDirectories", "watchFiles"];
  // Binding sections Learn lists under extensions; at the top level (the 1.x layout) the 2.x+ host does not read them.
  const BINDINGS = ["blobs", "cosmosDb", "durableTask", "eventHub", "eventHubs", "http", "queues", "sendGrid", "serviceBus"];
  const BUNDLE = "Microsoft.Azure.Functions.ExtensionBundle";
  const TABLE_RANGES = ["[4.0.0,5.0.0)", "[4.*,5.0.0)", "[3.3.0,4.0.0)", "[2.*,3.0.0)", "[1.*,2.0.0)"];
  const HTTP_LIMIT = 230;

  const get = (obj, key) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return undefined;
    const k = Object.keys(obj).find(x => x.toLowerCase() === key.toLowerCase());
    return k === undefined ? undefined : obj[k];
  };

  // The value as .NET's TimeSpan.Parse reads it (invariant culture; each form below was tried in PowerShell on 2 November
  // 2026), since that is what the host binds. Learn documents only "[d.]hh:mm:ss"; "-1" is unbounded. The other forms
  // parse too and come back with `form` saying how: a bare number is days, two parts are hh:mm, four are d:hh:mm:ss, and
  // three parts whose first is over 23 are d:hh:mm, so "24:00:00" is 24 days. → { seconds, form? } | { unbounded } | { error }
  function parseTimeSpan(value) {
    const s = String(value).trim();
    if (s === "-1") return { unbounded: true };
    const ok = (d, h, min, sec, form) => h > 23 || min > 59 || sec > 59 ? { error: `"${s}" has hours over 23 or minutes or seconds over 59, which .NET cannot read as a time span.` }
      : { seconds: ((d * 24 + h) * 60 + min) * 60 + sec, ...(form ? { form } : {}) };
    let m;
    if ((m = /^(\d+)$/.exec(s))) return ok(+m[1], 0, 0, 0, "days");
    if ((m = /^(?:(\d+)\.)?(\d+):(\d+):(\d+)(?:\.\d{1,7})?$/.exec(s))) {
      if (!m[1] && +m[2] > 23 && !s.includes(".")) return ok(+m[2], +m[3], +m[4], 0, "d:hh:mm");
      return ok(+(m[1] || 0), +m[2], +m[3], +m[4]);
    }
    if ((m = /^(?:(\d+)\.)?(\d+):(\d+)$/.exec(s))) return ok(+(m[1] || 0), +m[2], +m[3], 0, "hh:mm");
    if ((m = /^(\d+):(\d+):(\d+):(\d+)(?:\.\d{1,7})?$/.exec(s))) return ok(+m[1], +m[2], +m[3], +m[4], "d:hh:mm:ss");
    return { error: `"${s}" is not a time span .NET can read. Learn's format is [d.]hh:mm:ss, for example 00:10:00 for ten minutes.` };
  }
  function words(seconds) {
    const parts = [[86400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]].map(([n, w]) => {
      const k = Math.floor(seconds / n); seconds %= n; return k ? `${k} ${w}${k === 1 ? "" : "s"}` : "";
    }).filter(Boolean);
    return parts.length ? parts.join(" ") : "0 seconds";
  }

  // NuGet interval notation, as the host reads extensionBundle.version: "[4.0.0, 5.0.0)", "[4.*, 5.0.0)", "[4.16.0]",
  // or a bare minimum "4.0.0". → { low, high (highest major allowed; Infinity when open), exact } | null
  function bundleRange(value) {
    const s = String(value).replace(/\s+/g, "");
    const ver = t => { const m = /^(\d+)(?:\.(\d+|\*))?(?:\.(\d+|\*))?$/.exec(t); return m ? [+m[1], m[2] === "*" ? 0 : +(m[2] || 0), m[3] === "*" ? 0 : +(m[3] || 0)] : null; };
    if (!/^[[(]/.test(s)) { const v = ver(s); return v ? { low: v[0], high: Infinity, exact: false } : null; }
    const m = /^([[(])([^,\])]*)(?:,([^\])]*))?([\])])$/.exec(s);
    if (!m) return null;
    if (m[3] === undefined) { const v = ver(m[2]); return v && m[1] === "[" && m[4] === "]" ? { low: v[0], high: v[0], exact: true } : null; }
    const lo = m[2] ? ver(m[2]) : [0, 0, 0], hi = m[3] ? ver(m[3]) : null;
    if (!lo || (m[3] && !hi)) return null;
    let high = Infinity;
    if (hi) high = m[4] === ")" && hi[1] === 0 && hi[2] === 0 ? hi[0] - 1 : hi[0];
    if (high < lo[0]) return null;
    return { low: lo[0], high, exact: false };
  }

  function analyze(text, planKey = "") {
    const src = String(text).replace(/^﻿/, "");
    if (!src.trim()) throw new Error("Paste a host.json file.");
    let doc;
    try { doc = JSON.parse(window.Jsonc.strict(src)); }
    catch (e) { throw new Error(`Not valid JSON, even allowing comments: ${e.message}`); }
    if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error("host.json must be a JSON object.");
    const plan = PLANS[planKey] || null;
    const findings = [];
    const add = (level, what, text, url) => findings.push({ level, what, text, url });
    const summary = [];

    // version
    const version = get(doc, "version");
    if (version === undefined) add("high", "version", `No "version". Learn: "version": "2.0" is required for a function app on the 2.x runtime or later (4.x today).`, SRC.version);
    else if (String(version) !== "2.0") add("high", "version", `"version" is "${version}". The only schema version for 2.x and later is "2.0": there are no schema changes after it.`, SRC.version);
    else summary.push("schema 2.0");

    // functionTimeout
    const rawTimeout = get(doc, "functionTimeout");
    let timeout = null;
    if (rawTimeout !== undefined) {
      timeout = parseTimeSpan(rawTimeout);
      if (timeout.error) add("high", "functionTimeout", timeout.error, SRC.timeout);
      else if (timeout.form === "d:hh:mm") add("high", "functionTimeout", `.NET reads "${rawTimeout}" as ${words(timeout.seconds)}, not hours: with three parts and the first over 23, they are days, hours and minutes. Learn: for a 24-hour timeout write one day, "1.00:00:00" (or "23:59:59").`, SRC.timeout);
      else if (timeout.form === "days") add("warn", "functionTimeout", `A bare number is days to .NET, so "${rawTimeout}" is ${words(timeout.seconds)}. Write it in Learn's [d.]hh:mm:ss form so nobody reads it as minutes.`, SRC.timeout);
      else if (timeout.form) add("info", "functionTimeout", `.NET reads "${rawTimeout}" as ${words(timeout.seconds)} (${timeout.form}). Learn documents only [d.]hh:mm:ss, which says the same thing unambiguously.`, SRC.timeout);
    }
    const consumptionMax = PLANS.consumption.max * 60;
    if (timeout && timeout.unbounded) {
      if (plan && plan.max !== null) add("high", "functionTimeout", `-1 (unbounded) is not allowed on the ${plan.name} plan, where the maximum is ${plan.max} minutes.`, SRC.plans);
      else add("warn", "functionTimeout", `-1 means no time limit. Learn recommends keeping a fixed upper bound${plan ? "" : ", and the Consumption plan allows at most 10 minutes"}.${planKey === "dedicated" ? " On a Dedicated plan, a long timeout also needs Always On." : ""}`, SRC.timeout);
      summary.push("timeout unbounded");
    } else if (timeout && timeout.seconds !== undefined) {
      if (timeout.seconds === 0) add("high", "functionTimeout", "A timeout of zero leaves no time for any execution.", SRC.timeout);
      else if (plan && plan.max !== null && timeout.seconds > plan.max * 60) add("high", "functionTimeout", `${words(timeout.seconds)} is over the ${plan.name} plan's maximum of ${plan.max} minutes.`, SRC.plans);
      else if (!plan && timeout.seconds > consumptionMax) add("warn", "functionTimeout", `${words(timeout.seconds)} is over the Consumption plan's maximum of 10 minutes. Fine on Flex Consumption, Premium, Dedicated and Container Apps; choose your plan above to check it.`, SRC.plans);
      if (planKey === "dedicated" && timeout.seconds > 30 * 60) add("info", "functionTimeout", "On a Dedicated plan, a timeout beyond the default needs the App Service plan set to Always On.", SRC.plans);
      summary.push(`timeout ${words(timeout.seconds)}`);
    } else if (!timeout) summary.push(plan ? `timeout ${plan.def} minutes (the ${plan.name} default)` : "timeout: the plan's default (30 minutes, 5 on Consumption)");
    const effective = timeout && !timeout.error ? (timeout.unbounded ? Infinity : timeout.seconds) : plan ? plan.def * 60 : 30 * 60;
    if (effective > HTTP_LIMIT && !(timeout && timeout.error))
      add("info", "HTTP triggers", `Whatever functionTimeout says, an HTTP-triggered function has 230 seconds to respond (Azure Load Balancer's idle timeout). For longer work, return at once and finish in the background, or use the Durable Functions async pattern.`, SRC.plans);
    if ((planKey === "flex" || planKey === "premium") && effective > 60 * 60)
      add("info", "functionTimeout", "No maximum is enforced on this plan, but an execution gets 60 minutes' grace when the app scales in and 10 minutes during platform updates.", SRC.plans);
    if (planKey === "consumption")
      add("info", "plan", "Consumption is the legacy plan; Learn recommends Flex Consumption for new serverless apps. Linux on Consumption is retiring on 30 September 2028 (Windows is not affected).", SRC.os);

    // extensionBundle
    const bundle = get(doc, "extensionBundle");
    if (bundle && typeof bundle === "object") {
      const id = String(get(bundle, "id") ?? ""), range = get(bundle, "version");
      const preview = id.toLowerCase() === (BUNDLE + ".Preview").toLowerCase();
      if (!id) add("high", "extensionBundle", "The bundle has no id. The GA bundle is " + BUNDLE + ".", SRC.bundles);
      else if (preview) add("warn", "extensionBundle", "This is the preview bundle: Learn says to keep it out of production, and if you must use it there, pin an exact, tested version rather than a range.", SRC.preview);
      else if (id.toLowerCase() !== BUNDLE.toLowerCase()) add("warn", "extensionBundle", `"${id}" is not a bundle id Learn lists. The GA bundle is ${BUNDLE}.`, SRC.bundles);
      if (range === undefined) add("high", "extensionBundle", "The bundle has no version range. Learn's current one is [4.0.0, 5.0.0).", SRC.bundles);
      else {
        const r = bundleRange(range);
        if (!r) add("high", "extensionBundle", `"${range}" is not a version range in NuGet's interval notation, such as [4.0.0, 5.0.0).`, SRC.bundles);
        else {
          const label = r.high === Infinity ? `${r.low}.x and every later major` : r.exact ? `exactly ${String(range).replace(/[[\]\s]/g, "")}` : `up to ${r.high}.x`;
          summary.push(`bundle ${label}`);
          if (r.high < 4) add("warn", "extensionBundle", `"${range}" stays on bundle ${r.high}.x, which is deprecated: it can carry deprecated binding extensions and gets only critical fixes for a limited time. Learn: upgrade to [4.0.0, 5.0.0), then test locally with func start, since extensions can have breaking changes between majors.`, SRC.bundles);
          else if (r.high === Infinity) add("warn", "extensionBundle", `"${range}" has no upper bound, so the host takes the newest bundle of any major, including a future 5.x with breaking changes. Learn recommends a range from its table: [4.0.0, 5.0.0).`, SRC.bundles);
          else if (r.high > 4) add("warn", "extensionBundle", `"${range}" allows bundle ${r.high}.x, which Learn does not list yet. The host always takes the highest version the range allows.`, SRC.bundles);
          else if (!preview && !r.exact && !TABLE_RANGES.includes(String(range).replace(/\s+/g, ""))) add("info", "extensionBundle", `"${range}" is a custom range. It ends up on 4.x, but Learn recommends using its table's range, [4.0.0, 5.0.0), as written.`, SRC.bundles);
          if (r.exact && !preview) add("info", "extensionBundle", "An exact bundle version gets no fixes until you change it. Learn suggests pinning only for the preview bundle; a range keeps you on the latest 4.x.", SRC.bundles);
        }
      }
      add("info", "extensionBundle", "Bundles are for non-.NET languages (JavaScript, Python, Java, PowerShell). A C# app references each binding extension as a NuGet package instead.", SRC.bundles);
    } else summary.push("no extension bundle");

    // Unknown and 1.x-layout keys
    const misplaced = [], unknown = [];
    for (const k of Object.keys(doc)) {
      if (KNOWN.some(x => x.toLowerCase() === k.toLowerCase())) continue;
      if (BINDINGS.some(x => x.toLowerCase() === k.toLowerCase())) misplaced.push(k);
      else if (k.toLowerCase() === "retry") add("warn", "retry", "Retry policies are not a host.json setting in Functions today: they are set per function (an attribute, decorator or function.json), for Cosmos DB, Event Hubs, Kafka and timer triggers. Queue, Blob and Service Bus retries are settings of their binding, under extensions.", SRC.retry);
      else unknown.push(k);
    }
    if (misplaced.length) add("warn", misplaced.join(", "), `${misplaced.join(", ")} ${misplaced.length === 1 ? "is" : "are"} at the top level, as in the 1.x host.json. From 2.x on, binding settings go inside "extensions" (for example "extensions": { "${misplaced[0]}": { … } }); at the top level they are not read.`, SRC.extensions);
    if (unknown.length) add("info", "unknown keys", `${unknown.join(", ")} ${unknown.length === 1 ? "is" : "are"} not on Learn's host.json reference. A misspelt key is ignored without an error, so check the spelling.`, SRC.sample);

    // functions, logging, managedDependency, telemetryMode
    const fns = get(doc, "functions");
    if (Array.isArray(fns) && fns.length) add("warn", "functions", `Only ${fns.join(", ")} will run. Learn: this list is for running locally; in Azure, disable functions with app settings (AzureWebJobs.<name>.Disabled) instead, so a host.json meant for your machine never stops the others in production.`, SRC.functions);
    const logging = get(doc, "logging");
    if (String(get(logging, "fileLoggingMode") ?? "").toLowerCase() === "always") add("warn", "fileLoggingMode", `"always" writes log files in Azure, which Learn says hurts cold start and throughput. The default, debugOnly, writes them only while you debug in the portal; use Application Insights instead.`, SRC.logging);
    const ai = get(logging, "applicationInsights"), sampling = get(ai, "samplingSettings");
    const samplingOn = get(sampling, "isEnabled") !== false && String(get(sampling, "isEnabled")).toLowerCase() !== "false";
    if (samplingOn) {
      const excluded = String(get(sampling, "excludedTypes") ?? "").split(";").map(s => s.trim().toLowerCase());
      const rate = get(sampling, "maxTelemetryItemsPerSecond") ?? 20;
      summary.push(`sampling on (${rate}/s per host)`);
      if (!excluded.includes("request")) add("info", "samplingSettings", `Application Insights sampling is on (a target of ${rate} items per second on each host), and requests are sampled, so some executions won't show in the portal's monitor view. Learn: add "excludedTypes": "Request" to keep every execution.`, SRC.sampling);
    } else summary.push("sampling off");
    if (get(get(ai, "dependencyTrackingOptions"), "enableSqlCommandTextInstrumentation") === true)
      add("warn", "enableSqlCommandTextInstrumentation", "The full text of SQL commands goes to Application Insights (off by default). Any value written into a query rather than passed as a parameter, such as a name or an email address, is stored with your telemetry.", SRC.sql);
    if (get(get(doc, "managedDependency"), "enabled") === true) add("info", "managedDependency", "Managed dependencies work only for PowerShell functions: requirements.psd1 is processed and modules update when a new minor version is released.", SRC.managed);
    if (String(get(doc, "telemetryMode") ?? "").toLowerCase() === "opentelemetry") add("info", "telemetryMode", "OpenTelemetry output is in preview. Logs and traces then go to OpenTelemetry endpoints instead of the standard Application Insights output.", SRC.telemetry);

    // Each leaf, with the app setting that overrides it.
    const settings = window.AppSettings ? window.AppSettings.flatten(src).filter(e => e.key !== "$schema")
      .map(e => ({ key: e.key, value: e.value, name: "AzureFunctionsJobHost__" + e.key.replace(/:/g, "__") })) : [];
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level));
    return { findings, summary, settings, plan };
  }
  const LEVELS = ["high", "warn", "info"];

  const links = () => [HOST, LEARN + "extension-bundles", LEARN + "functions-scale", LEARN + "functions-bindings-error-pages"];
  return { parseTimeSpan, bundleRange, analyze, links, PLANS, SRC };
})();
