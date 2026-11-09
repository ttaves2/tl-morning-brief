// NuGet restore settings in MSBuild files: audit, lock files, versions and Central Package Management. Sources, read 2026-11-09 in
// NuGet's docs source (NuGet/docs.microsoft.com-nuget 2c5fff2): "Auditing package dependencies" (NuGetAudit, NuGetAuditMode with its
// .NET 10 default, NuGetAuditLevel, NU1900-NU1905, NuGetAuditSuppress, the audit-pipeline pattern), "Central Package Management"
// (PackageVersion, VersionOverride, transitive pinning), "PackageReference in project files" (lock files, locked mode, floating
// versions) and errors NU1008, NU1010, NU1011 and NU1604. XML via ApimPolicy.parse (apim-tools.js), loaded rather than copied.
// MSBuild is evaluated only as far as these settings need: last assignment wins, $(Name) self-references are expanded, and a
// Condition is reported rather than evaluated. Imports and the SDK's own props are not seen.
window.RestoreSettings = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/nuget";
  const SRC = {
    audit: `${LEARN}/concepts/auditing-packages`,
    cpm: `${LEARN}/consume-packages/central-package-management`,
    lock: `${LEARN}/consume-packages/package-references-in-project-files#locking-dependencies`,
    floating: `${LEARN}/consume-packages/package-references-in-project-files#floating-versions`,
    nu1008: `${LEARN}/reference/errors-and-warnings/nu1008`,
    nu1010: `${LEARN}/reference/errors-and-warnings/nu1010`,
    nu1011: `${LEARN}/reference/errors-and-warnings/nu1011`,
    nu1604: `${LEARN}/reference/errors-and-warnings/nu1604`,
    msbuild: "https://learn.microsoft.com/en-us/visualstudio/msbuild/msbuild-command-line-reference"
  };
  const AUDIT_CODES = ["NU1900", "NU1901", "NU1902", "NU1903", "NU1904", "NU1905"];
  const SEVERITY = { NU1901: "low", NU1902: "moderate", NU1903: "high", NU1904: "critical" };
  const lc = s => String(s ?? "").toLowerCase();
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const list = a => a.length <= 6 ? a.join(", ") : `${a.slice(0, 6).join(", ")} and ${a.length - 6} more`;
  const codes = v => String(v ?? "").split(/[;,\s]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
  const isTrue = v => lc(v).trim() === "true";

  // Split pasted text into documents, one per <Project> root; other documents are blanked so line numbers stay true.
  function documents(text) {
    // Look for roots with comments blanked out, so a <Project mentioned in a comment does not split a file.
    const blank = s => s.replace(/[^\n]/g, " ");
    const visible = text.replace(/<!--[\s\S]*?-->/g, blank);
    // Only a <Project> at depth 0 starts a file: old-style project files nest <Project>{GUID}</Project> inside ProjectReference.
    const starts = [];
    let depth = 0;
    for (const m of visible.matchAll(/<(\/?)Project(?=[\s>/])[^>]*?(\/?)>/g)) {
      if (m[1]) { depth = Math.max(0, depth - 1); continue; }
      if (depth === 0) starts.push(m.index);
      if (!m[2]) depth++;
    }
    if (!starts.length) throw new Error("No <Project> element found. Paste a .csproj, Directory.Build.props or Directory.Packages.props.");
    return starts.map((s, i) => {
      const from = i === 0 ? 0 : s, to = i + 1 < starts.length ? starts[i + 1] : text.length;
      return blank(text.slice(0, from)) + text.slice(from, to) + blank(text.slice(to));
    });
  }

  function analyze(input) {
    const text = String(input || "").replace(/^﻿/, "");
    if (!text.trim()) throw new Error("Paste a .csproj, Directory.Build.props or Directory.Packages.props.");
    if (text.length > 400000) throw new Error("Keep it under 400,000 characters: a few project files, not a whole repository.");
    if (/<packages[\s>]/.test(text) && !/<Project[\s>/]/.test(text)) throw new Error("This is a packages.config. Audit settings are MSBuild properties in the project; NuGetAuditMode does not apply to packages.config.");
    const docs = documents(text).map((t, i) => {
      let root;
      try { ({ root } = window.ApimPolicy.parse(t)); } catch (e) { throw new Error(`File ${i + 1}: ${e.message}`); }
      if (root.name !== "Project") throw new Error(`File ${i + 1}: the root element is <${root.name}>, not <Project>.`);
      return root;
    });
    const findings = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });
    const attr = (n, a) => { for (const [k, v] of n.attrs) if (lc(k) === lc(a)) return v; return null; };

    // Name each document by what it holds, and order them as MSBuild imports them: Directory.Build.props, then
    // Directory.Packages.props (imported by the SDK's props), then the project, then Directory.Build.targets.
    const kinds = docs.map(root => {
      const all = []; (function walk(n) { for (const c of n.children) { all.push(c); walk(c); } })(root);
      const has = name => all.some(n => n.name === name);
      if (has("PackageVersion") || has("GlobalPackageReference")) return "Directory.Packages.props";
      if (attr(root, "Sdk") || has("TargetFramework") || has("TargetFrameworks") || has("OutputType")) return "project";
      if (has("Target")) return "Directory.Build.targets";
      return "Directory.Build.props";
    });
    const RANK = { "Directory.Build.props": 0, "Directory.Packages.props": 1, project: 2, "Directory.Build.targets": 3 };
    const order = docs.map((root, i) => ({ root, kind: kinds[i], index: i })).sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.index - b.index);
    const NAMES = { project: "project", "Directory.Build.props": "props file", "Directory.Packages.props": "Directory.Packages.props", "Directory.Build.targets": "targets file" };
    const label = d => docs.length === 1 ? NAMES[d.kind] : `${NAMES[d.kind]} (file ${d.index + 1})`;
    const projects = order.filter(d => d.kind === "project");
    if (projects.length > 1) add("info", "files", `${plural(projects.length, "project file")} pasted: their settings are read as one, in the order pasted. Paste one project with its Directory.*.props files for an exact answer.`, SRC.audit);

    // Imports are not followed: say which, since anything they set can change the answer.
    const imports = order.flatMap(d => d.root.children.filter(n => n.name === "Import").map(n => `${attr(n, "Project")} (${label(d)}, line ${n.line})`));
    if (imports.length) add("info", "Import", `Not read here: ${list(imports)}. Settings in an imported file count too; paste it as well, or run dotnet msbuild -getProperty:NuGetAuditMode (and the other names) for the values MSBuild settles on.`, SRC.msbuild);

    // Properties: unconditional assignments in order (last wins, $(Name) expanded); conditional ones kept aside.
    const props = new Map(), conditional = [];
    const items = [];
    for (const d of order) {
      for (const group of d.root.children) {
        const gcond = attr(group, "Condition");
        if (group.name === "PropertyGroup") {
          for (const p of group.children) {
            const cond = attr(p, "Condition") || gcond;
            const prev = props.get(lc(p.name))?.value ?? "";
            const value = p.text.trim().replace(/\$\(\s*([\w.-]+)\s*\)/g, (m, name) => lc(name) === lc(p.name) ? prev : props.get(lc(name))?.value ?? m);
            const at = { value, where: `${label(d)}, line ${p.line}`, name: p.name };
            if (cond) conditional.push({ ...at, cond });
            else props.set(lc(p.name), at);
          }
        } else if (group.name === "ItemGroup") {
          for (const it of group.children) {
            const version = attr(it, "Version") ?? it.children.find(c => c.name === "Version")?.text.trim() ?? null;
            items.push({ type: it.name, include: attr(it, "Include"), update: attr(it, "Update"), version, override: attr(it, "VersionOverride"),
              implicit: isTrue(attr(it, "IsImplicitlyDefined")), cond: attr(it, "Condition") || gcond, where: `${label(d)}, line ${it.line}` });
          }
        }
      }
    }
    const get = name => props.get(lc(name));
    const val = name => get(name)?.value;
    const from = name => get(name)?.where ?? "default";
    const cond = name => conditional.filter(c => lc(c.name) === lc(name));

    // Target frameworks decide NuGetAuditMode's default: all from net10.0, direct before.
    const tfms = codes((val("TargetFrameworks") ?? val("TargetFramework") ?? "").replace(/;/g, " ")).map(lc).filter(t => !t.includes("$("));
    const major = t => { const m = /^net(\d+)\.\d+/.exec(t); return m ? Number(m[1]) : 0; };
    const net10 = tfms.some(t => major(t) >= 10);

    // Audit.
    const audit = val("NuGetAudit") === undefined || !/^\s*false\s*$/i.test(val("NuGetAudit"));
    if (!audit) add("high", from("NuGetAudit"), "NuGetAudit is false: restore no longer checks packages against known vulnerabilities, so a vulnerable package gives no warning at all.", SRC.audit);
    const mode = lc(val("NuGetAuditMode") ?? (tfms.length ? (net10 ? "all" : "direct") : ""));
    if (audit && mode === "direct") {
      if (get("NuGetAuditMode")) add("warn", from("NuGetAuditMode"), "NuGetAuditMode is direct: only packages you reference yourself are audited, not the ones they bring in. Vulnerabilities are often in those transitive packages; all audits both.", SRC.audit);
      else add("warn", "NuGetAuditMode", `Not set, and the default for ${list(tfms)} is direct (all only from net10.0): transitive packages are not audited. Set <NuGetAuditMode>all</NuGetAuditMode>, ideally in Directory.Build.props.`, SRC.audit);
    } else if (audit && !mode) add("info", "NuGetAuditMode", "No target framework in the pasted files: NuGetAuditMode defaults to all if any target is net10.0 or later, and to direct (top-level packages only) otherwise.", SRC.audit);
    const level = lc(val("NuGetAuditLevel") ?? "low");
    if (audit && ["high", "critical"].includes(level)) add("warn", from("NuGetAuditLevel"), `NuGetAuditLevel is ${level}: ${level === "high" ? "moderate and low" : "high, moderate and low"} advisories are not reported.`, SRC.audit);
    else if (audit && level === "moderate") add("info", from("NuGetAuditLevel"), "NuGetAuditLevel is moderate: low-severity advisories are not reported.", SRC.audit);
    const nowarn = codes(val("NoWarn")), hidden = AUDIT_CODES.filter(c => nowarn.includes(c));
    const hiddenSev = hidden.filter(c => SEVERITY[c]);
    if (hiddenSev.length) add(hiddenSev.some(c => c === "NU1903" || c === "NU1904") ? "high" : "warn", from("NoWarn"), `NoWarn includes ${hiddenSev.join(", ")}: restore still finds ${hiddenSev.map(c => SEVERITY[c]).join(", ")} vulnerabilities but says nothing. To accept one advisory you have reviewed, suppress it alone with <NuGetAuditSuppress Include="https://github.com/advisories/…" />.`, SRC.audit);
    const hiddenOther = hidden.filter(c => !SEVERITY[c]);
    const QUIET = { NU1900: "a failure to reach the vulnerability source", NU1905: "an audit source that has no vulnerability data" };
    if (hiddenOther.length) add("info", from("NoWarn"), `NoWarn includes ${hiddenOther.join(", ")}, so ${hiddenOther.map(c => QUIET[c]).join(" and ")} no longer ${hiddenOther.length === 1 ? "shows" : "show"}: an audit that did not run looks like a clean one.`, SRC.audit);
    for (const c of cond("NoWarn")) { const h = AUDIT_CODES.filter(x => codes(c.value).includes(x) && !nowarn.includes(x)); if (h.length) add(h.some(x => x === "NU1903" || x === "NU1904") ? "warn" : "info", c.where, `NoWarn adds ${h.join(", ")} when ${c.cond}: those audit results are hidden in that build.`, SRC.audit); }
    const wae = codes(val("WarningsAsErrors")), wnae = codes(val("WarningsNotAsErrors"));
    if (audit && isTrue(val("TreatWarningsAsErrors"))) {
      const breaking = ["NU1901", "NU1902", "NU1903", "NU1904"].filter(c => !wnae.includes(c) && !nowarn.includes(c));
      if (breaking.length) add("info", from("TreatWarningsAsErrors"), `TreatWarningsAsErrors is true, so an advisory published tomorrow against a package you use fails the build (${breaking.join(", ")} become errors). NuGet's docs suggest <WarningsNotAsErrors>$(WarningsNotAsErrors);NU1901;NU1902;NU1903;NU1904</WarningsNotAsErrors> with a separate audit pipeline that does fail.`, SRC.audit);
    }
    for (const c of [...cond("WarningsAsErrors"), ...cond("WarningsNotAsErrors")]) {
      const base = codes(val(c.name)), h = AUDIT_CODES.filter(x => codes(c.value).includes(x) && !base.includes(x));
      if (h.length) add("info", c.where, `${c.name} adds ${h.join(", ")} only when ${c.cond}: the audit-pipeline pattern from NuGet's docs, if that condition is set where the audit should fail.`, SRC.audit);
    }
    // An Include with ";" defines one item per entry, as MSBuild splits it.
    const suppress = items.filter(i => i.type === "NuGetAuditSuppress" && i.include)
      .flatMap(i => i.include.split(";").map(s => s.trim()).filter(Boolean).map(include => ({ ...i, include })));
    if (suppress.length) add("info", "NuGetAuditSuppress", `${suppress.length} ${suppress.length === 1 ? "advisory" : "advisories"} suppressed${suppress.some(s => s.cond) ? " (some conditionally)" : ""}: ${list(suppress.map(s => s.include.replace(/^https:\/\/github\.com\/advisories\//, "")))}. NuGet calls this a last resort: each one is hidden for every package that shares the advisory. Review them when you update.`, SRC.audit);

    // Versions and Central Package Management.
    const cpm = isTrue(val("ManagePackageVersionsCentrally"));
    const refs = items.filter(i => i.type === "PackageReference" && i.include && !i.implicit);
    const versions = items.filter(i => i.type === "PackageVersion" && i.include);
    const floating = v => /\*/.test(v ?? "");
    const noLower = v => /^\s*\(\s*,/.test(v ?? "");
    if (cpm) {
      const withVersion = refs.filter(r => r.version !== null);
      if (withVersion.length) add("high", withVersion[0].where, `Central Package Management is on, but ${list(withVersion.map(r => r.include))} ${withVersion.length === 1 ? "sets" : "set"} Version on the PackageReference: restore fails with NU1008. Move the version to a PackageVersion item (or use VersionOverride for a deliberate exception).`, SRC.nu1008);
      if (versions.length) {
        const known = new Set(versions.map(v => lc(v.include)));
        const missing = refs.filter(r => r.version === null && r.override === null && !known.has(lc(r.include)));
        if (missing.length) add("high", missing[0].where, `${list(missing.map(r => r.include))} ${missing.length === 1 ? "has" : "have"} no PackageVersion item in the pasted Directory.Packages.props: restore fails with NU1010.`, SRC.nu1010);
      } else add("info", "Directory.Packages.props", "Central Package Management is on, but no PackageVersion items were pasted, so versions are not checked. Paste Directory.Packages.props too.", SRC.cpm);
      const floatVer = versions.filter(v => floating(v.version));
      if (floatVer.length && !isTrue(val("CentralPackageFloatingVersionsEnabled"))) add("high", floatVer[0].where, `${list(floatVer.map(v => `${v.include} ${v.version}`))}: a PackageVersion cannot float under Central Package Management, so restore fails with NU1011.`, SRC.nu1011);
      else if (floatVer.length) add("warn", floatVer[0].where, `${list(floatVer.map(v => `${v.include} ${v.version}`))} ${floatVer.length === 1 ? "floats" : "float"} (CentralPackageFloatingVersionsEnabled is true). NuGet: floating "introduces the possibility for a bad package to be introduced into your build after it has been pushed to a feed".`, SRC.nu1011);
      const overrides = refs.filter(r => r.override !== null);
      if (overrides.length) add(lc(val("CentralPackageVersionOverrideEnabled")) === "false" ? "high" : "info", overrides[0].where, `${list(overrides.map(r => `${r.include} ${r.override}`))} ${overrides.length === 1 ? "overrides" : "override"} the central version with VersionOverride${lc(val("CentralPackageVersionOverrideEnabled")) === "false" ? ", but CentralPackageVersionOverrideEnabled is false, so restore fails" : ": an exception the central file does not show"}.`, SRC.cpm);
      if (!isTrue(val("CentralPackageTransitivePinningEnabled")))
        add("info", "CentralPackageTransitivePinningEnabled", "Transitive pinning is off: a PackageVersion for a package you do not reference directly has no effect, so a vulnerable transitive version cannot be raised from Directory.Packages.props alone. Turning it on pins those too (and a packed library then lists them as dependencies).", SRC.cpm);
    } else if (versions.length) add("info", "ManagePackageVersionsCentrally", "PackageVersion items are pasted but ManagePackageVersionsCentrally is not true in these files, so they are ignored unless it is set elsewhere.", SRC.cpm);
    if (!cpm) {
      const unversioned = refs.filter(r => r.version === null && !r.update);
      // Without a project or Directory.Packages.props, Central Package Management may be switched on in a file not pasted.
      const cpmUnknown = !get("ManagePackageVersionsCentrally") && !projects.length;
      if (unversioned.length) add(cpmUnknown ? "info" : "warn", unversioned[0].where, `${list(unversioned.map(r => r.include))} ${unversioned.length === 1 ? "has" : "have"} no Version${cpmUnknown ? ". If Central Package Management is on in a Directory.Packages.props not pasted here, that is expected; if not," : ":"} restore takes the lowest available version and checks every source on each restore (NU1604).`, SRC.nu1604);
    }
    const lowerless = [...refs, ...versions].filter(r => noLower(r.version));
    if (lowerless.length) add("warn", lowerless[0].where, `${list(lowerless.map(r => `${r.include} ${r.version}`))} ${lowerless.length === 1 ? "has" : "have"} no lower bound: restore takes the lowest version available (NU1604).`, SRC.nu1604);
    const floatRefs = refs.filter(r => floating(r.version) || floating(r.override));
    if (floatRefs.length) add("warn", floatRefs[0].where, `${list(floatRefs.map(r => `${r.include} ${r.version ?? r.override}`))} ${floatRefs.length === 1 ? "floats" : "float"}: a newly published version is picked up without a commit${isTrue(val("RestorePackagesWithLockFile")) ? " (the lock file holds it until restore runs with --force-evaluate)" : ""}.`, SRC.floating);

    // Lock files.
    const lockOn = isTrue(val("RestorePackagesWithLockFile")), lockCond = cond("RestorePackagesWithLockFile").some(c => isTrue(c.value));
    const locked = isTrue(val("RestoreLockedMode")), lockedCond = cond("RestoreLockedMode").filter(c => isTrue(c.value));
    if (!lockOn && !lockCond) add("info", "RestorePackagesWithLockFile", "No lock file: restore can resolve a different package graph tomorrow (a floating version, a newly published lower bound, a deleted version). For an application, set RestorePackagesWithLockFile to true and commit packages.lock.json. (A packages.lock.json already in the project folder is used even without this property.)", SRC.lock);
    else if (!locked && !lockedCond.length) add("info", "RestoreLockedMode", "A lock file is used but locked mode is not set here: if the project's dependencies changed, restore rewrites packages.lock.json instead of failing. In CI, run dotnet restore --locked-mode (or set RestoreLockedMode when a CI property is true).", SRC.lock);
    else if (locked) add("info", from("RestoreLockedMode"), "RestoreLockedMode is true for every build: on a developer's machine, adding or updating a package then fails restore (NU1004) until the lock file is regenerated without locked mode. Conditioning it on CI is the usual pattern.", SRC.lock);

    const row = (name, value, source) => ({ name, value, source });
    const rows = [
      row("NuGetAudit", audit ? "true" : "false", from("NuGetAudit")),
      row("NuGetAuditMode", mode || "direct, or all for net10.0+", get("NuGetAuditMode") ? from("NuGetAuditMode") : tfms.length ? `default for ${list(tfms)}` : "default"),
      row("NuGetAuditLevel", level, from("NuGetAuditLevel")),
      row("NoWarn (audit codes)", hidden.join(", ") || "none", get("NoWarn") ? from("NoWarn") : "—"),
      row("WarningsAsErrors (audit codes)", AUDIT_CODES.filter(c => wae.includes(c)).join(", ") || (isTrue(val("TreatWarningsAsErrors")) ? "all, through TreatWarningsAsErrors" : "none"), get("WarningsAsErrors") ? from("WarningsAsErrors") : from("TreatWarningsAsErrors")),
      row("NuGetAuditSuppress", String(suppress.length), suppress.length ? suppress[0].where : "—"),
      row("ManagePackageVersionsCentrally", cpm ? "true" : "false", from("ManagePackageVersionsCentrally")),
      row("CentralPackageTransitivePinningEnabled", isTrue(val("CentralPackageTransitivePinningEnabled")) ? "true" : "false", from("CentralPackageTransitivePinningEnabled")),
      row("RestorePackagesWithLockFile", lockOn ? "true" : lockCond ? "conditional" : "false", lockCond && !lockOn ? cond("RestorePackagesWithLockFile")[0].where : from("RestorePackagesWithLockFile")),
      row("RestoreLockedMode", locked ? "true" : lockedCond.length ? `when ${lockedCond[0].cond}` : "false", locked ? from("RestoreLockedMode") : lockedCond.length ? lockedCond[0].where : "default")
    ];
    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => rank[a.level] - rank[b.level]);
    return { findings, rows, files: order.map(label), packages: refs.length, cpm, audit, mode, tfms };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC };
})();
