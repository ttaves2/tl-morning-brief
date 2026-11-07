// `ng version` output checked the way Angular itself checks it. Rules, read 2026-11-07:
// - Node.js: the Angular CLI's own check (angular-cli packages/angular/cli/bin/version.js and ng.js, f52fb53), ported below;
// - TypeScript: @angular/compiler-cli's typescript peer range, which its checkVersion() enforces with "The Angular Compiler
//   requires TypeScript >=… and <… but … was found instead";
// - RxJS: @angular/core's rxjs peer range; framework packages: each peer-depends on exactly the same @angular/core version;
// - the ranges per minor come from the npm registry (engines.node of @angular/core and @angular/cli, the peers above), because
//   angular.dev's compatibility table had no 22.1 or 22.2 rows that day. A newer minor is reported as not in this table.
// Support dates and the latest patch come from the release radar (ProjectTools.support, the radar's "Angular N" version).
window.NgVersion = (() => {
  const SRC = {
    versions: "https://angular.dev/reference/versions#actively-supported-versions",
    releases: "https://angular.dev/reference/releases",
    update: "https://angular.dev/update-guide",
    cliNode: "https://github.com/angular/angular-cli/blob/main/packages/angular/cli/bin/version.js",
    tsCheck: "https://github.com/angular/angular/blob/main/packages/compiler-cli/src/typescript_support.ts"
  };
  const RXJS = "^6.5.3 || ^7.4.0";
  // minor → [engines.node, typescript peer]
  const NODE_18 = "^18.19.1 || ^20.11.1 || >=22.0.0", NODE_20 = "^20.19.0 || ^22.12.0 || >=24.0.0", NODE_22 = "^22.22.3 || ^24.15.0 || >=26.0.0";
  const COMPAT = {
    "18.0": [NODE_18, ">=5.4 <5.5"], "18.1": [NODE_18, ">=5.4 <5.6"], "18.2": [NODE_18, ">=5.4 <5.6"],
    "19.0": [NODE_18, ">=5.5 <5.7"], "19.1": [NODE_18, ">=5.5 <5.8"], "19.2": [NODE_18, ">=5.5 <5.9"],
    "20.0": [NODE_20, ">=5.8 <5.9"], "20.1": [NODE_20, ">=5.8 <5.9"], "20.2": [NODE_20, ">=5.8 <6.0"], "20.3": [NODE_20, ">=5.8 <6.0"],
    "21.0": [NODE_20, ">=5.9 <6.0"], "21.1": [NODE_20, ">=5.9 <6.0"], "21.2": [NODE_20, ">=5.9 <6.1"],
    "22.0": [NODE_22, ">=6.0 <6.1"], "22.1": [NODE_22, ">=6.0 <6.1"], "22.2": [NODE_22, ">=6.0 <6.1"]
  };
  const FRAMEWORK = new Set(["animations", "common", "compiler", "compiler-cli", "core", "elements", "forms", "language-service", "localize",
    "platform-browser", "platform-browser-dynamic", "platform-server", "router", "service-worker", "upgrade"].map(n => `@angular/${n}`));
  const VER = /^v?(\d+)\.(\d+)\.(\d+)([-+][0-9A-Za-z.+-]*)?$/;
  const parse = v => { const m = VER.exec(String(v || "").trim()); return m && { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] || "", text: String(v).trim().replace(/^v/, "") }; };
  const inRange = (range, v) => window.VersionTools.check("npm", range, [v]).rows[0].match;

  // The Angular CLI's Node.js check, as bin/version.js does it: strip ^~<>= from engines.node, split on ||.
  // Supported: same major and at least that minor.patch. Runnable with a warning: a major above the newest listed, or an odd
  // major between the oldest and newest. Anything else: the CLI prints an error and exits with code 3.
  function nodeCheck(engines, node) {
    const list = engines.replace(/[\^~<>=]/g, "").split("||").map(s => s.trim());
    const [M, m, p] = node.split(".", 3).map(Number);
    for (const v of list) {
      const [a, b, c] = v.split(".", 3).map(Number);
      if ((a === M && m === b && p >= c) || (a === M && m > b)) return "supported";
    }
    const min = Number(list[0].split(".")[0]), max = Number(list[list.length - 1].split(".")[0]);
    if (M > max || (M > min && M % 2 === 1)) return "untested";
    return "refused";
  }

  // Both layouts: "Angular CLI: 20.3.5" / "Angular CLI       : 22.0.4" headers, the box table (│ name │ installed │ requested │)
  // or plain "name   version" rows, and the older "Angular: 20.3.4" line followed by "... animations, common, …".
  function read(text) {
    const head = {}, pkgs = new Map();
    let angularGroup = null;
    for (const raw of String(text).split(/\r?\n/)) {
      const line = raw.replace(/[│┃|]/g, " ").replace(/^[\s>`]+|\s+$/g, "");
      let m = /^(Angular CLI|Angular|Node(?:\.js)?|Package Manager|Operating System|OS)\s*:\s*(.+)$/.exec(line);
      if (m) {
        const key = { "Angular CLI": "cli", Angular: "angular", Node: "node", "Node.js": "node", "Package Manager": "pm", "Operating System": "os", OS: "os" }[m[1]];
        head[key] = m[2].trim();
        angularGroup = key === "angular" ? parse(m[2].split(/\s/)[0]) : null;
        continue;
      }
      m = /^\.\.\.\s+(.+)$/.exec(line);
      if (m && angularGroup) { for (const n of m[1].split(",").map(s => s.trim()).filter(Boolean)) pkgs.set(`@angular/${n}`, angularGroup.text); continue; }
      m = /^(@?[a-z0-9][\w.-]*(?:\/[\w.-]+)?)\s+(\d+\.\d+\.\d+\S*|<error>)(?:\s+(?:\(.*\)|\S+))?$/.exec(line);
      if (m && !/^\d/.test(m[1])) pkgs.set(m[1], m[2]);
    }
    return { head, pkgs };
  }

  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  function analyze(text, radar = [], now = Date.now()) {
    const src = String(text || "");
    if (!src.trim()) throw new Error("Paste the output of ng version.");
    if (src.length > 200000) throw new Error("Paste under 200,000 characters.");
    const { head, pkgs } = read(src);
    const core = parse(pkgs.get("@angular/core") || (head.angular && head.angular.split(/\s/)[0]));
    if (!core && !head.cli) throw new Error("No Angular versions found. Paste what ng version prints in your project folder: the Angular CLI, Node.js and package lines.");
    const findings = [];
    const add = (level, subject, msg, url) => findings.push({ level, subject, text: msg, url });
    const cli = parse(head.cli), node = parse((head.node || "").split(/\s/)[0]);
    const ts = parse(pkgs.get("typescript")), rxjs = parse(pkgs.get("rxjs"));
    const key = v => v && `${v.major}.${v.minor}`;
    const rules = core && COMPAT[key(core)];

    if (!core) add("info", "@angular/core", "ng version printed no framework packages: run it inside the project folder, after npm install, to see them.", SRC.update);
    if (core) {
      const s = window.ProjectTools ? window.ProjectTools.support("Angular", core.major, radar, `Angular ${core.major}`, now) : null;
      if (s && (s.level === "high" || s.level === "warn")) add(s.level, `Angular ${core.major}`, `${s.text} After that, the Angular team ships no more fixes for it, security fixes included: move up with ng update, one major at a time.`, s.url || SRC.releases);
      const row = (Array.isArray(radar) ? radar : []).find(r => r.name === `Angular ${core.major}`), latest = row && parse(row.version);
      if (latest && latest.major === core.major && !core.pre && (core.minor < latest.minor || (core.minor === latest.minor && core.patch < latest.patch)) && !(s && s.level === "high"))
        add("warn", "@angular/core", `${core.text} is older than ${latest.text}, the latest ${core.major}.x on the release radar. Fixes, security fixes included, ship only in new releases: ng update @angular/core@${core.major} @angular/cli@${core.major}.`, SRC.update);
      if (core.pre) add("info", "@angular/core", `${core.text} is a prerelease.`, SRC.releases);
      if (!rules) add("info", "@angular/core", `${key(core)} is not in this tool's table (Angular 18.0 to 22.2, read 7 November 2026), so Node.js, TypeScript and RxJS are not checked. npm view @angular/core@${core.text} engines peerDependencies shows its own ranges.`, SRC.versions);

      // Framework packages: each peer-depends on exactly this @angular/core version.
      const off = [...pkgs].filter(([n, v]) => FRAMEWORK.has(n) && n !== "@angular/core" && v !== "<error>" && parse(v) && parse(v).text !== core.text);
      if (off.length) add("warn", "@angular/*", `${off.map(([n, v]) => `${n} ${v}`).join(", ")} ${off.length === 1 ? "differs" : "differ"} from @angular/core ${core.text}. Each framework package peer-depends on exactly the same @angular/core version, so npm reports a conflict and the app may run mixed code. Update them together with ng update.`, SRC.update);
      // Tooling one major apart from the framework: @angular/build N requires @angular/compiler-cli ^N.
      for (const n of ["@angular/cli", "@angular/build", "@angular-devkit/build-angular", "@angular/ssr"]) {
        const v = parse(n === "@angular/cli" && !pkgs.has(n) ? head.cli : pkgs.get(n));
        if (v && v.major !== core.major) add("warn", n, `${n} ${v.text} is a different major from @angular/core ${core.text}. The build tools of one major expect the framework of the same major (@angular/build ${v.major} requires @angular/compiler-cli ^${v.major}.0.0). Update them together.`, SRC.update);
      }
    }

    // Node.js, against the engines of the CLI that runs (or the framework's, without a CLI line).
    const nodeRules = COMPAT[key(cli)] || rules;
    if (node && nodeRules) {
      const state = nodeCheck(nodeRules[0], node.text), who = cli ? `Angular CLI ${cli.text}` : `Angular ${core.text}`;
      if (state === "refused") add("high", "Node.js", `Node.js ${node.text} is below what ${who} supports (${nodeRules[0]}). The CLI prints "The Angular CLI requires a minimum Node.js version of …" and exits.`, SRC.cliNode);
      else if (state === "untested") add("warn", "Node.js", `Node.js ${node.text} is outside ${who}'s supported versions (${nodeRules[0]}) but runs: the CLI warns it "has not been officially tested on this Node.js version and it is not supported for production use".`, SRC.cliNode);
    }
    if (ts && rules && !inRange(rules[1], ts.text))
      add("warn", "typescript", `TypeScript ${ts.text} is outside ${rules[1]}, the range @angular/compiler-cli ${key(core)} supports. The build stops with "The Angular Compiler requires TypeScript ${rules[1].replace(/(\d+\.\d+)(?=\s|$)/g, "$1.0").replace(" ", " and ")} but ${ts.text} was found instead".`, SRC.tsCheck);
    if (rxjs && core && !inRange(RXJS, rxjs.text)) add("warn", "rxjs", `RxJS ${rxjs.text} is outside @angular/core's peer range ${RXJS}.`, SRC.versions);
    for (const [n, v] of pkgs) if (v === "<error>") add("info", n, `${n} shows <error>: it is in package.json but not installed. Run npm install (or your package manager's install).`, SRC.update);

    const ORDER = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
    return { head, packages: [...pkgs].map(([name, version]) => ({ name, version })), core: core && core.text, cli: cli && cli.text, node: node && node.text, findings };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, read, nodeCheck, COMPAT, links, SRC };
})();
