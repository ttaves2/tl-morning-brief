// nuget.config checker: package sources, credentials and package source mapping, with every finding from NuGet's own docs
// (NuGet/docs.microsoft.com-nuget 2c5fff2, read 2026-11-09). XML is read by the API Management checker's parser
// (apim-tools.js, ApimPolicy.parse), loaded rather than copied. A clear-text password is flagged and never shown.
window.NugetConfig = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/nuget/";
  const REF = LEARN + "reference/nuget-config-file";
  const PSM = LEARN + "consume-packages/package-source-mapping";
  const SRC = {
    sources: REF + "#packagesources", creds: REF + "#packagesourcecredentials", apikeys: REF + "#apikeys", config: REF + "#config-section",
    signers: REF + "#trustedsigners-section", mapping: REF + "#package-source-mapping-section", env: REF + "#using-environment-variables",
    syntax: PSM + "#package-pattern-syntax", requirements: PSM + "#package-pattern-requirements", scope: PSM + "#scope-and-limitations",
    defaults: PSM + "#setting-default-sources",
    feeds: LEARN + "concepts/security-best-practices#nuget-feeds", clear: LEARN + "concepts/security-best-practices#nuget-configuration",
    credsPractice: LEARN + "consume-packages/consuming-packages-authenticated-feeds#security-best-practices-for-managing-credentials",
    nu1302: LEARN + "reference/errors-and-warnings/nu1302", nu1507: LEARN + "reference/errors-and-warnings/nu1507"
  };
  const NUGET_ORG = /^https?:\/\/(api\.|www\.)?nuget\.org(\/|$)/i;
  const lc = s => String(s ?? "").toLowerCase();
  const isTrue = v => lc(v).trim() === "true";
  const remote = url => /^https?:\/\//i.test(url);
  // HTTP to this machine (or Docker's name for the host) cannot be intercepted on the way.
  const LOOPBACK = /^http:\/\/(localhost|127(\.\d{1,3}){3}|\[::1\]|host\.docker\.internal)(:\d+)?(\/|$)/i;
  // Values may use %VAR%; $VAR is never expanded ("Having $HOME/NuGetRepository in a configuration file will not resolve").
  const envOnly = v => /^%[^%\s]+%$/.test(v.trim());
  const dollarVar = v => /^\$\{?[A-Za-z_]\w*\}?$/.test(v.trim());
  // Credential element names encode characters XML names cannot hold: a space is _x0020_.
  const decodeName = n => n.replace(/_x([0-9a-f]{4})_/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
  // Shown URLs lose any user:password@ part.
  const safeUrl = u => u.replace(/^(\w+:\/\/)[^/@\s]*@/, "$1…@");
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const quoteList = a => a.map(s => `"${s}"`).join(", ");

  function analyze(text) {
    const input = String(text || "");
    if (!input.trim()) throw new Error("Paste a nuget.config file.");
    let root;
    try { ({ root } = window.ApimPolicy.parse(input)); }
    catch (e) {
      // The parser's own messages speak of a policy.
      const msg = e.message.replace(/Paste a policy.*$/, "Paste a nuget.config file.").replace("; a policy has one.", ".").replace("the policy", "the file");
      throw new Error(`Not XML this tool can read: ${msg}`);
    }
    if (lc(root.name) !== "configuration") throw new Error(`The root element is <${root.name}>; a nuget.config has <configuration>.`);

    const findings = [];
    const add = (level, line, where, msg, url) => findings.push({ level, line, where, text: msg, url });
    const sections = name => root.children.filter(n => lc(n.name) === lc(name));
    const items = name => sections(name).flatMap(s => s.children);
    const attr = (n, a) => { for (const [k, v] of n.attrs) if (lc(k) === lc(a)) return v; return null; };

    // ---- packageSources, in file order: <clear/> drops what came before it, <remove> drops one.
    const sources = new Map();
    let cleared = false;
    for (const n of items("packageSources")) {
      const name = lc(n.name);
      if (name === "clear") { sources.clear(); cleared = true; }
      else if (name === "remove") sources.delete(attr(n, "key") ?? "");
      else if (name === "add") {
        const key = attr(n, "key") ?? "", url = (attr(n, "value") ?? "").trim();
        sources.set(key, { key, url, line: n.line, protocol: attr(n, "protocolVersion"), insecureOk: isTrue(attr(n, "allowInsecureConnections")),
          noTls: isTrue(attr(n, "disableTLSCertificateValidation")), disabled: false, patterns: [], creds: "none" });
      }
    }
    const findSource = key => sources.get(key) ?? [...sources.values()].find(s => lc(s.key) === lc(key));
    for (const n of items("disabledPackageSources")) {
      const s = lc(n.name) === "add" && isTrue(attr(n, "value")) ? findSource(attr(n, "key") ?? "") : null;
      if (s) s.disabled = true;
    }
    const all = [...sources.values()], enabled = all.filter(s => !s.disabled);
    const remotes = enabled.filter(s => remote(s.url));
    const firstSourcesLine = sections("packageSources")[0]?.line ?? root.line;

    if (!sections("packageSources").length) add("warn", root.line, "packageSources", "There is no packageSources section, so this file adds no sources and every source comes from user- and machine-level config files, which differ between machines. NuGet: \"We recommend adding clear elements to ensure no user or machine specific configuration is applied.\"", SRC.clear);
    else if (!cleared) add("warn", firstSourcesLine, "packageSources", "No <clear />, so sources from each developer's user-level and machine-level config files are added to these, and restore can differ between machines. NuGet: \"We recommend adding clear elements to ensure no user or machine specific configuration is applied.\"", SRC.clear);

    for (const s of all) {
      const where = `source "${s.key}"`;
      if (!s.key) add("warn", s.line, "packageSources", "A source has no key, which the mapping and credentials need to refer to it.", SRC.sources);
      if (!s.url) { add("warn", s.line, where, "The source has no value (path or URL).", SRC.sources); continue; }
      if (/^http:\/\//i.test(s.url)) {
        const local = LOOPBACK.test(s.url);
        add(local ? "info" : "high", s.line, where, `${safeUrl(s.url)} is plain HTTP${local ? " to this machine, so nothing on the network can intercept it" : ": packages, and any credentials for it, travel unencrypted and can be swapped by anyone on the path"}. ${s.insecureOk
          ? "allowInsecureConnections=\"true\" turns NuGet's error off; NuGet: \"If you are confident that communication with this source will never be at risk of interception attacks, you can set the value to true\"."
          : "Restore fails with NU1302 from SDK analysis level 9.0.100 (the .NET 9 SDK), and warns with NU1803 before it."}${local ? "" : " Use the HTTPS URL."}`, SRC.nu1302);
      } else if (s.insecureOk && remote(s.url)) add("info", s.line, where, "allowInsecureConnections=\"true\" on an HTTPS source also lets its service index point to HTTP resources without an error (NU1302 scenario 2). Remove it unless the feed needs it.", SRC.nu1302);
      if (s.noTls) add("high", s.line, where, "disableTLSCertificateValidation=\"true\": NuGet will \"ignore any errors related to SSL/TLS certificates, such as expired or self-signed certificates\", so anyone who can intercept the connection can serve packages. Trust the feed's certificate on the machine instead.", SRC.sources);
      if (NUGET_ORG.test(s.url) && !/\/v3\/index\.json$/i.test(s.url)) add("warn", s.line, where, `${s.url} is not nuget.org's current address. NuGet: "the source URL for nuget.org is https://api.nuget.org/v3/index.json".`, SRC.sources);
      else if (remote(s.url) && (s.protocol === "2" || (!s.protocol && !/\.json$/i.test(s.url) && !NUGET_ORG.test(s.url))))
        add("info", s.line, where, `This source uses the NuGet V2 protocol${s.protocol === "2" ? "" : ": protocolVersion defaults to 2 when the URL does not end in .json"}. If the feed has a V3 index.json, point to it.`, SRC.sources);
      if (dollarVar(s.url.split(/[\\/]/)[0])) add("warn", s.line, where, `${s.url} starts with a $ variable, which NuGet does not expand. Use %VAR%, "even on Mac/Linux".`, SRC.env);
    }

    // ---- Credentials: per-source child elements of packageSourceCredentials.
    for (const block of items("packageSourceCredentials")) {
      if (lc(block.name) === "clear") continue;
      const name = decodeName(block.name), s = findSource(name), where = `credentials for "${name}"`;
      const vals = {};
      for (const a of block.children) if (lc(a.name) === "add") vals[lc(attr(a, "key"))] = { value: attr(a, "value") ?? "", line: a.line };
      if (!s) add(cleared ? "warn" : "info", block.line, where, cleared
        ? `No source is named "${name}" here, so these credentials are never used. A space in a source name is written _x0020_ in the element name.`
        : `No source here is named "${name}"; that is fine only if a user- or machine-level config defines it.`, SRC.creds);
      const clear = vals.cleartextpassword, enc = vals.password;
      if (clear && clear.value.trim()) {
        if (envOnly(clear.value)) { if (s) s.creds = "environment variable"; }
        else if (dollarVar(clear.value)) { add("warn", clear.line, where, `ClearTextPassword is a $ variable, which NuGet does not expand: the password sent is that literal text. Write it as %${clear.value.replace(/[${}]/g, "")}%.`, SRC.env); if (s) s.creds = "broken variable"; }
        else {
          add("high", clear.line, where, "A password is written into the file in clear text, so everyone who can read the repository has it (the value is not shown here). NuGet: \"Storing passwords in clear text is strongly discouraged.\" Rotate it, then use a credential provider, or %VARIABLE% with the secret in the build's environment.", SRC.credsPractice);
          if (s) s.creds = "clear text";
        }
      } else if (enc && enc.value.trim()) {
        add("warn", enc.line, where, "An encrypted Password only works for the person who saved it: NuGet: \"Encrypted passwords are only supported on Windows, and only can be decrypted when used on the same machine and via the same user as the original encryption.\" In a shared file, use a credential provider or ClearTextPassword=\"%VARIABLE%\".", SRC.creds);
        if (s) s.creds = "encrypted (this machine only)";
      } else if (s && vals.username) s.creds = "username only";
    }
    for (const n of items("apikeys")) if (lc(n.name) === "add" && (attr(n, "value") ?? "").trim() && !envOnly(attr(n, "value")))
      add("warn", n.line, "apikeys", `A push API key for ${safeUrl(attr(n, "key") ?? "a source")} is stored here (not shown). It is encrypted for one machine and user, so it is no use in a shared file; NuGet 7.6 reads NUGET_API_KEY from the environment instead.`, SRC.apikeys);

    // ---- Package source mapping.
    const mapSections = sections("packageSourceMapping");
    const mapped = mapSections.length > 0 && items("packageSourceMapping").some(n => lc(n.name) === "packagesource");
    const patternOwners = new Map();
    for (const ps of items("packageSourceMapping")) {
      if (lc(ps.name) !== "packagesource") continue;
      const key = attr(ps, "key") ?? "", s = sources.get(key), where = `mapping for "${key}"`;
      if (!s) {
        const near = findSource(key);
        add(near || cleared ? "warn" : "info", ps.line, where, near
          ? `No source is keyed exactly "${key}"; the nearest is "${near.key}". NuGet: "The key must exactly match the key of the package source."`
          : cleared ? `No source is named "${key}", so packages mapped here can never be restored from it.`
          : `No source here is named "${key}"; that is fine only if a user- or machine-level config defines it.`, SRC.mapping);
      }
      for (const p of ps.children) {
        if (lc(p.name) !== "package") continue;
        const pat = (attr(p, "pattern") ?? "").trim();
        if (!pat || (pat.includes("*") && (pat.indexOf("*") !== pat.length - 1))) {
          add("warn", p.line, where, `Pattern "${pat}" is not valid: a prefix pattern "Must end with a *", and anything else is an exact package ID.`, SRC.syntax);
          continue;
        }
        s?.patterns.push(pat);
        const k = lc(pat);
        if (!patternOwners.has(k)) patternOwners.set(k, { pat, keys: [] });
        patternOwners.get(k).keys.push(key);
      }
    }
    // One finding for every pattern mapped to more than one source.
    const shared = [...patternOwners.values()].filter(o => new Set(o.keys).size > 1)
      .map(o => `"${o.pat}" (${[...new Set(o.keys)].join(", ")})`);
    if (shared.length) add("warn", mapSections[0].line, "packageSourceMapping", `${shared.length === 1 ? "A pattern is" : `${shared.length} patterns are`} mapped to more than one source, so those packages can come from any of them: ${shared.slice(0, 5).join("; ")}${shared.length > 5 ? `; and ${shared.length - 5} more` : ""}. NuGet: "this isn't recommended due to the impact on restore predictability". It is acceptable only if you trust every one of those sources.`, SRC.requirements);

    const publicSources = remotes.filter(s => NUGET_ORG.test(s.url));
    if (!mapped && remotes.length > 1) {
      add(publicSources.length ? "high" : "warn", firstSourcesLine, "packageSources", `${plural(remotes.length, "remote source")} (${quoteList(remotes.map(s => s.key))}) and no package source mapping, so any package can come from any of them. NuGet: "When a package exists on multiple sources, it may not be deterministic which source the package will be downloaded from."${publicSources.length
        ? " A package published on nuget.org under one of your private package names can be restored in place of yours (dependency confusion)." : ""} Map each package to its source, or use one feed that upstreams the others. With Central Package Management this is warning NU1507.`, SRC.feeds);
    }
    if (mapped) {
      for (const s of enabled) if (!s.patterns.length) add("info", s.line, `source "${s.key}"`, "No pattern maps to this source, so restore never downloads from it (it is still queried for metadata).", SRC.requirements);
      if (![...patternOwners.keys()].includes("*")) add("info", mapSections[0].line, "packageSourceMapping", "No \"*\" pattern, so every package, \"including transitive packages\", must match a pattern or restore fails. That is the strictest setup; a \"*\" source is the default for everything else.", SRC.defaults);
      if (publicSources.length && remotes.length > publicSources.length)
        add("info", mapSections[0].line, "packageSourceMapping", "The mapping only applies to downloads. Commands that look up metadata, such as dotnet package add and dotnet list package --vulnerable, still \"send the requested package IDs to all configured sources, including public ones\", so the IDs of private packages you look up reach nuget.org too.", SRC.scope);
      const gpf = items("config").find(n => lc(n.name) === "add" && lc(attr(n, "key")) === "globalpackagesfolder");
      if (!gpf) add("info", mapSections[0].line, "packageSourceMapping", "Packages already in the global packages folder skip source lookup, \"and the mappings will be ignored\". NuGet suggests a globalPackagesFolder for the repository, in <config>, to get the full benefit.", SRC.defaults);
    }

    // ---- Signature validation.
    const svm = items("config").find(n => lc(n.name) === "add" && lc(attr(n, "key")) === "signaturevalidationmode");
    if (svm && lc(attr(svm, "value")) === "require" && !items("trustedSigners").some(n => ["author", "repository"].includes(lc(n.name))))
      add("warn", svm.line, "config", "signatureValidationMode is require but there are no trusted signers here. NuGet: the trustedSigners list \"cannot be empty when the user sets signatureValidationMode to require\".", SRC.signers);
    for (const r of items("trustedSigners")) if (lc(r.name) === "repository") {
      const idx = attr(r, "serviceIndex") ?? "";
      if (idx && !/^https:\/\//i.test(idx)) add("warn", r.line, `trusted repository "${attr(r, "name") ?? ""}"`, `serviceIndex ${idx} "has to be a valid https uri".`, SRC.signers);
    }

    const rows = all.map(s => ({ key: s.key, url: safeUrl(s.url), kind: !s.url ? "?" : remote(s.url) ? (NUGET_ORG.test(s.url) ? "public (nuget.org)" : /^http:/i.test(s.url) ? "remote, HTTP" : "remote") : "local folder",
      disabled: s.disabled, patterns: s.patterns, creds: s.creds, line: s.line }));
    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
    return { rows, findings, cleared, mapped, signatures: svm ? lc(attr(svm, "value")) : "accept (default)" };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC };
})();
