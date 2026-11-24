// web.config checker: ASP.NET (.NET Framework), the ASP.NET Core Module and IIS settings that expose an app. Sources, read
// 2026-11-20: OWASP's .NET Security Cheat Sheet (legacy .NET Framework, Forms authentication), OWASP's HTTP Headers and Session
// Management cheat sheets, Microsoft Threat Intelligence on publicly disclosed machine keys (6 February 2025), the ASP.NET
// team's "Farewell, EnableViewStateMac!" (2014), the trace element reference, IIS's directoryBrowse and httpErrors references,
// Learn's ASP.NET Core web.config, troubleshooting (stdout log) and web host (detailed errors) pages, and the .NET Framework
// lifecycle listing and FAQ. XML is read by the API Management checker's parser (apim-tools.js, ApimPolicy.parse). Secret
// values are never shown.
window.WebConfig = (() => {
  const OWASP = "https://cheatsheetseries.owasp.org/cheatsheets/";
  const LEARN = "https://learn.microsoft.com/en-us/";
  const SRC = {
    framework: `${OWASP}DotNet_Security_Cheat_Sheet.html#legacy-net-framework`,
    forms: `${OWASP}DotNet_Security_Cheat_Sheet.html#forms-authentication`,
    poweredBy: `${OWASP}HTTP_Headers_Cheat_Sheet.html#x-powered-by`,
    versionHeader: `${OWASP}HTTP_Headers_Cheat_Sheet.html#x-aspnet-version`,
    session: `${OWASP}Session_Management_Cheat_Sheet.html#used-vs-accepted-session-id-exchange-mechanisms`,
    machineKey: "https://www.microsoft.com/en-us/security/blog/2025/02/06/code-injection-attacks-using-publicly-disclosed-asp-net-machine-keys/",
    viewStateMac: "https://devblogs.microsoft.com/dotnet/farewell-enableviewstatemac/",
    trace: `${LEARN}previous-versions/dotnet/netframework-4.0/6915t83k(v=vs.100)`,
    directoryBrowse: `${LEARN}iis/configuration/system.webserver/directorybrowse`,
    httpErrors: `${LEARN}iis/configuration/system.webserver/httperrors/`,
    stdout: `${LEARN}aspnet/core/test/troubleshoot-azure-iis#aspnet-core-module-stdout-log-iis`,
    environment: `${LEARN}aspnet/core/host-and-deploy/iis/web-config#set-environment-variables`,
    detailedErrors: `${LEARN}aspnet/core/fundamentals/host/web-host#detailed-errors`,
    lifecycle: `${LEARN}lifecycle/products/microsoft-net-framework`,
    faq: `${LEARN}lifecycle/faq/dotnet-framework`
  };
  const lc = s => String(s ?? "").toLowerCase();
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const day = iso => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
  // Release pipelines fill these in at deployment (#{Key}#, $(Var), __Token__, {{x}}, ${x}, <your-key>), so they are not values.
  const placeholder = v => /#\{|\$\(|\$\{|\{\{|__\w+__|<[^<>]+>|\[[A-Za-z_][\w.]*\]|^\s*$|your[\s_-]?|placeholder|changeme|x{4,}|\*{3,}/i.test(String(v ?? ""));
  const SECRET_KEY = /pass(word|wd)?|pwd|secret|api[-_.]?key|access[-_.]?key|account[-_.]?key|token|sas|signature|credential/i;
  const ABOUT_SECRET = /(header|name|url|uri|path|file|lifetime|expir\w*|timeout|enabled|required|length|minutes|seconds|hours|days|type|mode|format|provider|endpoint|issuer|audience|scheme)$/i;
  const SECRET_IN_STRING = /(?:^|;)\s*(password|pwd|accountkey|sharedaccesskey|sharedaccesssignature|clientsecret)\s*=\s*([^;]*)/i;
  // .NET Framework versions retired before the radar's oldest row, from the lifecycle listing.
  const RETIRED = [["4.6.1", "2022-04-26"], ["4.6", "2022-04-26"], ["4.5.2", "2022-04-26"], ["4.5.1", "2016-01-12"], ["4.5", "2016-01-12"], ["4.0", "2016-01-12"], ["4", "2016-01-12"]];
  const SECTIONS = ["system.web", "system.webServer", "appSettings", "connectionStrings", "location", "machineKey", "aspNetCore"];
  const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };

  function analyze(text, runtimes = [], now = Date.now()) {
    const input = String(text ?? "").replace(/^\uFEFF/, "");
    if (!input.trim()) throw new Error("Paste a web.config file.");
    let root;
    try { ({ root } = window.ApimPolicy.parse(input)); }
    catch (e) { throw new Error(`Not XML this tool can read: ${e.message.replace(/Paste a policy.*$/, "Paste a web.config file.").replace("; a policy has one.", ".").replace("the policy", "the file")}`); }
    // A pasted section on its own (<system.web>…</system.web>) is read as if it sat under <configuration>.
    if (SECTIONS.includes(root.name)) root = { name: "configuration", attrs: new Map(), children: [root], line: root.line, text: "" };
    if (root.name !== "configuration") throw new Error(`The root element is <${root.name}>; a web.config has <configuration>, or paste one section such as <system.web>.`);

    const findings = [], facts = [];
    const add = (level, node, path, msg, url) => findings.push({ level, line: node.line, where: path, text: msg, url });
    const attr = (n, a) => n.attrs.has(a) ? n.attrs.get(a) : null;
    const isTrue = v => /^(true|1)$/i.test(String(v ?? "").trim());
    const isFalse = v => /^false$/i.test(String(v ?? "").trim());
    const transform = [...root.attrs.keys()].some(k => /^xmlns:/.test(k) && /XML-Document-Transform/i.test(root.attrs.get(k)));

    // Every element with its path, skipping what a config transform removes.
    const all = [];
    (function walk(n, path) {
      for (const c of n.children) {
        const t = lc(attr(c, "xdt:Transform"));
        if (transform && t.startsWith("remove")) continue;
        const p = path ? `${path}/${c.name}` : c.name;
        all.push({ node: c, path: p });
        walk(c, p);
      }
    })(root, "");
    const find = name => all.filter(e => e.node.name === name);
    const under = (e, parent) => e.path.split("/").includes(parent);
    if (transform) facts.push(["File", "config transform (xdt): checked for what it sets"]);

    // ---- ASP.NET on .NET Framework (system.web) -------------------------------------------
    const web = find("system.web").length > 0;
    for (const e of find("compilation")) if (isTrue(attr(e.node, "debug")))
      add("warn", e.node, e.path, `debug="true". A site must not run in production with debugging on. Visual Studio's Web.Release.config removes it when publishing (xdt:Transform="RemoveAttributes(debug)"): check the file on the server.`, SRC.framework);
    for (const e of find("customErrors")) if (lc(attr(e.node, "mode")) === "off")
      add("warn", e.node, e.path, `mode="Off": every visitor sees ASP.NET's error details and stack traces. Use On or RemoteOnly with a custom error page.`, SRC.framework);
    for (const e of find("trace").filter(e => under(e, "system.web"))) if (isTrue(attr(e.node, "enabled"))) {
      if (isFalse(attr(e.node, "localOnly"))) add("high", e.node, e.path, `Tracing is on with localOnly="false": the trace viewer (trace.axd) is available from any computer, showing recent requests in detail. Turn tracing off in production.`, SRC.trace);
      else add("warn", e.node, e.path, `Tracing is on. The viewer is local only${attr(e.node, "localOnly") === null ? " (the default)" : ""}, but OWASP says to keep production tracing disabled.`, SRC.framework);
    }
    for (const e of find("pages")) if (isFalse(attr(e.node, "enableViewStateMac")))
      add("high", e.node, e.path, `enableViewStateMac="false". The ASP.NET team: "it is never safe", an attacker may be able to run code on the server, and every runtime since the September 2014 updates refuses it. Remove the attribute.`, SRC.viewStateMac);
    for (const e of find("machineKey")) {
      const fixed = ["validationKey", "decryptionKey"].filter(a => { const v = attr(e.node, a); return v !== null && !/^AutoGenerate/i.test(v.trim()) && !placeholder(v); });
      if (fixed.length) add("high", e.node, e.path, `Fixed ${fixed.join(" and ")} in the file (values not shown). Anyone holding them, from this file, its repository or a copy online, can forge ViewState and run code on the server: Microsoft has seen this attack and over 3,000 publicly disclosed keys. Generate new keys; on a single server, remove the element so ASP.NET generates its own.`, SRC.machineKey);
    }
    for (const e of find("forms").filter(e => under(e, "authentication"))) {
      if (!isTrue(attr(e.node, "requireSSL"))) add("warn", e.node, e.path, `Forms authentication without requireSSL="true": the authentication cookie can be sent over plain HTTP.`, SRC.forms);
      const cookieless = attr(e.node, "cookieless");
      if (cookieless === null) add("info", e.node, e.path, `cookieless is not set (default UseDeviceProfile). OWASP: set cookieless="UseCookies" so tickets never go into URLs.`, SRC.forms);
      else if (lc(cookieless) !== "usecookies") add("warn", e.node, e.path, `cookieless="${cookieless}": the authentication ticket can go into URLs, where logs, history and Referer headers keep it. Set UseCookies.`, SRC.forms);
    }
    for (const e of find("credentials").filter(e => under(e, "forms"))) {
      const users = e.node.children.filter(c => c.name === "user" && attr(c, "password") && !placeholder(attr(c, "password")));
      if (users.length) add(lc(attr(e.node, "passwordFormat")) === "clear" || attr(e.node, "passwordFormat") === null ? "high" : "warn", e.node, e.path,
        `${users.length} user password${users.length === 1 ? "" : "s"} in the file${lc(attr(e.node, "passwordFormat")) === "clear" || attr(e.node, "passwordFormat") === null ? ", in clear text (passwordFormat Clear is the default)" : ` (${attr(e.node, "passwordFormat")} hashes, which are fast to crack)`}. Use a membership store or an identity provider.`, SRC.framework);
    }
    for (const e of find("sessionState")) { const c = attr(e.node, "cookieless"); if (/^(true|useuri|autodetect)$/i.test(String(c ?? "")))
      add("warn", e.node, e.path, `cookieless="${c}": session IDs can go into URLs. OWASP prefers cookies, which can be marked Secure and HttpOnly. Set UseCookies.`, SRC.session); }
    for (const e of find("httpCookies")) if (isFalse(attr(e.node, "httpOnlyCookies")))
      add("warn", e.node, e.path, `httpOnlyCookies="false": page scripts can read the cookies, so an XSS bug can steal sessions.`, SRC.session);
    if (web) {
      const runtime = find("httpRuntime");
      // A transform only changes the base file, which may already turn the header off (as for X-Powered-By below).
      if (!transform && !runtime.some(e => isFalse(attr(e.node, "enableVersionHeader"))))
        add("info", (runtime[0] || find("system.web")[0]).node, (runtime[0] || find("system.web")[0]).path, `ASP.NET sends X-AspNet-Version with its version. OWASP: add <httpRuntime enableVersionHeader="false" />.`, SRC.versionHeader);
      const target = [...find("httpRuntime"), ...find("compilation")].map(e => ({ e, v: attr(e.node, "targetFramework") })).find(t => t.v && /^\d+(\.\d+){0,2}$/.test(t.v.trim()));
      if (target) {
        const v = target.v.trim(), retired = RETIRED.find(([r]) => cmp(v, r) === 0);
        facts.push(["Target framework", `.NET Framework ${v}`]);
        const row = (runtimes || []).find(r => r && r.name === `.NET Framework ${v}`);
        if (retired) add("info", target.e.node, target.e.path, `Targets ${v}, whose runtime lost support on ${day(retired[1])}. The servers must run 4.6.2 or later; Microsoft says apps built for earlier 4.x versions keep running on it without recompiling.`, SRC.faq);
        else if (row) {
          const days = window.Deadlines ? Deadlines.daysLeft(row.eol, now) : null;
          if (days !== null && days <= 365) add(days <= 90 ? "warn" : "info", target.e.node, target.e.path, `Targets ${v}. Servers still on the ${v} runtime lose support on ${day(row.eol)}${days > 0 ? `, in ${days} day${days === 1 ? "" : "s"}` : days === 0 ? ", today" : ""}; 4.8 and 4.8.1 run this app without recompiling.`, SRC.lifecycle);
        }
      }
    }

    // ---- ASP.NET Core Module ----------------------------------------------------------------
    for (const e of find("aspNetCore")) {
      facts.push(["ASP.NET Core Module", `${attr(e.node, "hostingModel") || "inprocess (default)"}${attr(e.node, "processPath") ? `, ${attr(e.node, "processPath")}` : ""}`]);
      if (isTrue(attr(e.node, "stdoutLogEnabled")))
        add("warn", e.node, e.path, `stdoutLogEnabled="true". Learn: there is no limit on the log's size or number of files, so leaving it on can bring the app or server down. Use it only to troubleshoot startup.`, SRC.stdout);
    }
    const launcher = find("aspNetCore").some(e => /%LAUNCHER_PATH%/i.test(attr(e.node, "processPath") || ""));
    for (const e of find("environmentVariable")) {
      const name = attr(e.node, "name") || "", value = attr(e.node, "value") || "";
      if (/^(ASPNETCORE|DOTNET)_ENVIRONMENT$/i.test(name) && lc(value) === "development")
        add("high", e.node, e.path, `${name}=Development: the app runs its development code paths, such as the Developer Exception Page with stack traces and source. Learn: set Development only on staging and testing servers.` +
          (launcher ? " This is the project's own web.config (%LAUNCHER_PATH%): publishing fills in processPath and arguments and copies the rest, this variable included." : ""), SRC.environment);
      if (/^ASPNETCORE_DETAILEDERRORS$/i.test(name) && isTrue(value))
        add("warn", e.node, e.path, `${name}=${value}: the app captures detailed exceptions, as it does in Development.`, SRC.detailedErrors);
    }

    // ---- IIS (system.webServer) ------------------------------------------------------------
    for (const e of find("directoryBrowse")) if (isTrue(attr(e.node, "enabled")))
      add("warn", e.node, e.path, `Directory browsing is on: IIS lists the files of any folder without a default document.`, SRC.directoryBrowse);
    for (const e of find("httpErrors")) if (lc(attr(e.node, "errorMode")) === "detailed")
      add("warn", e.node, e.path, `errorMode="Detailed": IIS sends detailed error information to every browser, not only local ones. Use DetailedLocalOnly (the default) or Custom.`, SRC.httpErrors);
    const server = find("system.webServer");
    if (server.length && !transform) {
      const custom = find("customHeaders").flatMap(e => e.node.children.map(c => ({ c, e })));
      const removed = custom.some(({ c }) => c.name === "remove" && lc(attr(c, "name")) === "x-powered-by");
      const added = custom.find(({ c }) => c.name === "add" && lc(attr(c, "name")) === "x-powered-by");
      if (added) add("info", added.c, `${added.e.path}/add`, `Adds an X-Powered-By header. OWASP: remove all X-Powered-By headers; they tell attackers what to look for.`, SRC.poweredBy);
      else if (!removed) add("info", server[0].node, server[0].path, `IIS sends X-Powered-By: ASP.NET unless it is removed. OWASP: add <remove name="X-Powered-By" /> under httpProtocol/customHeaders.`, SRC.poweredBy);
    }

    // ---- Secrets in the file ---------------------------------------------------------------
    for (const e of find("add").filter(e => under(e, "connectionStrings"))) {
      const m = SECRET_IN_STRING.exec(attr(e.node, "connectionString") || "");
      if (m && m[2].trim() && !placeholder(m[2]))
        add("warn", e.node, e.path, `Connection string "${attr(e.node, "name") || "?"}" has a ${m[1]} in the file (not shown). Use a managed identity or Windows authentication, or load it with a Configuration Builder (.NET Framework 4.7.1+).`, SRC.framework);
    }
    for (const e of find("add").filter(e => under(e, "appSettings"))) {
      const key = attr(e.node, "key") || "", value = attr(e.node, "value") || "";
      // A setting ABOUT a secret (ApiKeyHeader, TokenUrl, PasswordMinLength) holds a name or a number; a secret has digits or length.
      const v = value.trim();
      if (SECRET_KEY.test(key) && !ABOUT_SECRET.test(key) && v.length >= 8 && (/\d/.test(v) || v.length >= 16) && !/\s/.test(v) && !placeholder(v) && !/^(true|false|\d+)$/i.test(v) && !/^https?:\/\/[^@]*$/i.test(v))
        add("warn", e.node, e.path, `App setting "${key}" looks like a secret written into the file (value not shown). Load it from a secret store with a Configuration Builder or an environment variable.`, SRC.framework);
    }

    if (web) facts.unshift(["Kind", find("aspNetCore").length ? "ASP.NET and the ASP.NET Core Module" : "ASP.NET on .NET Framework"]);
    else if (find("aspNetCore").length) facts.unshift(["Kind", "ASP.NET Core on IIS"]);
    else if (server.length) facts.unshift(["Kind", "IIS settings only"]);
    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
    return { findings, facts };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC };
})();
