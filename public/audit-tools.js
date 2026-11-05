// Vulnerable packages report: the output of `dotnet list package --vulnerable` (JSON or the text table), NuGet audit
// warnings from a restore or build log (NU1901–NU1904), or `npm audit --json`, turned into one list per package: worst
// severity first, direct or transitive, where it is used, each advisory, and the next step. The steps are Learn's
// "Auditing package dependencies" and npm's `npm audit` page. Advisories are matched to the brief's stories by GHSA id.
window.DepAudit = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/nuget/concepts/auditing-packages";
  const SRC = {
    fix: LEARN + "#security-vulnerabilities-found-with-updates", transitive: LEARN + "#transitive-packages",
    none: LEARN + "#security-vulnerabilities-found-with-no-updates", mode: LEARN + "#configuring-nuget-audit",
    list: LEARN + "#dotnet-list-package---vulnerable", suppress: LEARN + "#excluding-advisories",
    npm: "https://docs.npmjs.com/cli/v11/commands/npm-audit"
  };
  const SEVERITIES = ["critical", "high", "moderate", "low", "unknown"];
  const sev = s => { const v = String(s || "").toLowerCase(); return SEVERITIES.includes(v) ? v : v === "medium" ? "moderate" : "unknown"; };
  const worst = list => SEVERITIES.find(s => list.includes(s)) || "unknown";
  const ghsa = url => { const m = /GHSA(-[0-9a-z]{4}){3}/i.exec(String(url)); return m ? "GHSA" + m[0].slice(4).toLowerCase() : ""; };
  const LIMIT = 5000000;

  // One row per ecosystem, package and version. → Map key → { eco, name, version, direct, where: Set, advisories: Map, fix }
  function collector() {
    const rows = new Map();
    return {
      rows,
      add(eco, name, version, direct, where, advisory) {
        const key = `${eco}|${name.toLowerCase()}|${version}`;
        let r = rows.get(key);
        if (!r) rows.set(key, r = { eco, name, version, direct: null, where: new Set(), advisories: new Map(), fix: null, effects: [] });
        // true wins over false, and either over null (a restore warning does not say).
        if (direct === true || (direct === false && r.direct === null)) r.direct = direct;
        if (where) r.where.add(where);
        if (advisory && !r.advisories.has(advisory.url)) r.advisories.set(advisory.url, { ...advisory, id: ghsa(advisory.url) || advisory.url });
        return r;
      }
    };
  }

  function fromDotnetJson(doc, c, notes) {
    if (!/--include-transitive/.test(doc.parameters || ""))
      notes.push({ level: "warn", text: "This list was made without --include-transitive, so only top-level packages are shown. Learn: --include-transitive is not the default, so add it.", url: SRC.list });
    for (const p of doc.projects || []) {
      const proj = String(p.path || "project").split(/[\\/]/).pop();
      for (const f of p.frameworks || []) {
        for (const [list, direct] of [[f.topLevelPackages, true], [f.transitivePackages, false]])
          for (const pkg of list || [])
            for (const v of pkg.vulnerabilities || [])
              c.add("nuget", pkg.id, pkg.resolvedVersion, direct, `${proj} · ${f.framework}`, { url: v.advisoryurl, severity: sev(v.severity) });
      }
    }
  }

  function fromNpmJson(doc, c) {
    for (const v of Object.values(doc.vulnerabilities || {})) {
      const own = (v.via || []).filter(x => x && typeof x === "object");
      if (!own.length) continue;          // vulnerable only through a dependency, which has its own row
      const r = c.add("npm", v.name, v.range ? `affected ${v.range}` : "", !!v.isDirect, (v.nodes || []).join(", ") || null);
      for (const a of own) r.advisories.set(a.url, { url: a.url, id: ghsa(a.url) || a.url, severity: sev(a.severity), title: a.title || "", range: a.range || "", cvss: a.cvss && a.cvss.score || null });
      r.fix = v.fixAvailable;
      r.effects = (v.effects || []).slice();
    }
  }

  // Text: the `dotnet list package --vulnerable` table and/or NU190x warnings anywhere in a log.
  function fromText(text, c, notes) {
    let found = 0, warnings = 0;
    const WARN = /(?:([^\s\\/:]+\.(?:cs|fs|vb)proj)\s*:\s*)?(?:warning|error)\s+(NU190[1-4])\s*:\s*Package '([^']+)' (\S+) has a known (low|moderate|high|critical) severity vulnerability, (https?:\/\/\S+?)(?=\s|$|\[)/gi;
    for (const m of text.matchAll(WARN)) { c.add("nuget", m[3], m[4], null, m[1] || null, { url: m[6], severity: sev(m[5]) }); found++; warnings++; }
    let project = "", framework = "", section = null, last = null;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.replace(/\x1b\[[0-9;]*m/g, "");
      let m;
      if ((m = /Project [`'"]?([^`'"]+?)[`'"]? has the following vulnerable packages/.exec(line))) { project = m[1]; section = null; continue; }
      if ((m = /^\s*\[([^\]]+)\]:/.exec(line))) { framework = m[1]; continue; }
      if (/^\s*Top-level Package\s/.test(line)) { section = "top"; continue; }
      if (/^\s*Transitive Package\s/.test(line)) { section = "transitive"; continue; }
      if (!section) continue;
      if ((m = /^\s*>\s*(\S+)\s+(.*)$/.exec(line))) {
        const t = m[2].trim().split(/\s+/);
        const url = t.pop(), severity = t.pop(), version = t.pop();
        if (!/^https?:/.test(url)) continue;
        last = c.add("nuget", m[1], version, section === "top", [project, framework].filter(Boolean).join(" · ") || null, { url, severity: sev(severity) });
        found++;
      } else if ((m = /^\s+(\w+)\s+(https?:\/\/\S+)\s*$/.exec(line)) && last) {
        last.advisories.set(m[2], { url: m[2], id: ghsa(m[2]) || m[2], severity: sev(m[1]) });
      }
    }
    if (warnings) notes.push({ level: "info", text: "From restore warnings, NuGet only says which package is affected, not whether it is direct or transitive. Restore audits only top-level packages in projects that target below net10.0 (NuGetAuditMode is direct there by default); dotnet list package --vulnerable --include-transitive shows the rest.", url: SRC.mode });
    return found;
  }

  function nextStep(r) {
    if (r.eco === "npm") {
      const f = r.fix;
      if (f === true) return { text: "npm audit fix installs a compatible update.", url: SRC.npm + "#description" };
      if (f && typeof f === "object") return f.isSemVerMajor
        ? { text: `Only through a breaking change: npm audit fix --force would install ${f.name}@${f.version}, outside your stated range (SemVer major). Test before you take it.`, url: SRC.npm + "#force" }
        : { text: `npm audit fix updates ${f.name} to ${f.version}.`, url: SRC.npm + "#description" };
      return { text: "No fix is available yet. npm says some issues need manual review: check the advisory for mitigating factors, or replace the package.", url: SRC.npm + "#description" };
    }
    if (r.direct === true) return { text: "Update it to a version without these advisories: edit the version (or Directory.Packages.props), or run dotnet package update --vulnerable (.NET 10 SDK), which moves every vulnerable package to the first version without known vulnerabilities.", url: SRC.fix };
    if (r.direct === false) return { text: `Find what brings it in with dotnet nuget why <project> ${r.name}. Learn's order: update that top-level package first, then the closest one; failing that, reference the fixed version directly (remove it later) or pin it with Central Package Management's transitive pinning.`, url: SRC.transitive };
    return { text: `Top-level or transitive is not in a restore warning. If it is in your project file, update it there; if not, dotnet nuget why <project> ${r.name} shows what brings it in.`, url: SRC.transitive };
  }

  // → { kind, rows: [{ eco, name, version, direct, where, severity, advisories, next, inBrief }], notes, counts }
  function analyze(text, { brief = [] } = {}) {
    const src = String(text || "").replace(/^﻿/, "").trim();
    if (!src) throw new Error("Paste the output of dotnet list package --vulnerable, a build log with NU190x warnings, or npm audit --json.");
    if (src.length > LIMIT) throw new Error("Paste under 5,000,000 characters.");
    const c = collector(), notes = [];
    let kind = "";
    if (/^[{[]/.test(src)) {
      let doc;
      try { doc = JSON.parse(src); } catch (e) { throw new Error(`This looks like JSON but does not parse: ${e.message}`); }
      if (doc && doc.auditReportVersion !== undefined) {
        if (doc.auditReportVersion !== 2) throw new Error(`npm audit report version ${doc.auditReportVersion} is not supported; npm 7 and later write version 2.`);
        kind = "npm audit"; fromNpmJson(doc, c);
      } else if (doc && Array.isArray(doc.projects)) { kind = "dotnet list package"; fromDotnetJson(doc, c, notes); }
      else if (doc && doc.advisories) throw new Error("This is npm 6's audit format. Run npm audit --json with npm 7 or later.");
      else throw new Error("This JSON is neither dotnet list package --vulnerable --format json nor npm audit --json.");
    } else {
      if (!fromText(src, c, notes)) throw new Error("No vulnerable packages found in this text. Paste dotnet list package --vulnerable output, NU1901–NU1904 warnings, or npm audit --json.");
      kind = /NU190[1-4]/.test(src) ? "NuGet audit warnings" : "dotnet list package";
    }
    const briefIds = brief.map(s => ({ s, ids: new Set((`${s.url} ${s.summary || ""} ${s.title || ""}`.match(/GHSA(-[0-9a-z]{4}){3}/gi) || []).map(x => ghsa(x))) }));
    const rows = [...c.rows.values()].map(r => {
      const advisories = [...r.advisories.values()].sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
      const inBrief = briefIds.filter(b => advisories.some(a => b.ids.has(a.id))).map(b => b.s);
      return { eco: r.eco, name: r.name, version: r.version, direct: r.direct, where: [...r.where], effects: r.effects, severity: worst(advisories.map(a => a.severity)), advisories, next: nextStep(r), inBrief };
    }).sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || (b.direct === true) - (a.direct === true) || a.name.localeCompare(b.name));
    const counts = Object.fromEntries(SEVERITIES.map(s => [s, rows.filter(r => r.severity === s).length]));
    counts.advisories = new Set(rows.flatMap(r => r.advisories.map(a => a.id))).size;
    if (rows.length && rows.some(r => r.eco === "nuget"))
      notes.push({ level: "info", text: "To accept an advisory you have reviewed, add a NuGetAuditSuppress item with its URL. Learn calls it a last resort: it hides that advisory for every package that shares it.", url: SRC.suppress });
    return { kind, rows, notes, counts };
  }

  const links = () => [LEARN, SRC.npm];
  return { analyze, links, SEVERITIES, ghsa };
})();
