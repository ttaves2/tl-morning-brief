// angular.json checker: each application's build target as `ng build` runs it (options, then the default configuration on
// top; with none set, as ng build -c production runs it, and a Check saying so), checked against angular.dev: the workspace configuration reference (optimization, source maps and their warning),
// the build guide (size budgets, CommonJS dependencies), the build-system migration guide (the deprecated browser builder)
// and the security guide (AOT, autoCsp and its limits). Comments are allowed, as the CLI allows them (shared jsonc.js).
window.NgWorkspace = (() => {
  const DEV = "https://angular.dev/";
  const SRC = {
    config: DEV + "reference/configs/workspace-config#alternate-build-configurations",
    optimization: DEV + "reference/configs/workspace-config#optimization-configuration",
    sourceMap: DEV + "reference/configs/workspace-config#source-map-configuration",
    sourcesContent: DEV + "reference/configs/workspace-config#source-maps-without-sources-content",
    budgets: DEV + "tools/cli/build#configuring-size-budgets",
    commonjs: DEV + "tools/cli/build#configuring-commonjs-dependencies",
    migration: DEV + "tools/cli/build-system-migration",
    aot: DEV + "best-practices/security#use-the-aot-template-compiler",
    autoCsp: DEV + "best-practices/security#hash-inline-scripts-with-autocsp",
    inlineScripts: DEV + "best-practices/security#avoid-inline-scripts",
    ssrAdvisory: "https://github.com/angular/angular-cli/security/advisories/GHSA-w34w-96hf-98hj"
  };
  const APPLICATION = ["@angular/build:application", "@angular-devkit/build-angular:application"];
  const LEGACY_SSR = /^@nguniversal\/|:(server|ssr-dev-server|prerender|app-shell)$/;

  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const targetsOf = p => (isObj(p.architect) && p.architect) || (isObj(p.targets) && p.targets) || {};

  // The build as Angular's architect runs it (node-modules-architect-host.ts, getOptionsForTarget): options, then each named
  // configuration spread over them, so an option is replaced whole. With no name and no defaultConfiguration, no
  // configuration applies at all: a plain ng build runs the options alone.
  function effective(build, name = typeof build.defaultConfiguration === "string" ? build.defaultConfiguration : "") {
    const configs = isObj(build.configurations) ? build.configurations : {};
    const merged = { ...(isObj(build.options) ? build.options : {}) };
    for (const part of name.split(",").map(s => s.trim()).filter(Boolean)) Object.assign(merged, isObj(configs[part]) ? configs[part] : {});
    return { name, options: merged, known: !name || name.split(",").every(n => isObj(configs[n.trim()])) };
  }


  function checkProject(name, project, add) {
    const targets = targetsOf(project);
    const build = isObj(targets.build) ? targets.build : null;
    const row = { name, type: project.projectType || "application", builder: build ? String(build.builder || "") : "", configuration: "", optimization: null, sourceMap: "", budgets: 0, ssr: false, autoCsp: false };
    if (project.projectType === "library") return row;
    if (!build) { add("info", name, "build", "This project has no build target.", SRC.config); return row; }
    const builder = row.builder;
    if (builder === "@angular-devkit/build-angular:browser")
      add("warn", name, "builder", "Uses the webpack-based browser builder, which angular.dev calls deprecated. Run ng update @angular/cli --name use-application-builder to move to the application builder; note that its output goes to dist/<project>/browser, which can break deploy scripts that expect dist/<project>.", SRC.migration);
    else if (builder === "@angular-devkit/build-angular:browser-esbuild")
      add("info", name, "builder", "browser-esbuild is the transitional builder, compatible with the browser builder. The application builder is the current one: ng update @angular/cli --name use-application-builder converts it.", SRC.migration);
    for (const [tname, t] of Object.entries(targets))
      if (tname !== "build" && isObj(t) && LEGACY_SSR.test(String(t.builder || "")))
        add("info", name, tname, `The ${t.builder} target belongs to the older SSR setup. The application builder covers SSR and prerendering itself, and the use-application-builder migration removes these targets.`, SRC.migration);

    // No defaultConfiguration: a plain ng build skips production, so check what ng build -c production would ship, and say so.
    const configs = isObj(build.configurations) ? build.configurations : {};
    const named = typeof build.defaultConfiguration === "string";
    const eff = effective(build, named ? build.defaultConfiguration : configs.production ? "production" : ""), o = eff.options;
    row.configuration = !eff.name ? "(none)" : named ? eff.name : `${eff.name}, only with -c`;
    if (!eff.known) add("warn", name, "defaultConfiguration", `defaultConfiguration names "${eff.name}", which this target does not define, so ng build stops with "Configuration '…' is not set in the workspace".`, SRC.config);
    if (!named && eff.name) add("warn", name, "defaultConfiguration", `There is no defaultConfiguration, so a plain ng build applies no configuration: it runs the options alone, without ${eff.name}. Checked below as ng build -c ${eff.name} builds it; add "defaultConfiguration": "${eff.name}" so a plain build ships the same thing.`, SRC.config);
    if (!eff.name) add("warn", name, "configurations", "There is no production configuration, so ng build runs with the options alone. Check that they are meant for production.", SRC.config);

    // optimization: true unless switched off, whole or per part.
    const opt = o.optimization;
    row.optimization = opt === undefined ? true : opt === true || (isObj(opt) && opt.scripts !== false && opt.styles !== false);
    if (opt === false) add("warn", name, "optimization", `The ${eff.name || "default"} build has optimization off: no minification, tree shaking or dead-code removal.`, SRC.optimization);
    else if (isObj(opt) && (opt.scripts === false || opt.styles === false)) add("warn", name, "optimization", `The ${eff.name || "default"} build turns off ${[opt.scripts === false && "script", opt.styles === false && "style"].filter(Boolean).join(" and ")} optimization.`, SRC.optimization);
    if (isObj(opt) && isObj(opt.styles) && opt.styles.inlineCritical === false)
      add("info", name, "optimization.styles.inlineCritical", "Critical CSS inlining is off. That is angular.dev's way to keep inline scripts out of index.html for a strict CSP, and it says it can slow the first render.", SRC.inlineScripts);

    // sourceMap: off by default in production. Linked maps ship your source; hidden ones still must not be deployed.
    const sm = o.sourceMap;
    const scripts = sm === true || (isObj(sm) && sm.scripts !== false);
    const hidden = isObj(sm) && sm.hidden === true, noSources = isObj(sm) && sm.sourcesContent === false;
    row.sourceMap = !sm ? "off" : !scripts && !(isObj(sm) && sm.styles) ? "off" : hidden ? "hidden" : "linked";
    if (sm && (scripts || (isObj(sm) && sm.styles)) && !noSources) {
      if (hidden) add("info", name, "sourceMap", "Source maps are hidden (not linked from the bundles) but still written next to them, with your original source inside. angular.dev: your deployment must not serve them; set sourcesContent: false to keep the source out of the maps.", SRC.sourceMap);
      else add("warn", name, "sourceMap", `The ${eff.name || "default"} build writes source maps, linked from the bundles, with your original source inside: anyone can read it in the browser. Turn them off for production, or use hidden: true and keep the .map files out of the deployment (sourcesContent: false keeps the source out of them).`, SRC.sourceMap);
    } else if (sm && noSources) add("info", name, "sourceMap", "Source maps without sourcesContent: names and lines for error reporting, without your source code.", SRC.sourcesContent);

    if (o.aot === false) add("warn", name, "aot", "AOT is off. angular.dev says to use the AOT template compiler in all production deployments: it is faster, and JIT compiles templates in the browser.", SRC.aot);

    const budgets = Array.isArray(o.budgets) ? o.budgets : [];
    row.budgets = budgets.length;
    if (!budgets.length) add("info", name, "budgets", `No size budgets in the ${eff.name || "default"} build, so it never warns as the bundle grows. angular.dev's defaults for initial are 500kb (warning) and 1mb (error).`, SRC.budgets);
    else if (!budgets.some(b => isObj(b) && b.type === "initial")) add("info", name, "budgets", "No initial budget: the JavaScript and CSS needed to start the app is the one most worth capping.", SRC.budgets);

    const cjs = Array.isArray(o.allowedCommonJsDependencies) ? o.allowedCommonJsDependencies : [];
    if (cjs.length) add("info", name, "allowedCommonJsDependencies", `${cjs.length} CommonJS dependenc${cjs.length === 1 ? "y is" : "ies are"} allowed (${cjs.slice(0, 4).join(", ")}${cjs.length > 4 ? ", …" : ""}). CommonJS limits optimization; prefer an ESM build of each where one exists.`, SRC.commonjs);

    // SSR and autoCsp.
    row.ssr = !!(o.ssr || o.server || o.outputMode === "server");
    row.autoCsp = isObj(o.security) && o.security.autoCsp === true;
    if (row.autoCsp && row.ssr) add("high", name, "security.autoCsp", "autoCsp is on with server-side rendering, which angular.dev says is not supported: the server-rendered pages do not get the hashed CSP.", SRC.autoCsp);
    else if (row.autoCsp) add("info", name, "security.autoCsp", "autoCsp hashes the inline scripts and adds a CSP meta tag for scripts only: style-src needs its own policy, and frame-ancestors must come from an HTTP header, since browsers ignore it in a meta tag.", SRC.autoCsp);
    else if (APPLICATION.includes(builder) && !row.ssr) add("info", name, "security.autoCsp", "A static build can add a script CSP with \"security\": { \"autoCsp\": true }: the CLI hashes the inline scripts at build time, which suits hosts that cannot add a per-response nonce.", SRC.autoCsp);
    if (o.outputMode === "server" && APPLICATION.includes(builder))
      add("info", name, "outputMode", "Server output with prerendering: if a prerendered route takes its values from getPrerenderParams, update @angular/build to 22.2.5, 21.2.29 or 20.3.42 (GHSA-w34w-96hf-98hj, October 2026), and keep those values to the shapes you expect.", SRC.ssrAdvisory);
    return row;
  }

  const LEVELS = ["high", "warn", "info"];
  function analyze(text) {
    const src = String(text || "").replace(/^﻿/, "");
    if (!src.trim()) throw new Error("Paste an angular.json file.");
    if (src.length > 1000000) throw new Error("Paste under 1,000,000 characters.");
    let doc;
    try { doc = JSON.parse(window.Jsonc.strict(src)); } catch (e) { throw new Error(`Not valid JSON, even allowing comments: ${e.message}`); }
    if (!isObj(doc) || !isObj(doc.projects)) throw new Error("This is not an angular.json: there is no \"projects\" object.");
    const findings = [];
    const add = (level, project, where, msg, url) => findings.push({ level, project, where, text: msg, url });
    const projects = Object.entries(doc.projects).filter(([, p]) => isObj(p)).map(([n, p]) => checkProject(n, p, add));
    if (!projects.length) throw new Error("This angular.json has no projects.");
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level));
    return { projects, findings };
  }

  const links = () => [DEV + "reference/configs/workspace-config", DEV + "tools/cli/build", SRC.migration, DEV + "best-practices/security", SRC.ssrAdvisory];
  return { analyze, effective, links, SRC };
})();
