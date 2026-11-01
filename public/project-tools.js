// Checks a pasted project file against the release radar: which of its target frameworks,
// packages, Angular version or Azure resources hit an end-of-support date, and when.
//
// Dates are never kept here. They come from releases.json (the same rows the radar and the
// deadline banner show), so a morning run that moves a date moves it here too. What lives here
// is only how to recognise each thing in a file, and the fix Microsoft or Angular names for it.
// It reads text with patterns, not a full XML/JSON/Bicep parser: a project file is matched,
// never executed, and nothing is fetched except releases.json from this site.
window.ProjectTools = (() => {
  const LIMIT = 200000;
  const SOON = 60;
  const LEVELS = { high: 0, warn: 1, info: 2, ok: 3 };

  // Retirements recognised by package or resource type. `row` finds the radar entry by name;
  // if a later run drops that row, the item is still reported as retired rather than going quiet.
  const RETIRED = [
    { id: "functions", row: /in-process/i, subject: "Azure Functions in-process model",
      fix: "Migrate to the isolated worker model (Microsoft.Azure.Functions.Worker)." },
    { id: "servicebus", row: /Service Bus legacy/i, subject: "Legacy Service Bus SDK",
      fix: "Replace it with Azure.Messaging.ServiceBus." },
    { id: "frontdoor", row: /Front Door \(classic\)/i, subject: "Azure Front Door (classic)",
      fix: "Migrate to Front Door Standard or Premium (Microsoft.Cdn/profiles in Bicep or ARM)." }
  ];
  const PACKAGES = new Map([
    ["microsoft.net.sdk.functions", { rule: "functions" }],
    ["microsoft.azure.servicebus", { rule: "servicebus" }],
    ["windowsazure.servicebus", { rule: "servicebus",
      note: "Over SBMP it no longer connects; over AMQP it runs without support or fixes." }]
  ]);

  const daysLeft = (eol, now) => window.Deadlines.daysLeft(eol, now);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  function status(row, now) {
    const d = daysLeft(row.eol, now);
    if (d < 0) return { level: "high", days: d, text: `out of support since ${row.eol}` };
    if (d === 0) return { level: "high", days: d, text: `support ends today (${row.eol})` };
    if (d <= SOON) return { level: "warn", days: d, text: `support ends ${row.eol}, in ${plural(d, "day")}` };
    return { level: "ok", days: d, text: `supported until ${row.eol}` };
  }

  // Radar rows named ".NET 9" or "Angular 20", by major version.
  function byMajor(runtimes, re) {
    const map = new Map();
    for (const r of runtimes) { const m = re.exec(r.name); if (m) map.set(Number(m[1]), r); }
    return map;
  }

  // One major version against its radar rows: tracked, older than all of them, or newer.
  function versioned(subject, major, rows, product, now) {
    const row = rows.get(major);
    if (row) { const s = status(row, now); return { ...s, subject, text: `${row.name} ${s.text}.`, url: row.url, guide: row.guide }; }
    const known = [...rows.keys()];
    if (!known.length) return { level: "info", subject, text: `The radar has no ${product} dates to compare with.` };
    if (major < Math.min(...known)) {
      const newest = rows.get(Math.max(...known));
      return { level: "high", days: -Infinity, subject, url: newest.url,
        text: `${product} ${major} is older than every ${product} version on the radar, so it is out of support. ${newest.name} is current.` };
    }
    return { level: "info", subject, text: `${product} ${major} is newer than anything on the radar: a preview or release candidate.` };
  }

  function framework(tfm, dotnet, now) {
    const t = tfm.toLowerCase();
    let m = /^net(\d+)\.\d+(-[a-z0-9.]+)?$/.exec(t);
    if (m && Number(m[1]) >= 5) return versioned(`Target framework ${tfm}`, Number(m[1]), dotnet, ".NET", now);
    if (/^netcoreapp\d+\.\d+$/.test(t))
      return { level: "high", days: -Infinity, subject: `Target framework ${tfm}`,
        text: ".NET Core is older than every .NET version on the radar, so it is out of support." };
    if (/^netstandard\d+\.\d+$/.test(t))
      return { level: "info", subject: `Target framework ${tfm}`,
        text: "A library contract, not a runtime: support follows the app that loads it." };
    if (/^net[1-4]\d{1,2}$/.test(t))
      return { level: "info", subject: `Target framework ${tfm}`,
        text: ".NET Framework is not on the radar: it is supported as part of Windows. 4.6.2 and later are supported; earlier 4.x versions are not." };
    return { level: "info", subject: `Target framework ${tfm}`, text: "Not a framework this page recognises." };
  }

  function retired(id, runtimes, now, detail) {
    const rule = RETIRED.find(r => r.id === id);
    const row = runtimes.find(r => rule.row.test(r.name));
    let s = row ? status(row, now) : { level: "high", days: -Infinity, text: "retired" };
    // An announced retirement is never "OK", however far off: it is work to schedule.
    if (s.level === "ok") s = { level: "warn", days: s.days, text: `retires ${row.eol}, in ${plural(s.days, "day")}` };
    const note = detail.note ? ` ${detail.note}` : "";
    return { level: s.level, days: s.days, subject: `${rule.subject} (${detail.found})`,
      text: `${s.text[0].toUpperCase()}${s.text.slice(1)}.${note} ${rule.fix}`, url: row?.url, guide: row?.guide };
  }

  // A version range from package.json reduced to its major, only when that is unambiguous.
  function angularMajor(spec) {
    const m = /^\s*[\^~=v]*\s*(\d+)(\.[\dx*]+){0,2}(-[\w.]+)?\s*$/i.exec(spec);
    return m ? Number(m[1]) : null;
  }

  function parseJson(text) { try { const v = JSON.parse(text); return v && typeof v === "object" ? v : null; } catch { return null; } }

  // → { found: [kind], read: [[label, value]], findings: [{level, subject, text, url?, guide?}] }
  function scan(input, runtimes, now = Date.now()) {
    const text = String(input ?? "");
    if (!text.trim()) throw new Error("Paste a project file: .csproj, Directory.Packages.props, packages.config, global.json, package.json, or Bicep, ARM or Terraform.");
    if (text.length > LIMIT) throw new Error(`That is over ${LIMIT.toLocaleString("en-US")} characters, the limit for this tool.`);
    runtimes = Array.isArray(runtimes) ? runtimes : [];
    const dotnet = byMajor(runtimes, /^\.NET (\d+)$/), angular = byMajor(runtimes, /^Angular (\d+)$/);
    const findings = [], read = [], found = new Set();

    // MSBuild: <TargetFramework> and <TargetFrameworks>, semicolon separated.
    const tfms = [], skipped = [];
    for (const m of text.matchAll(/<TargetFrameworks?>([^<]*)<\/TargetFrameworks?>/gi))
      for (const t of m[1].split(";").map(s => s.trim()).filter(Boolean))
        (t.includes("$(") ? skipped : tfms).push(t);
    if (tfms.length || skipped.length) found.add("MSBuild project");
    for (const t of new Set(tfms)) findings.push(framework(t, dotnet, now));
    if (tfms.length) read.push(["Target frameworks", [...new Set(tfms)].join(", ")]);
    if (skipped.length) read.push(["Not resolved", `${skipped.join(", ")} (set elsewhere; paste that file too)`]);

    // NuGet: PackageReference / PackageVersion (central management) / packages.config.
    const packages = new Map();
    for (const m of text.matchAll(/<Package(?:Reference|Version)\b[^>]*?\b(?:Include|Update)\s*=\s*"([^"]+)"/gi)) packages.set(m[1].toLowerCase(), m[1]);
    for (const m of text.matchAll(/<package\s[^>]*?\bid\s*=\s*"([^"]+)"/gi)) packages.set(m[1].toLowerCase(), m[1]);
    if (packages.size) { found.add("NuGet packages"); read.push(["Packages", plural(packages.size, "package")]); }
    for (const [key, name] of packages) {
      const hit = PACKAGES.get(key);
      if (hit) findings.push(retired(hit.rule, runtimes, now, { found: name, note: hit.note }));
    }

    // Infrastructure as code: Front Door classic's resource type, in Bicep/ARM or Terraform.
    const classic = text.match(/Microsoft\.Network\/frontDoors\b/i) || text.match(/\bazurerm_frontdoor\w*/);
    if (classic) { found.add("Infrastructure"); findings.push(retired("frontdoor", runtimes, now, { found: classic[0] })); }

    // JSON: package.json (Angular) and global.json (the .NET SDK).
    const json = parseJson(text);
    if (json) {
      const spec = ["dependencies", "devDependencies", "peerDependencies"]
        .map(k => json[k]?.["@angular/core"]).find(v => typeof v === "string");
      if (spec !== undefined) {
        found.add("package.json"); read.push(["@angular/core", spec]);
        const major = angularMajor(spec);
        findings.push(major == null
          ? { level: "info", subject: "@angular/core", text: `Cannot read one major version from "${spec}". Check the version in your lock file.` }
          : versioned(`@angular/core ${spec}`, major, angular, "Angular", now));
      }
      const sdk = json.sdk?.version;
      if (typeof sdk === "string") {
        found.add("global.json"); read.push([".NET SDK", sdk]);
        const m = /^(\d+)\.\d+\.\d+/.exec(sdk);
        findings.push(m ? versioned(`.NET SDK ${sdk} (global.json)`, Number(m[1]), dotnet, ".NET", now)
          : { level: "info", subject: ".NET SDK", text: `"${sdk}" is not a version this page can read.` });
      }
    }

    if (!found.size) throw new Error("No target frameworks, packages, Angular version or Front Door resources found. Paste a .csproj, Directory.Packages.props, packages.config, global.json, package.json, or Bicep, ARM or Terraform.");
    findings.sort((a, b) => LEVELS[a.level] - LEVELS[b.level] || (a.days ?? Infinity) - (b.days ?? Infinity));
    return { found: [...found], read, findings };
  }

  // One product's major version against the radar, for other tools (the Dockerfile checker reads image tags).
  const PRODUCTS = { ".NET": /^\.NET (\d+)$/, "Node": /^Node (\d+)$/, "Angular": /^Angular (\d+)$/ };
  const support = (product, major, runtimes, subject, now = Date.now()) =>
    versioned(subject, major, byMajor(Array.isArray(runtimes) ? runtimes : [], PRODUCTS[product]), product, now);

  return { scan, angularMajor, support };
})();
