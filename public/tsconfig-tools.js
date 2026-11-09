// tsconfig.json for Angular: effective strictness and TypeScript 6 deprecations. Sources, read 2026-11-09: TypeScript 6.0's
// announcement (new defaults, deprecations), angular.dev's compiler options and template type checking pages (angular/angular
// 934673b), and the Angular CLI's `ng new` tsconfig template (angular/angular-cli f3d9ef6). Comments and trailing commas are
// allowed (jsonc.js). Only the pasted file is seen; values inherited through "extends" are not.
window.TsconfigCheck = (() => {
  const SRC = {
    ts6: "https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/",
    options: "https://angular.dev/reference/configs/angular-compiler-options",
    typecheck: "https://angular.dev/tools/cli/template-typecheck",
    strictFlags: "https://angular.dev/tools/cli/template-typecheck#troubleshooting-template-errors",
    tsStrict: "https://www.typescriptlang.org/tsconfig/#strict"
  };
  // What `strict` turns on (TypeScript's strict family).
  const STRICT_FAMILY = ["noImplicitAny", "noImplicitThis", "strictNullChecks", "strictFunctionTypes", "strictBindCallApply",
    "strictPropertyInitialization", "strictBuiltinIteratorReturn", "useUnknownInCatchVariables", "alwaysStrict"];
  // `ng new --strict` writes these into tsconfig.json (CLI template).
  const NG_STRICT_TS = ["noImplicitOverride", "noPropertyAccessFromIndexSignature", "noImplicitReturns", "noFallthroughCasesInSwitch"];
  const NG_STRICT_ANGULAR = ["strictInjectionParameters", "strictInputAccessModifiers"];
  // Each follows strictTemplates unless set (angular.dev, template type checking).
  const TEMPLATE_FAMILY = ["strictInputTypes", "strictNullInputTypes", "strictAttributeTypes", "strictSafeNavigationTypes", "strictDomLocalRefTypes",
    "strictOutputEventTypes", "strictDomEventTypes", "strictContextGenerics", "strictLiteralTypes"];
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const lc = v => String(v ?? "").toLowerCase();
  const list = a => a.length <= 6 ? a.join(", ") : `${a.slice(0, 6).join(", ")} and ${a.length - 6} more`;

  function analyze(text, ts = 6) {
    const src = String(text || "");
    if (!src.trim()) throw new Error("Paste a tsconfig.json.");
    let doc;
    try { doc = JSON.parse(window.Jsonc.strict(src)); } catch (e) { throw new Error(`Not valid JSON, even allowing comments: ${e.message}`); }
    if (!isObj(doc)) throw new Error("A tsconfig.json is a JSON object.");
    if (!("compilerOptions" in doc || "angularCompilerOptions" in doc || "extends" in doc || "files" in doc || "include" in doc || "references" in doc))
      throw new Error("This is not a tsconfig.json: it has no compilerOptions, angularCompilerOptions, extends, files, include or references.");
    const co = isObj(doc.compilerOptions) ? doc.compilerOptions : {};
    const ng = isObj(doc.angularCompilerOptions) ? doc.angularCompilerOptions : {};
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const extendsText = [].concat(doc.extends ?? []).map(String);
    const inherited = extendsText.length > 0;
    const findings = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });

    // ---- Effective values: set here, else the default (TypeScript 6 made strict the default).
    const strictDefault = ts >= 6;
    const strict = has(co, "strict") ? co.strict === true : strictDefault;
    const rows = [];
    const row = (group, name, value, source) => rows.push({ group, name, value, source });
    row("TypeScript", "strict", strict, has(co, "strict") ? "set here" : inherited ? `default (${strictDefault}), unless the base sets it` : `TypeScript ${ts} default`);
    const familyOff = STRICT_FAMILY.filter(k => has(co, k) ? co[k] === false : !strict);
    for (const k of STRICT_FAMILY) if (has(co, k)) row("TypeScript", k, co[k] === true, "set here");
    for (const k of NG_STRICT_TS) row("TypeScript", k, co[k] === true, has(co, k) ? "set here" : "off by default");
    const strictTemplates = has(ng, "strictTemplates") ? ng.strictTemplates !== false : true;
    row("Angular", "strictTemplates", strictTemplates, has(ng, "strictTemplates") ? "set here" : "Angular default (true)");
    for (const k of NG_STRICT_ANGULAR) row("Angular", k, ng[k] === true, has(ng, k) ? "set here" : "off by default");
    row("Angular", "typeCheckHostBindings", has(ng, "typeCheckHostBindings") ? ng.typeCheckHostBindings !== false : true, has(ng, "typeCheckHostBindings") ? "set here" : "Angular default (true)");
    for (const k of TEMPLATE_FAMILY) if (has(ng, k)) row("Angular", k, ng[k] === true, "set here");

    // ---- TypeScript strictness.
    if (has(co, "strict") && co.strict === false)
      add("warn", "compilerOptions.strict", `strict is false, so ${list(STRICT_FAMILY.filter(k => !(has(co, k) && co[k] === true)))} are off unless set one by one. TypeScript 6 made strict the default ("most new projects want strict mode enabled"); a project that wrote "strict": false to keep 5.x behaviour keeps none of these checks.${strictTemplates ? " Strict template checking obeys strictNullChecks, so templates lose null checks too." : ""}`, SRC.ts6);
    else if (!has(co, "strict") && ts < 6 && !inherited)
      add("warn", "compilerOptions.strict", "strict is not set, and TypeScript 5's default is false: none of the strict checks run. TypeScript 6 makes it the default, so upgrading turns them all on at once. Set \"strict\": true now and fix the errors on your own schedule.", SRC.tsStrict);
    else if (!has(co, "strict") && ts >= 6 && !inherited)
      add("info", "compilerOptions.strict", "strict is not set, so TypeScript 6's default applies: it is on (`ng new` relies on the same default). On TypeScript 5 the default was off, so a project moved from 5 to 6 with this file gets every strict check at once; TypeScript's advice for keeping the old behaviour is an explicit \"strict\": false.", SRC.ts6);
    const offHere = STRICT_FAMILY.filter(k => has(co, k) && co[k] === false && strict);
    if (offHere.length) add("warn", "compilerOptions", `strict is on, but ${list(offHere)} ${offHere.length === 1 ? "is" : "are"} turned off one by one.${offHere.includes("strictNullChecks") ? " Without strictNullChecks, null and undefined fit every type, and Angular's input checks follow it." : ""}`, SRC.tsStrict);
    const missingNg = NG_STRICT_TS.filter(k => co[k] !== true);
    if (missingNg.length && !inherited) add("info", "compilerOptions", `\`ng new\` (strict, the default) also sets ${list(missingNg)}; ${missingNg.length === 1 ? "it is" : "they are"} not on here.`, SRC.options);

    // ---- Angular template checking.
    if (has(ng, "strictTemplates") && ng.strictTemplates === false)
      add("warn", "angularCompilerOptions.strictTemplates", "strictTemplates is false, so templates are checked in basic mode: Angular \"validates only top-level expressions\". It does not check embedded views such as @if and @for, the types of #refs, pipe results or $event, or whether a binding is assignable to its input. It defaults to true; remove the line, then fix the errors or relax one specific flag.", SRC.typecheck);
    const templateOff = TEMPLATE_FAMILY.filter(k => has(ng, k) && ng[k] === false);
    if (templateOff.length && strictTemplates) add("info", "angularCompilerOptions", `strictTemplates is on, with ${list(templateOff)} turned off. angular.dev lists these as the way to relax one check at a time${templateOff.includes("strictNullInputTypes") ? " (strictNullInputTypes is for libraries built without strictNullChecks)" : ""}.`, SRC.strictFlags);
    if (ng.strictInjectionParameters !== true && !inherited)
      add("info", "angularCompilerOptions.strictInjectionParameters", "strictInjectionParameters is off. angular.dev: \"The recommended value is true, but the default value is false\". When on, a constructor parameter whose injection type cannot be determined is an error instead of a warning; `ng new` sets it.", SRC.options);
    if (ng.strictInputAccessModifiers !== true && !inherited)
      add("info", "angularCompilerOptions.strictInputAccessModifiers", "strictInputAccessModifiers is off, so a template can bind to a private, protected or readonly input and only the type is checked. It is independent of strictTemplates; `ng new` sets it.", SRC.strictFlags);
    if (has(ng, "typeCheckHostBindings") && ng.typeCheckHostBindings === false)
      add("info", "angularCompilerOptions.typeCheckHostBindings", "typeCheckHostBindings is false, so host bindings and @HostBinding/@HostListener expressions are not type-checked (the default is true).", SRC.options);
    if (has(ng, "fullTemplateTypeCheck")) add("info", "angularCompilerOptions.fullTemplateTypeCheck", "fullTemplateTypeCheck is not on angular.dev's compiler options page any more; strictTemplates is the setting. Remove it.", SRC.options);

    // ---- TypeScript 6 deprecations: errors in 6.0 unless "ignoreDeprecations": "6.0"; gone in 7.0.
    const dep = [];
    const target = lc(co.target), module = lc(co.module), resolution = lc(co.moduleResolution);
    if (target === "es5" || target === "es3") dep.push(`target ${co.target} (the lowest target is now ES2015)`);
    if (has(co, "downlevelIteration")) dep.push("downlevelIteration (setting it at all is a deprecation error)");
    if (resolution === "node" || resolution === "node10") dep.push(`moduleResolution ${co.moduleResolution} (use bundler, or nodenext)`);
    if (resolution === "classic") dep.push("moduleResolution classic (removed)");
    if (["amd", "umd", "system", "systemjs", "none"].includes(module)) dep.push(`module ${co.module}`);
    if (has(co, "baseUrl")) dep.push("baseUrl (write paths relative to the tsconfig instead)");
    if (co.esModuleInterop === false) dep.push("esModuleInterop false");
    if (co.allowSyntheticDefaultImports === false) dep.push("allowSyntheticDefaultImports false");
    if (co.alwaysStrict === false) dep.push("alwaysStrict false");
    if (has(co, "outFile")) dep.push("outFile (removed)");
    const ignoring = String(co.ignoreDeprecations ?? "") === "6.0";
    if (dep.length) add(ts >= 6 && !ignoring ? "warn" : "info", "compilerOptions", `${ts >= 6 ? "TypeScript 6 deprecates" : "When you move to TypeScript 6 (Angular 22 requires it), it deprecates"} ${dep.join(", ")}.${ignoring ? " \"ignoreDeprecations\": \"6.0\" silences the errors for now, but" : ""} "TypeScript 7.0 will not support any of these deprecated options".`, SRC.ts6);
    else if (ignoring) add("info", "compilerOptions.ignoreDeprecations", "ignoreDeprecations is \"6.0\" but no deprecated option is set in this file; if the base config has none either, remove it so new deprecations are not hidden.", SRC.ts6);

    if (inherited) add("info", "extends", `This file extends ${extendsText.join(", ")}, which is not seen here: options not set in this file come from there. For tsconfig.app.json or tsconfig.spec.json, paste the base tsconfig.json as well, or run npx tsc --showConfig -p tsconfig.app.json for TypeScript's merged compilerOptions (it leaves out angularCompilerOptions).`, SRC.options);

    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level]);
    return { rows, findings, ts, strict, strictTemplates, inherited };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, STRICT_FAMILY };
})();
