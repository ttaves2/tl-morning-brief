// Node.js version pins in a repository, checked against the release radar's Node lines (public/releases.json, which the
// morning run refreshes): .nvmrc / .node-version / node -v, .tool-versions and mise.toml, package.json (engines.node,
// volta.node, devEngines.runtime), Dockerfile FROM node:…, actions/setup-node, Azure Pipelines NodeTool@0 / UseNode@1, and
// App Service's linuxFxVersion / WEBSITE_NODE_DEFAULT_VERSION. Ranges are matched with VersionTools (node-semver's rules).
// Sources, read 15 November 2026: nodejs.org "Node.js Releases" (codenames; "Production applications should only use Active
// LTS or Maintenance LTS releases"; from Node 27 every major goes to LTS), actions/setup-node's README ("Supported version
// syntax") and advanced usage (check-latest), docker-library/docs node README (tags), nvm's README (.nvmrc), and Learn's
// "Configure Node.js apps" for App Service (WEBSITE_NODE_DEFAULT_VERSION="~24"; specific versions "aren't guaranteed to be
// available").
window.NodeVersions = (() => {
  const SRC = {
    releases: "https://nodejs.org/en/about/previous-releases",
    setupNode: "https://github.com/actions/setup-node#supported-version-syntax",
    checkLatest: "https://github.com/actions/setup-node/blob/main/docs/advanced-usage.md#check-latest-version",
    docker: "https://github.com/docker-library/docs/blob/master/node/README.md",
    digest: "https://docs.docker.com/reference/cli/docker/image/pull/#pull-an-image-by-digest-immutable-identifier",
    nvm: "https://github.com/nvm-sh/nvm#nvmrc",
    appService: "https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs",
    engines: "https://docs.npmjs.com/cli/v11/configuring-npm/package-json#engines",
    useNode: "https://learn.microsoft.com/en-us/azure/devops/pipelines/tasks/reference/use-node-v1",
    nodeTool: "https://learn.microsoft.com/en-us/azure/devops/pipelines/tasks/reference/node-tool-v0"
  };
  const LIMIT = 200000;
  // LTS codenames, from nodejs.org's release table. A new one (Node 28 and later) is read from the radar's note when it names it.
  const CODENAMES = { argon: 4, boron: 6, carbon: 8, dubnium: 10, erbium: 12, fermium: 14, gallium: 16, hydrogen: 18, iron: 20, jod: 22, krypton: 24, lithium: 26 };
  const NAME_OF = Object.fromEntries(Object.entries(CODENAMES).map(([k, v]) => [v, k[0].toUpperCase() + k.slice(1)]));
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const day = iso => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
  const lineAt = (text, i) => text.slice(0, i).split("\n").length;
  const label = m => NAME_OF[m] ? `Node ${m} (${NAME_OF[m]})` : `Node ${m}`;
  const span = ms => ms.length === 1 ? String(ms[0]) : ms.length === 2 ? `${ms[0]} and ${ms[1]}` : `${ms.slice(0, -1).join(", ")} and ${ms.at(-1)}`;

  // ---- reading the pins ----
  // One line: a version, a range (setup-node reads ranges from these files: 25.x, ^16, >=18.17), or an alias.
  const SINGLE = /^(lts\/[\w*-]+|node|stable|latest|current|\*|iojs[\w.-]*|[v^~<>=\d][\dvxX*.^~<>=| -]*)$/i;
  function pins(text) {
    const out = [], add = (source, kind, raw, index) => out.push({ source, kind, raw: String(raw).trim().replace(/^["']|["']$/g, ""), line: lineAt(text, index) });
    // .nvmrc, .node-version or `node -v`: the whole file is one version (nvm allows # comments).
    const body = text.split("\n").map(l => l.replace(/#.*/, "").trim()).filter(Boolean);
    if (body.length === 1 && SINGLE.test(body[0])) { add(".nvmrc / .node-version", "file", body[0], text.indexOf(body[0])); return out; }

    // .tool-versions (asdf) and mise.toml.
    for (const m of text.matchAll(/^[ \t]*nodejs[ \t]+([^\s#]+)/gm)) add(".tool-versions", "file", m[1], m.index);
    for (const m of text.matchAll(/^[ \t]*node[ \t]*=[ \t]*["']([^"']+)["']/gm)) add("mise.toml", "file", m[1], m.index);

    // package.json: engines.node, volta.node, devEngines.runtime { name: "node" }. Read by pattern so several pasted files work.
    for (const [key, source] of [["engines", "engines.node"], ["volta", "volta.node"]])
      for (const m of text.matchAll(new RegExp(`"${key}"\\s*:\\s*\\{([^{}]*)\\}`, "g"))) {
        const n = /"node"\s*:\s*"([^"]*)"/.exec(m[1]);
        if (n) add(source, key === "engines" ? "engines" : "file", n[1], m.index + m[0].indexOf(n[0]));
      }
    for (const m of text.matchAll(/"runtime"\s*:\s*(\{[^{}]*\}|\[[^\]]*\])/g))
      for (const o of m[1].matchAll(/\{[^{}]*\}/g)) {
        if (!/"name"\s*:\s*"node"/.test(o[0])) continue;
        const v = /"version"\s*:\s*"([^"]*)"/.exec(o[0]);
        if (v) add("devEngines.runtime", "engines", v[1], m.index + m[0].indexOf(o[0]));
      }

    // Dockerfile: FROM node[:tag], with simple ARG defaults substituted.
    const args = Object.create(null);
    const globals = text.split(/^[ \t]*FROM[ \t]+/im, 1)[0];
    for (const m of globals.matchAll(/^[ \t]*ARG[ \t]+(\w+)[ \t]*=[ \t]*["']?([^"'\s]+)/gim)) args[m[1]] = m[2];
    for (const m of text.matchAll(/^[ \t]*FROM[ \t]+(?:--platform=\S+[ \t]+)?(?:docker\.io\/)?(?:library\/)?node((?::[^\s@]+)?(?:@[^\s]+)?)(?:[ \t]+AS[ \t]+\S+)?[ \t]*$/gim)) {
      const ref = m[1].replace(/\$\{?(\w+)\}?/g, (all, name) => args[name] ?? all);
      const kind = /@sha256:[0-9a-f]{64}$/i.test(ref) ? "digest" : ref.includes("@") ? "unknownDigest" : "docker";
      add("Dockerfile FROM", kind, ref.replace(/^:/, "") || "latest", m.index);
    }

    // GitHub Actions: setup-node's node-version (a value, a flow list, or ${{ matrix.x }} / ${{ env.x }}).
    const list = v => v.replace(/^\[|\]$/g, "").split(",").map(s => s.trim()).filter(Boolean);
    const lookup = (name, from) => {
      const flow = new RegExp(`^[ \\t]*${name}:[ \\t]*\\[([^\\]]*)\\]`, "m").exec(text);
      if (flow) return list(flow[1]);
      const block = new RegExp(`^([ \\t]*)${name}:[ \\t]*\\r?\\n((?:\\1[ \\t]+-[^\\n]*\\n?)+)`, "m").exec(text);
      if (block) return [...block[2].matchAll(/-[ \t]*([^#\n]+)/g)].map(x => x[1].trim());
      const scalar = new RegExp(`^[ \\t]*${name}:[ \\t]*([^#\\n]+)`, "m").exec(from === "env" ? text : "");
      return scalar ? [scalar[1].trim()] : [];
    };
    for (const m of text.matchAll(/(?:^[ \t]*(?:-[ \t]*)?|[{,][ \t]*)node-version:[ \t]*(\$\{\{[^}]*\}\}|\[[^\]\n]*\]|[^#\n,}]*)/gm)) {
      let v = m[1].trim();
      if (!v) { const values = lookup("node-version", "matrix"); values.forEach(x => add("setup-node", "actions", x, m.index)); continue; }
      const ref = /^\$\{\{\s*(matrix|env)\.([\w-]+)\s*\}\}$/.exec(v.replace(/^["']|["']$/g, ""));
      if (ref && ref[2] === "node-version") continue; // the matrix's own node-version line is read where it is defined
      if (ref) { const values = lookup(ref[2], ref[1]); if (!values.length) add("setup-node", "unresolved", v, m.index); values.forEach(x => add("setup-node", "actions", x, m.index)); continue; }
      (v.startsWith("[") ? list(v) : [v]).forEach(x => add("setup-node", "actions", x, m.index));
    }

    // Azure Pipelines: NodeTool@0 versionSpec (default 6.x), UseNode@1 version (default 10.x), unless read from a file.
    for (const t of text.matchAll(/task:[ \t]*(NodeTool@0|UseNode@1)/g)) {
      const rest = text.slice(t.index).split("\n").slice(1, 10).join("\n").split(/\n[ \t]*-[ \t]/)[0];
      const v = new RegExp(`^[ \\t]*${t[1] === "NodeTool@0" ? "versionSpec" : "version"}:[ \\t]*([^#\\n]+)`, "m").exec(rest);
      if (v) add(t[1], /\$\(/.test(v[1]) ? "unresolved" : "actions", v[1], t.index);
      else if (!/^[ \t]*versionSource:[ \t]*["']?fromFile/m.test(rest)) add(`${t[1]} (default)`, "actions", t[1] === "NodeTool@0" ? "6.x" : "10.x", t.index);
      if (t[1] === "NodeTool@0") out.push({ deprecated: true, line: lineAt(text, t.index) });
    }

    // App Service: linuxFxVersion NODE|22-lts (or az's NODE:22-lts), and WEBSITE_NODE_DEFAULT_VERSION ~22 on Windows.
    for (const m of text.matchAll(/(?:\b[Nn][Oo][Dd][Ee]\||\bNODE:)(\d+(?:\.\d+)*|lts)(?:-lts)?/g)) add("linuxFxVersion", "appservice", m[1], m.index);
    for (const m of text.matchAll(/WEBSITE_NODE_DEFAULT_VERSION["']?(?:[ \t]*[:=][ \t]*|[^}]*?["']?value["']?[ \t]*:[ \t]*)["']?([~^]?\d[\w.]*)/g))
      add("WEBSITE_NODE_DEFAULT_VERSION", "appservice", m[1], m.index);
    return out;
  }

  // ---- what a pin means: an npm range, or "the newest release" ----
  function meaning(pin, lts) {
    let v = pin.raw.toLowerCase();
    if (pin.kind === "docker") {
      const parts = v.split("-");
      if (/^\d+(\.\d+){0,2}$/.test(parts[0])) {
        if (/^(alpha|rc|nightly)/.test(parts[1] || "")) return { prerelease: v };
        const exact = /^\d+\.\d+\.\d+$/.test(parts[0]);
        return { range: parts[0], exact, floats: !exact };
      }
      if (parts[0] === "lts") return CODENAMES[parts[1]] ? { range: String(CODENAMES[parts[1]]), floats: true } : { range: String(lts[0]), floats: true, alias: "lts" };
      if (CODENAMES[parts[0]]) return { range: String(CODENAMES[parts[0]]), floats: true };
      return { newest: true, floats: true }; // latest, current, or a bare variant such as alpine or bookworm-slim
    }
    if (pin.kind === "appservice") {
      if (v === "lts") return { range: String(lts[0]), alias: "lts" };
      if (/^\d+(\.\d+)?-?lts$/.test(v)) v = v.replace(/-?lts$/, "");
      return { range: v, exact: /^\d+\.\d+\.\d+$/.test(v) };
    }
    if (/^lts\/\*$/.test(v)) return { range: String(lts[0]), alias: "lts", floats: true };
    const back = /^lts\/-(\d+)$/.exec(v);
    if (back) return lts[+back[1]] ? { range: String(lts[+back[1]]), alias: "lts", floats: true } : { unknown: true };
    const code = /^lts\/(\w+)$/.exec(v);
    if (code) return CODENAMES[code[1]] ? { range: String(CODENAMES[code[1]]), floats: true } : { unknown: true };
    if (/^(node|stable|latest|current|\*)$/.test(v)) return { newest: true, floats: true };
    if (/-(nightly|v8-canary|rc)/.test(v)) return { prerelease: v };
    v = v.replace(/^v(?=\d)/, "");
    return { range: v, exact: /^\d+\.\d+\.\d+$/.test(v), floats: !/^\d+\.\d+\.\d+$/.test(v) };
  }

  // The majors a range admits, and whether it admits each line's newest patch. Probes: every major's .0.0 and a high patch,
  // each line's newest version, and every version written in the range itself.
  function admits(range, lines, top) {
    const probes = [];
    for (let m = 0; m <= top + 1; m++) probes.push(`${m}.0.0`, `${m}.999.999`);
    for (const l of lines) probes.push(l.version);
    // A partial version (18.16, ~8.9) admits only its own minors: probe their bottom and top too.
    for (const x of range.matchAll(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/g)) probes.push(`${x[1]}.${x[2] ?? 0}.${x[3] ?? 0}`, `${x[1]}.${x[2] ?? 999}.${x[3] ?? 999}`);
    const rows = VersionTools.check("npm", range, probes.join("\n")).rows;
    const majors = new Set(rows.filter(r => r.match).map(r => +r.input.split(".")[0]));
    const latest = new Set(lines.filter((l, i) => rows[2 * (top + 2) + i].match).map(l => l.major));
    return { majors: [...majors].sort((a, b) => a - b), latest };
  }

  function analyze(text, runtimes, today = new Date()) {
    text = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (!text.trim()) throw new Error("Paste a file that pins Node.js.");
    if (text.length > LIMIT) throw new Error("Keep the input under 200,000 characters.");
    const lines = (runtimes || []).filter(r => r.stack === "node" && /^\d+\.\d+\.\d+$/.test(r.version))
      .map(r => ({ major: +r.version.split(".")[0], version: r.version, eol: r.eol, track: r.track, guide: r.guide, note: r.note }))
      .sort((a, b) => b.major - a.major);
    if (!lines.length) throw new Error("The release radar has no Node lines to check against.");
    for (const l of lines) { const c = /'(\w+)'/.exec(l.note || ""); if (c && !NAME_OF[l.major]) { NAME_OF[l.major] = c[1]; CODENAMES[c[1].toLowerCase()] = l.major; } }
    const top = lines[0].major, byMajor = Object.fromEntries(lines.map(l => [l.major, l]));
    const lts = [...new Set([...lines.filter(l => !/current|alpha/i.test(l.track || "")).map(l => l.major), ...Object.values(CODENAMES)])].filter(m => m <= top).sort((a, b) => b - a);
    const all = pins(text), found = all.filter(p => !p.deprecated);
    const file = /node-version-file:[ \t]*["']?([^"'\s#]+)/.exec(text) || /versionFilePath:[ \t]*["']?([^"'\s#]+)/.exec(text);
    if (!found.length && file) throw new Error(`This reads the Node version from ${file[1]}. Paste that file too (one paste can hold several files).`);
    if (!found.length) throw new Error("No Node.js version found. Paste .nvmrc, .node-version, .tool-versions, package.json, a Dockerfile, a GitHub Actions or Azure Pipelines file, or App Service settings.");

    const findings = [], rows = [], single = [];
    const add = (level, pin, msg, url) => findings.push({ level, line: pin?.line ?? 0, where: pin ? `line ${pin.line} · ${pin.source}` : "pins", text: msg, url });
    let floatingDocker = null, floatingActions = null;
    const ending = new Set();
    for (const pin of found) {
      const row = { line: pin.line, source: pin.source, pin: pin.raw, means: "", status: "" };
      rows.push(row);
      if (pin.kind === "unknownDigest") {
        row.means = "unresolved image digest";
        row.status = "not read";
        add("warn", pin, "Check the resolved image reference. This tool recognizes literal SHA-256 image digests.", SRC.digest);
        continue;
      }
      if (pin.kind === "digest") {
        row.means = "fixed image digest";
        row.status = "check Node inside the image";
        add("info", pin, "Docker pulls the same image for this digest on every rebuild. Run node --version inside the image to check its installed patch. To pick up a fix, update the digest and rebuild.", SRC.digest);
        continue;
      }
      if (pin.kind === "unresolved" || /\$\{|\$\(/.test(pin.raw)) { row.means = "an expression"; row.status = "not read"; add("info", pin, `${pin.raw} is set elsewhere (a variable or matrix this page cannot see). Paste the file that defines it to check that version.`, SRC.setupNode); continue; }
      const what = meaning(pin, lts);
      if (what.unknown) { row.means = "unknown alias"; row.status = "not read"; add("warn", pin, `${pin.raw} is not an LTS name this page knows. Known: ${Object.keys(CODENAMES).map(c => `lts/${c}`).slice(-4).join(", ")}, lts/* and lts/-1.`, SRC.setupNode); continue; }
      if (what.prerelease) { row.means = `prerelease ${what.prerelease}`; row.status = "not for production"; add("warn", pin, `${pin.raw} is a prerelease build (alpha, rc, nightly or canary). Node: "Production applications should only use Active LTS or Maintenance LTS releases."`, SRC.releases); continue; }
      if (what.newest) {
        row.means = "the newest release"; row.status = "moves without a change here";
        add("warn", pin, `${pin.raw} follows the newest Node release, so a new major arrives without anyone choosing it, and it need not be an LTS line. Pin the line you test on, such as ${lines[0].major}${pin.kind === "docker" ? ` (node:${lines[0].major}-alpine and so on)` : ""}.`, pin.kind === "docker" ? SRC.docker : SRC.setupNode);
        continue;
      }
      let r;
      try { r = admits(what.range, lines, top); }
      catch { row.means = "not a version range"; row.status = "not read"; add("warn", pin, `${pin.raw} is not a version or range npm's semver accepts, so tools that read it (setup-node, nvm, npm) may not either.`, SRC.engines); continue; }
      const supported = r.majors.filter(m => byMajor[m]), newer = r.majors.filter(m => m > top), eol = r.majors.filter(m => m < top && !byMajor[m]);
      row.means = what.exact ? `exactly ${what.range}` : r.majors.length === 1 ? `${label(r.majors[0])}, any ${r.majors[0]}.x it allows` : r.majors.length ? `Node ${r.majors[0]}${r.majors.includes(top + 1) ? " and later" : `–${r.majors.at(-1)}`}` : "nothing";
      if (r.majors.length === 1 && pin.kind !== "engines" && found.filter(p => p.line === pin.line).length === 1) single.push({ pin, major: r.majors[0] });
      if (!r.majors.length) { row.status = "matches no release"; add("warn", pin, `${pin.raw} matches no Node release.`, SRC.engines); continue; }
      if (!supported.length && !eol.length) { row.status = "not an LTS line"; add("warn", pin, `${pin.raw} allows only Node ${span(newer)}, newer than any LTS line on the release radar (${top} is the newest). Node: "Production applications should only use Active LTS or Maintenance LTS releases."`, SRC.releases); continue; }
      if (!supported.length) {
        row.status = "end of life";
        const ci = pin.kind === "actions"; // a CI build or test matrix, not what runs in production
        add(ci ? "warn" : "high", pin, `${pin.raw} ${eol.length === 1 ? `is ${label(eol[0])}, which is` : `allows only Node ${span(eol)}, which are`} end of life: it gets no security fixes.${ci ? " CI builds or tests on it; if that is only to cover a line engines still claims, drop the line from both." : ""} The supported lines are ${span(lines.map(l => l.major).reverse())}.`, SRC.releases);
        continue;
      }
      const behind = supported.filter(m => !r.latest.has(m));
      if (behind.length) {
        row.status = `can't reach ${behind.map(m => byMajor[m].version).join(", ")}`;
        add("warn", pin, `${pin.raw} ${what.exact ? "is" : "stops"} below ${behind.map(m => byMajor[m].version).join(" and ")}, the newest ${behind.map(m => `${m}.x`).join(" / ")} on the release radar. Node ships security fixes only in new patch releases, so this pin keeps whatever it already has.`, SRC.releases);
      } else row.status = supported.length === 1 ? `supported until ${day(byMajor[supported[0]].eol)}` : "supported";
      if (eol.length) add("info", pin, `${pin.raw} also allows end-of-life Node ${span(eol)}. ${pin.kind === "engines" ? "npm only warns about engines, but the range says those still work: raise the floor to the oldest line you test on." : "A tool that picks the lowest match would land there."}`, SRC.engines);
      if (supported.length === 1 && !newer.length && !ending.has(supported[0])) {
        const l = byMajor[supported[0]], days = Deadlines.daysLeft(l.eol, today);
        if (days <= 365) ending.add(l.major), add("info", pin, `${label(l.major)} support ends ${day(l.eol)}, in ${days} days. Plan the move to ${top}${l.guide ? " (Node's migration guide is linked)" : ""}.`, l.guide || SRC.releases);
      }
      if (what.exact && pin.kind === "appservice") add("info", pin, `App Service: target the line, not a version. Learn recommends WEBSITE_NODE_DEFAULT_VERSION="~${r.majors[0]}"; "because of potential security risks, these versions aren't guaranteed to be available."`, SRC.appService);
      if (what.floats && pin.kind === "docker") floatingDocker ??= pin;
      if (what.floats && pin.kind === "actions" && pin.source === "setup-node") floatingActions ??= pin;
    }
    const old = all.find(p => p.deprecated);
    if (old) add("info", { line: old.line, source: "NodeTool@0" }, "NodeTool@0 is deprecated; Microsoft points to UseNode@1, which takes the same version syntax in its version input.", SRC.nodeTool);
    const fallback = found.find(p => p.source.endsWith("(default)"));
    if (fallback) add("info", fallback, "No version is set, so the task installs its default: 6.x for NodeTool@0, 10.x for UseNode@1. Set the line you test on.", SRC.useNode);
    if (floatingDocker) add("info", floatingDocker, "A Docker tag like this one moves with each Node release, but an image only picks up the new patch when it is rebuilt from a fresh pull (docker build --pull). Rebuild after a Node security release.", SRC.docker);
    if (floatingActions && !/check-latest:[ \t]*["']?true/.test(text)) add("info", floatingActions, "setup-node takes the runner's cached Node that matches this, which can lag a security release; check-latest: true downloads the newest match instead (slower).", SRC.checkLatest);
    const majors = [...new Set(single.map(s => s.major))];
    if (majors.length > 1 && new Set(single.map(s => s.pin.source)).size > 1) add("info", null, `These pins disagree: ${single.map(s => `${s.pin.source} (line ${s.pin.line}) → ${s.major}`).join(", ")}. CI, the container and local development should run the same line.`, SRC.releases);

    const rank = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => rank[a.level] - rank[b.level] || a.line - b.line);
    return { pins: rows, findings, lines: lines.map(l => ({ major: l.major, version: l.version, eol: l.eol, track: l.track })) };
  }
  const links = () => Object.values(SRC);
  return { analyze, links, SRC, pins };
})();
