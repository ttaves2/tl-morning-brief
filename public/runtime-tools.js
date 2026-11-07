// Installed .NET runtimes and SDKs, from `dotnet --list-runtimes`, `dotnet --list-sdks` or `dotnet --info`, checked
// against the release radar: support dates through ProjectTools.support (the rule the project and Dockerfile checkers use),
// and each runtime's highest patch against the radar's latest. Rules read 2026-11-05/06:
// - the .NET support policy: "need the latest patch update installed to qualify for support", patches on Patch Tuesday;
// - Learn's version selection: framework-dependent apps use the latest patch installed of their major.minor;
// - Learn's removal page: "you only need the latest SDK and latest patch version of the runtimes required for your application".
window.DotnetRuntimes = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/dotnet/core/";
  const SRC = {
    policy: "https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core#servicing",
    rollForward: LEARN + "versions/selection#framework-dependent-apps-roll-forward",
    remove: LEARN + "install/remove-runtime-sdk-versions#should-i-remove-a-version",
    uninstallTool: LEARN + "additional-tools/uninstall-tool-overview",
    download: major => `https://dotnet.microsoft.com/en-us/download/dotnet/${major}.0`
  };
  const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
  const parse = v => { const m = VERSION.exec(v); return m && { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] || "", text: v }; };
  const cmp = (a, b) => a.major - b.major || a.minor - b.minor || a.patch - b.patch || (a.pre ? (b.pre ? a.pre.localeCompare(b.pre) : -1) : b.pre ? 1 : 0);

  // Every line shape the three commands print: "Microsoft.NETCore.App 8.0.26 [C:\...]" and "10.0.202 [C:\...]".
  // `dotnet --info` indents them under ".NET runtimes installed:" and ".NET SDKs installed:"; the rest of its output is skipped.
  function read(text) {
    // People often trim the [path] when they paste, so a runtime line needs only its name and version; a bare SDK version
    // counts only under --info's ".NET SDKs installed:" heading, where nothing else can be meant.
    const runtimes = [], sdks = [], bad = [];
    let section = "";
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.trim();
      if (/^\.NET (SDKs|runtimes) installed:?$/i.test(line)) { section = /sdk/i.test(line) ? "sdk" : "runtime"; continue; }
      if (/:$/.test(line)) section = "";
      let m = /^(Microsoft\.[A-Za-z.]+\.App)\s+(\S+)(?:\s+\[(.+)\])?$/.exec(line);
      if (m) { const v = parse(m[2]); if (v) runtimes.push({ name: m[1], ...v, path: m[3] || "" }); else bad.push(line); continue; }
      m = /^(\d+\.\d+\.\d+\S*)(?:\s+\[(.+)\])?$/.exec(line);
      if (m && (m[2] || section === "sdk")) { const v = parse(m[1]); if (v) sdks.push({ ...v, path: m[2] || "" }); else bad.push(line); }
    }
    return { runtimes, sdks, bad };
  }

  const SHORT = { "Microsoft.NETCore.App": ".NET Runtime", "Microsoft.AspNetCore.App": "ASP.NET Core Runtime", "Microsoft.WindowsDesktop.App": "Windows Desktop Runtime" };
  const plural = (n, w) => `${n} ${n === 1 ? w : /(ch|sh|s|x)$/.test(w) ? `${w}es` : `${w}s`}`;

  function analyze(text, radar = [], now = Date.now()) {
    const src = String(text || "");
    if (!src.trim()) throw new Error("Paste the output of dotnet --list-runtimes, dotnet --list-sdks or dotnet --info.");
    if (src.length > 200000) throw new Error("Paste under 200,000 characters.");
    const { runtimes, sdks, bad } = read(src);
    if (!runtimes.length && !sdks.length) throw new Error("No runtimes or SDKs found. Paste what dotnet --list-runtimes, dotnet --list-sdks or dotnet --info prints, such as: Microsoft.NETCore.App 8.0.26 [C:\\Program Files\\dotnet\\shared\\Microsoft.NETCore.App]");
    const findings = [], rows = [];
    const add = (level, subject, msg, url) => findings.push({ level, subject, text: msg, url });
    const latest = new Map();
    for (const r of Array.isArray(radar) ? radar : []) { const m = /^\.NET (\d+)$/.exec(r.name || ""); const v = m && parse(String(r.version || "")); if (v && v.major === +m[1]) latest.set(v.major, v); }
    const supportOf = (major, subject) => window.ProjectTools ? window.ProjectTools.support(".NET", major, radar, subject, now) : { level: "info", text: "Support dates did not load." };

    // One row per runtime and major.minor: apps use its highest patch; the others sit unused.
    const groups = new Map();
    for (const r of runtimes) { const k = `${r.name}|${r.major}.${r.minor}`; (groups.get(k) || groups.set(k, []).get(k)).push(r); }
    const seenMajor = new Set(), behind = new Map();
    for (const list of groups.values()) {
      list.sort(cmp);
      const top = list[list.length - 1], older = list.slice(0, -1), name = SHORT[top.name] || top.name;
      const subject = `${name} ${top.major}.${top.minor}`;
      const s = supportOf(top.major, subject);
      const row = { name: top.name, line: `${top.major}.${top.minor}`, installed: list.map(v => v.text), used: top.text, latest: "", support: s.text, level: s.level };
      if (s.level === "high" || s.level === "warn") {
        if (!seenMajor.has(`s${top.major}`)) {
          seenMajor.add(`s${top.major}`);
          add(s.level, `.NET ${top.major}`, `${s.text} Every ${top.major}.x runtime here (${[...groups.values()].flat().filter(r => r.major === top.major).map(r => `${SHORT[r.name] || r.name} ${r.text}`).join(", ")}) ${s.level === "high" ? "gets no security fixes" : "stops getting security fixes then"}. Move the apps that need it to a supported .NET, then remove it.`, s.url || SRC.policy);
        }
      }
      const want = latest.get(top.major);
      if (want) {
        row.latest = want.text;
        if (top.pre) add("info", subject, `${top.text} is a prerelease build, not a supported release: replace it with ${want.text} or a later release.`, SRC.policy);
        else if (cmp(top, want) < 0 && s.level !== "high") {
          const k = `${top.major}.${top.minor}`;
          (behind.get(k) || behind.set(k, { want, list: [] }).get(k)).list.push(`${name} ${top.text}`);
        }
      } else if (top.pre) add("info", subject, `${top.text} is a prerelease build.`, SRC.policy);
      if (older.length) add("info", subject, `${older.map(v => v.text).join(", ")} ${older.length === 1 ? "is" : "are"} not used: framework-dependent apps run on the highest patch installed, ${top.text}. Learn: you "may safely remove older versions" unless an app pins one with rollForward Disable.`, SRC.remove);
      rows.push(row);
    }

    // One finding per version line behind the radar's latest patch, naming every runtime it covers.
    for (const [line, { want, list }] of behind) {
      const counts = list.map(x => want.patch - parse(x.split(" ").pop()).patch), n = Math.max(...counts);
      const gap = want.minor !== +line.split(".")[1] ? "older than" : `${counts.every(c => c === n) ? "" : "up to "}${plural(n, "patch")} behind`;
      add("warn", `.NET ${line}`, `${list.join(", ")}: ${gap} ${want.text}, the latest on the radar. The .NET support policy: you "need the latest patch update installed to qualify for support", and patches carry the security fixes. Install ${want.text}; framework-dependent apps use it from their next start.`, SRC.download(want.major));
    }

    // SDKs: support by major. The radar has no SDK patch levels, so only the newest SDK's runtime major is compared.
    const sdkMajors = new Map();
    for (const v of sdks) { const k = v.major; (sdkMajors.get(k) || sdkMajors.set(k, []).get(k)).push(v); }
    for (const [major, list] of sdkMajors) {
      list.sort(cmp);
      const subject = `.NET SDK ${major}`;
      const s = supportOf(major, subject);
      rows.push({ name: ".NET SDK", line: `${major}`, installed: list.map(v => v.text), used: list[list.length - 1].text, latest: "", support: s.text, level: s.level });
      if ((s.level === "high" || s.level === "warn") && !seenMajor.has(`s${major}`)) {
        seenMajor.add(`s${major}`);
        add(s.level, subject, `${s.text} Builds on the ${major}.x SDK${list.length === 1 ? "" : "s"} (${list.map(v => v.text).join(", ")}) get no fixes after that: move them to a supported SDK, then remove ${list.length === 1 ? "it" : "them"}.`, s.url || SRC.policy);
      }
      if (list.length > 1) add("info", subject, `${list.length} ${major}.x SDKs. Learn: "you only need the latest SDK" unless a global.json pins an older one; the global.json SDK resolver shows which one a project gets.`, SRC.remove);
    }
    if (bad.length) add("info", "input", `${plural(bad.length, "line")} looked like an install but had no version this tool can read: ${bad.slice(0, 2).join("; ")}${bad.length > 2 ? "; …" : ""}`, SRC.rollForward);
    if (!latest.size && runtimes.length) add("info", "radar", "The radar's .NET versions did not load, so patch levels are not checked.", SRC.policy);

    const ORDER = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
    rows.sort((a, b) => (a.name === ".NET SDK") - (b.name === ".NET SDK") || a.name.localeCompare(b.name) || parseFloat(b.line) - parseFloat(a.line));
    return { rows, findings, counts: { runtimes: runtimes.length, sdks: sdks.length } };
  }

  const links = () => [SRC.policy.split("#")[0], SRC.rollForward.split("#")[0], SRC.remove.split("#")[0], SRC.uninstallTool, SRC.download(8), SRC.download(9), SRC.download(10)];
  return { analyze, read, links, SRC };
})();
