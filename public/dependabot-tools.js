// dependabot.yml checker: each update entry in words, with GitHub Docs' Dependabot options reference (github/docs 92ac1df,
// read 2026-11-07) for every finding. YAML is read by the Actions checker's parser (actions-tools.js, ActionsWorkflow.parse);
// a credential written into the file instead of a ${{secrets.NAME}} reference is flagged and never shown.
window.DependabotCheck = (() => {
  const REF = "https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference";
  const SRC = {
    required: REF + "#required-keys", ecosystem: REF + "#package-ecosystem-", directories: REF + "#directories-or-directory--",
    interval: REF + "#interval", cooldown: REF + "#cooldown-", ignore: REF + "#ignore--", insecure: REF + "#insecure-external-code-execution--",
    limit: REF + "#open-pull-requests-limit-", target: REF + "#target-branch-", registries: REF + "#top-level-registries-key",
    auth: REF + "#type-and-authentication-details",
    pinning: "https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions"
  };
  const ECOSYSTEMS = new Set(["apm", "bazel", "bun", "bundler", "cargo", "composer", "conda", "deno", "devcontainers", "docker", "docker-compose", "dotnet-sdk",
    "elm", "github-actions", "gitsubmodule", "gomod", "gradle", "helm", "julia", "maven", "mix", "nix", "npm", "nuget", "opentofu", "pip", "pre-commit",
    "pub", "rust-toolchain", "sbt", "swift", "terraform", "uv", "vcpkg"]);
  // Cooldown's semver-*-days apply only where the reference's table says SemVer-bump days are supported.
  const NO_SEMVER_DAYS = new Set(["bazel", "devcontainers", "docker", "docker-compose", "github-actions", "gitsubmodule", "helm"]);
  const INTERVALS = ["daily", "weekly", "monthly", "quarterly", "semiannually", "yearly", "cron"];
  const SECRET_KEYS = ["password", "token", "key", "auth-key"];
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const list = v => Array.isArray(v) ? v : v == null ? [] : [v];
  const secretRef = v => /^\$\{\{\s*secrets\.[A-Za-z_][A-Za-z0-9_]*\s*\}\}$/.test(String(v).trim());

  function analyze(text) {
    const src = String(text || "");
    if (!src.trim()) throw new Error("Paste a .github/dependabot.yml file.");
    let doc;
    try { doc = window.ActionsWorkflow.parse(src); } catch (e) { throw new Error(`Not YAML this tool can read: ${e.message}`); }
    if (!isObj(doc) || !("updates" in doc || "version" in doc)) throw new Error("This is not a dependabot.yml: there is no version or updates key.");
    const findings = [], rows = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });

    if (String(doc.version) !== "2") add("warn", "version", `version is ${doc.version === undefined ? "missing" : `"${doc.version}"`}; the reference says it is always 2.`, SRC.required);
    const updates = Array.isArray(doc.updates) ? doc.updates.filter(isObj) : [];
    if (!updates.length) add("warn", "updates", "There are no update entries, so Dependabot runs no version updates.", SRC.required);

    // Registries: credentials must come from secrets; unused or undefined names.
    const registries = isObj(doc.registries) ? doc.registries : {};
    for (const [name, r] of Object.entries(registries)) {
      if (!isObj(r)) continue;
      for (const k of SECRET_KEYS) if (r[k] != null && String(r[k]).trim() && !secretRef(r[k])) {
        add("high", `registries.${name}.${k}`, `The ${k} is written into the file, not referenced as a secret, so everyone who can read the repository has it. GitHub: "All sensitive data used for authentication should be stored securely and referenced from that secure location", as \${{secrets.NAME}}. Rotate it. The value is not shown here.`, SRC.auth);
      }
    }
    const used = new Set();

    const seenEco = new Set(), securityOnly = [];
    updates.forEach((u, i) => {
      const eco = String(u["package-ecosystem"] ?? "");
      const dirs = list(u.directories ?? u.directory).map(String);
      const where = `updates[${i}] ${eco || "?"}${dirs.length ? ` ${dirs.join(", ")}` : ""}`;
      seenEco.add(eco);
      if (!eco) add("warn", where, "No package-ecosystem: Dependabot needs one per entry.", SRC.required);
      else if (!ECOSYSTEMS.has(eco)) add("warn", where, `"${eco}" is not a package-ecosystem value in the reference${eco === "yarn" || eco === "pnpm" ? " (yarn and pnpm use npm)" : eco === "actions" || eco === "github" ? " (GitHub Actions is github-actions)" : ""}.`, SRC.ecosystem);
      if (!dirs.length) add("warn", where, "No directory or directories: Dependabot needs one per entry.", SRC.required);
      if (u.directory != null && /[*?[]/.test(String(u.directory))) add("warn", where, `directory "${u.directory}" has a wildcard, which only directories supports.`, SRC.directories);

      const sched = isObj(u.schedule) ? u.schedule : {};
      const interval = String(sched.interval ?? "");
      if (!interval) add("warn", where, "No schedule.interval: every entry must define one, or Dependabot rejects the file.", SRC.interval);
      else if (!INTERVALS.includes(interval)) add("warn", where, `schedule.interval "${interval}" is not one of ${INTERVALS.join(", ")}.`, SRC.interval);
      else if (interval === "cron" && !sched.cronjob) add("warn", where, "interval cron needs a cronjob expression.", SRC.interval);

      const limit = u["open-pull-requests-limit"];
      if (limit !== undefined && Number(limit) === 0) securityOnly.push(where);

      if (String(u["insecure-external-code-execution"] ?? "") === "allow") {
        const regs = list(u.registries);
        if (!["bundler", "mix", "pip"].includes(eco)) add("info", where, `insecure-external-code-execution is supported only by bundler, mix and pip, not ${eco}.`, SRC.insecure);
        else add(regs.length ? "high" : "warn", where, `Dependabot will run code from the manifest during updates. GitHub: this "could allow a compromised package to steal credentials or gain access to configured registries"${regs.length ? `, and this entry uses ${regs.join(", ")}` : ""}.`, SRC.insecure);
      }

      if (isObj(u.cooldown)) {
        const c = u.cooldown;
        if (NO_SEMVER_DAYS.has(eco) && ["semver-major-days", "semver-minor-days", "semver-patch-days"].some(k => k in c))
          add("info", where, `${eco} does not support the semver-*-days cooldown options; only default-days applies to it.`, SRC.cooldown);
        if (Number(c["default-days"]) === 0 && !["semver-major-days", "semver-minor-days", "semver-patch-days"].some(k => Number(c[k]) > 0))
          add("info", where, "default-days 0 removes the default 3-day cooldown, so a version can be proposed on the day it is published. Cooldown never delays security updates.", SRC.cooldown);
      }

      // Ignore rules with only a name skip that dependency for good; one finding per entry, however long the list.
      const whole = list(u.ignore).filter(isObj).filter(ig => ig["dependency-name"] != null && ig.versions == null && ig["update-types"] == null).map(ig => String(ig["dependency-name"]));
      if (whole.includes("*"))
        add("high", where, "ignore dependency-name \"*\" with no versions or update-types ignores every dependency in this entry. The ignore option applies to security updates as well as version updates.", SRC.ignore);
      else if (whole.length)
        add("warn", where, `${whole.length === 1 ? `${whole[0]} is` : `${whole.length} dependencies are`} ignored with no versions or update-types, so entirely${whole.length > 1 ? ` (${whole.slice(0, 4).join(", ")}${whole.length > 4 ? ", …" : ""})` : ""}. The ignore option applies to security updates as well as version updates; add versions or update-types to skip only some releases.`, SRC.ignore);

      if (u["target-branch"] != null) add("info", where, `target-branch ${u["target-branch"]}: version updates use it, but security updates always use the default branch, so this entry's options (labels, groups, ignore…) no longer apply to them.`, SRC.target);

      for (const r of list(u.registries).map(String)) { used.add(r); if (r !== "*" && !(r in registries)) add("warn", where, `registries names ${r}, which the top-level registries key does not define.`, SRC.registries); }
      if (list(u.registries).map(String).includes("*")) Object.keys(registries).forEach(r => used.add(r));

      rows.push({ ecosystem: eco, directories: dirs, interval: interval === "cron" ? `cron ${sched.cronjob || ""}`.trim() : interval, limit: limit === undefined ? "5 (default)" : String(limit),
        cooldown: isObj(u.cooldown) ? Object.entries(u.cooldown).filter(([k]) => /days$/.test(k)).map(([k, v]) => `${k.replace(/-days$/, "")} ${v}d`).join(", ") || "set" : "3 days (default)",
        registries: list(u.registries).map(String), target: u["target-branch"] ? String(u["target-branch"]) : "" });
    });
    if (securityOnly.length) add("info", "open-pull-requests-limit", `${securityOnly.length === updates.length ? "Every entry has" : `${securityOnly.length} of ${updates.length} entries ${securityOnly.length === 1 ? "has" : "have"}`} open-pull-requests-limit 0, which turns version updates off: ${securityOnly.slice(0, 3).join("; ")}${securityOnly.length > 3 ? "; …" : ""}. Security updates still open, under their own fixed limit of 10.`, SRC.limit);
    for (const r of Object.keys(registries)) if (!used.has(r)) add("info", `registries.${r}`, `${r} is defined but no update entry uses it, so Dependabot never authenticates to it.`, SRC.registries);
    if (updates.length && !seenEco.has("github-actions"))
      add("info", "github-actions", "No github-actions entry: the actions your workflows use are never updated. If you pin them to commit SHAs, as GitHub recommends, Dependabot is what moves the pins forward.", SRC.pinning);

    const ORDER = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
    return { rows, findings };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC };
})();
