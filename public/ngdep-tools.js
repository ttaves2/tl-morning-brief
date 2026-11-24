// Angular deprecated APIs: imports of deprecated exports (exact, from ng-deprecations.js, which is read from Angular's published
// typings), deprecated template syntax (*ngIf, *ngFor, ngSwitch, legacy [@animation] bindings, ngModel on a reactive control)
// and a hand-picked set of deprecated members whose names are distinctive enough to find by text. Every message is Angular's
// own @deprecated note. Reads TypeScript and HTML: a component, its template, a module, main.ts, a test, or several pasted
// together. Sources: angular/angular's deprecation policy (adev reference/releases.md) and the control flow migration
// (adev reference/migrations/control-flow.md), read 2026-11-23 at main 295529e.
window.NgDeprecations = (() => {
  const SRC = {
    policy: "https://angular.dev/reference/releases#deprecation-policy",
    controlFlow: "https://angular.dev/reference/migrations/control-flow",
    api: "https://angular.dev/api"
  };
  // An API page: @angular/common/http + HttpClientModule → angular.dev/api/common/http/HttpClientModule.
  const apiUrl = (module, name) => `${SRC.api}/${module.replace(/^@angular\//, "")}/${name.split(".")[0]}${name.includes(".") ? `#${name.split(".")[1]}` : ""}`;
  // Template syntax backed by a deprecated directive or option.
  const TEMPLATE = [
    { re: /\*ngIf\b|\[ngIf\]/g, module: "@angular/common", name: "NgIf", what: "*ngIf", migrate: true },
    { re: /\*ngFor\b|\[ngForOf\]/g, module: "@angular/common", name: "NgForOf", what: "*ngFor", migrate: true },
    { re: /\[ngSwitch\]/g, module: "@angular/common", name: "NgSwitch", what: "[ngSwitch]", migrate: true },
    { re: /\*ngSwitchCase\b|\[ngSwitchCase\]/g, module: "@angular/common", name: "NgSwitchCase", what: "*ngSwitchCase", migrate: true },
    { re: /\*ngSwitchDefault\b/g, module: "@angular/common", name: "NgSwitchDefault", what: "*ngSwitchDefault", migrate: true },
    // [@trigger]="…", (@trigger.done)="…", or a bare @trigger attribute. A bare @name only counts inside a tag: outside one it is
    // control flow (@if, @for). The lookahead keeps an email address inside an attribute value out.
    { re: /\[@[A-Za-z][\w-]*\]\s*=|\(@[A-Za-z][\w-]*\.(?:start|done)\)\s*=|<[a-zA-Z][\w-]*(?:\s+[^<>@]*?)?\s@[A-Za-z][\w.-]*(?=[\s=/>])/g, module: "@angular/core", name: "Component.animations", what: "Legacy animation bindings ([@trigger])", member: true }
  ];
  // Deprecated members found by a distinctive spelling. `when` limits a rule to code that plausibly uses that API.
  const MEMBERS = [
    { re: /\.getCurrentNavigation\s*\(/g, module: "@angular/router", name: "Router.getCurrentNavigation" },
    { re: /\.jsonp\s*(?:<[^>()]*>)?\s*\(/g, module: "@angular/common/http", name: "HttpClient.jsonp" },
    { re: /\breportProgress\s*:/g, module: "@angular/common/http", name: "HttpRequest.reportProgress" },
    { re: /\ballowSignalWrites\s*:/g, module: "@angular/core", name: "CreateEffectOptions.allowSignalWrites" },
    { re: /\.runInContext\s*\(/g, module: "@angular/core", name: "EnvironmentInjector.runInContext" },
    { re: /\.bootstrapModuleFactory\s*\(/g, module: "@angular/core", name: "PlatformRef.bootstrapModuleFactory" },
    { re: /\.parentInjector\b/g, module: "@angular/core", name: "ViewContainerRef.parentInjector" },
    { re: /\bTestBed\.flushEffects\s*\(/g, module: "@angular/core/testing", name: "TestBed.flushEffects" },
    { re: /\binitialValueIsDefault\s*:/g, module: "@angular/forms", name: "FormControlOptions.initialValueIsDefault" },
    { re: /\bcanLoad\s*:/g, module: "@angular/router", name: "Route.canLoad" },
    { re: /\.routeReuseStrategy\s*=(?!=)/g, module: "@angular/router", name: "Router.routeReuseStrategy" },
    { re: /\.onSameUrlNavigation\s*=(?!=)/g, module: "@angular/router", name: "Router.onSameUrlNavigation" },
    { re: /\.isActive\s*\([^()]*,\s*(?:true|false)\s*\)/g, module: "@angular/router", name: "Router.isActive" },
    { re: /\.statusText\b/g, module: "@angular/common/http", name: "HttpResponseBase.statusText", when: /@angular\/common\/http|HttpErrorResponse|HttpResponse|HttpClient/ },
    { re: /\bngZoneEventCoalescing\s*:/g, module: "@angular/core", name: "BootstrapOptions.ngZoneEventCoalescing", when: /bootstrapModule\s*\(/ },
    { re: /\bngZoneRunCoalescing\s*:/g, module: "@angular/core", name: "BootstrapOptions.ngZoneRunCoalescing", when: /bootstrapModule\s*\(/ },
    { re: /\bngZone\s*:/g, module: "@angular/core", name: "BootstrapOptions.ngZone", when: /bootstrapModule\s*\(/ },
    { re: /\bValidationError\.WithField\b/g, module: "@angular/forms/signals", name: "ValidationError.WithField" },
    { re: /\bValidationError\.WithOptionalField\b/g, module: "@angular/forms/signals", name: "ValidationError.WithOptionalField" },
    { re: /\bValidationError\.WithoutField\b/g, module: "@angular/forms/signals", name: "ValidationError.WithoutField" },
    { re: /\bAnimationDriver\.NOOP\b/g, module: "@angular/animations/browser", name: "AnimationDriver.NOOP" }
  ];

  function analyze(text) {
    const src = String(text ?? "").replace(/^\uFEFF/, "");
    if (!src.trim()) throw new Error("Paste a component, template, module, main.ts or test file.");
    if (src.length > 500000) throw new Error("Paste under 500,000 characters: one or a few files at a time.");
    const data = window.NG_DEPRECATIONS || { version: "?", exports: [], members: [] };
    const exportsBy = new Map(data.exports.map(([m, n, note]) => [`${m}|${n}`, note]));
    const membersBy = new Map(data.members.map(([m, n, note]) => [`${m}|${n}`, note]));
    const breaks = [];
    for (let i = 0; i < src.length; i++) if (src[i] === "\n") breaks.push(i);
    const lineOf = pos => { let lo = 0, hi = breaks.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (breaks[mid] < pos) lo = mid + 1; else hi = mid; } return lo + 1; };
    const findings = [];
    // "20.2 Use … Intent to remove in v23" → since 20.2; Check when Angular states an intent to remove it, Note otherwise.
    const describe = note => {
      const since = (/^(\d+\.\d+)\s+/.exec(note) || /^(?:from|since) v?(\d+(?:\.\d+)*)\b/i.exec(note) || [])[1];
      // Angular's notes often stop without a full stop; end each as a sentence so a following one does not run on.
      const rest = note.replace(/^\d+\.\d+\s+/, "").trim();
      return { since, rest: rest && !/[.!?)]$/.test(rest) ? rest + "." : rest, level: /remov/i.test(note) ? "warn" : "info" };
    };
    const add = (level, line, where, text, url, count = 1) => findings.push({ level, line, where, text, url, count });

    // Imports of deprecated exports, grouped per import statement and note.
    let imports = 0;
    // [^{}]: an import list has no braces, so one match never runs on into the next import statement.
    for (const m of src.matchAll(/import\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^{}]*)\}\s*from\s*['"](@angular\/[^'"]+)['"]/g)) {
      imports++;
      const module = m[2], groups = new Map();
      for (const raw of m[1].split(",")) {
        const name = raw.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0].trim();
        if (!name) continue;   // a trailing comma leaves an empty entry
        const note = exportsBy.get(`${module}|${name}`);
        if (note !== undefined) groups.set(note, [...(groups.get(note) || []), name]);
      }
      for (const [note, names] of groups) {
        const d = describe(note);
        add(d.level, lineOf(m.index), `import from ${module}`, `${names.join(", ")} ${names.length === 1 ? "is" : "are"} deprecated${d.since ? ` since ${d.since}` : ""}${d.rest ? `: ${d.rest}` : "."}`, apiUrl(module, names[0]), names.length);
      }
    }

    // Template syntax.
    for (const t of TEMPLATE) {
      const hits = [...src.matchAll(t.re)];
      const note = (t.member ? membersBy : exportsBy).get(`${t.module}|${t.name}`);
      if (!hits.length || note === undefined) continue;
      const d = describe(note);
      add(d.level, lineOf(hits[0].index), t.what, `${t.what} ${hits.length > 1 ? `(${hits.length} uses) ` : ""}uses ${t.name}, deprecated${d.since ? ` since ${d.since}` : ""}: ${d.rest}${t.migrate ? " The schematic ng generate @angular/core:control-flow converts templates to @if, @for and @switch." : ""}`, t.migrate ? SRC.controlFlow : apiUrl(t.module, t.name), hits.length);
    }
    // ngModel on an element that also has a reactive form control.
    const both = [...src.matchAll(/<[a-zA-Z][^<>]*>/g)].filter(m => /\bngModel\b/.test(m[0]) && /\[?formControl(?:Name)?\]?\s*=/.test(m[0]));
    const modelNote = membersBy.get("@angular/forms|FormControlDirective.model");
    if (both.length && modelNote !== undefined)
      add("warn", lineOf(both[0].index), "ngModel with formControl", `ngModel on an element with formControl or formControlName${both.length > 1 ? ` (${both.length} elements)` : ""}: deprecated ${modelNote}. Use the form control alone and read its value.`, apiUrl("@angular/forms", "FormControlDirective.model"), both.length);

    // Distinctive members.
    for (const r of MEMBERS) {
      if (r.when && !r.when.test(src)) continue;
      // A member of an export that is deprecated as a whole (BootstrapOptions, AnimationDriver) carries the export's note.
      const hits = [...src.matchAll(r.re)], note = membersBy.get(`${r.module}|${r.name}`) ?? exportsBy.get(`${r.module}|${r.name.split(".")[0]}`);
      if (!hits.length || note === undefined) continue;
      const d = describe(note);
      add(d.level, lineOf(hits[0].index), r.name, `${r.name}${hits.length > 1 ? ` (${hits.length} uses)` : ""} is deprecated${d.since ? ` since ${d.since}` : ""}: ${d.rest}`, apiUrl(r.module, r.name), hits.length);
    }

    const order = { warn: 0, info: 1 };
    findings.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
    return { findings, imports, version: data.version };
  }

  const links = () => [...new Set(Object.values(SRC).filter(u => u !== SRC.api).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, MEMBERS, TEMPLATE };
})();
