// Checks the angular.json checker. Run: node scripts/test-ngjson-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["jsonc.js", "ngjson-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, effective } = window.NgWorkspace;
const where = out => out.findings.map(f => `${f.level} ${f.project} ${f.where}`);
const ws = (build, extra = {}) => JSON.stringify({ version: 1, projects: { app: { projectType: "application", architect: { build, ...extra } } } });

// The shape ng new writes today: application builder, production by default with budgets, development with maps.
const NEW = { builder: "@angular/build:application", options: { browser: "src/main.ts", tsConfig: "tsconfig.app.json" },
  configurations: { production: { budgets: [{ type: "initial", maximumWarning: "500kB", maximumError: "1MB" }, { type: "anyComponentStyle", maximumWarning: "4kB", maximumError: "8kB" }], outputHashing: "all" },
    development: { optimization: false, extractLicenses: false, sourceMap: true } }, defaultConfiguration: "production" };
let out = analyze(ws(NEW));
assert.deepEqual(where(out), ["info app security.autoCsp"], "only the autoCsp suggestion; the development configuration's maps and optimization do not count");
assert.deepEqual(out.projects[0], { name: "app", type: "application", builder: "@angular/build:application", configuration: "production", optimization: true, sourceMap: "off", budgets: 2, ssr: false, autoCsp: false });

// effective(): options, then the configuration; a comma list applies left to right; no production means options alone.
assert.deepEqual(effective({ options: { a: 1, b: 1 }, configurations: { x: { b: 2 }, y: { c: 3 } }, defaultConfiguration: "x, y" }).options, { a: 1, b: 2, c: 3 });
assert.equal(effective({ options: {}, configurations: { development: {} } }).name, "");
// As Angular's architect does it: no defaultConfiguration means no configuration, even with a production one defined.
assert.deepEqual(effective({ options: { sourceMap: true }, configurations: { production: { sourceMap: false } } }), { name: "", options: { sourceMap: true }, known: true });
assert.equal(effective({ options: {}, configurations: { production: { aot: false } } }, "production").options.aot, false);

// A real workspace (MIT, kept in fixtures): the browser builder with sourceMap: true in production, and no
// defaultConfiguration, so a plain ng build would not use production at all.
out = analyze(readFileSync(new URL("./fixtures/ngjson/angular2-hn.json", import.meta.url), "utf8"));
assert.deepEqual(where(out), ["warn angular-hnpwa builder", "warn angular-hnpwa defaultConfiguration", "warn angular-hnpwa sourceMap"]);
assert.match(out.findings[0].text, /ng update @angular\/cli --name use-application-builder/);
assert.match(out.findings[1].text, /runs the options alone, without production\. Checked below as ng build -c production/);
assert.match(out.findings[2].text, /linked from the bundles/);
assert.equal(out.projects[0].configuration, "production, only with -c");

// Production problems.
out = analyze(ws({ builder: "@angular/build:application", options: {}, configurations: { production: { optimization: false, sourceMap: true, aot: false, allowedCommonJsDependencies: ["lodash", "moment"] } } }));
assert.deepEqual(where(out).filter(w => !w.includes("autoCsp")), ["warn app defaultConfiguration", "warn app optimization", "warn app sourceMap", "warn app aot", "info app budgets", "info app allowedCommonJsDependencies"]);
out = analyze(ws({ builder: "@angular/build:application", configurations: { production: { optimization: { scripts: true, styles: { minify: true, inlineCritical: false } }, budgets: [{ type: "anyComponentStyle", maximumWarning: "4kB" }] } } }));
assert.ok(where(out).includes("info app optimization.styles.inlineCritical"));
assert.ok(out.findings.some(f => /No initial budget/.test(f.text)));
assert.ok(!where(out).includes("warn app optimization"), "an object with scripts and styles on is optimized");
// Source maps: hidden is a note, without sources is fine, styles-only maps count.
const map = sourceMap => analyze(ws({ builder: "@angular/build:application", configurations: { production: { sourceMap, budgets: [{ type: "initial" }] } } })).findings.find(f => f.where === "sourceMap");
assert.equal(map({ scripts: true, hidden: true }).level, "info");
assert.match(map({ scripts: true, hidden: true }).text, /must not serve them/);
assert.match(map({ scripts: true, sourcesContent: false }).text, /without your source code/);
assert.equal(map({ scripts: false, styles: true }).level, "warn");
assert.equal(map(false), undefined);

// Builders.
assert.ok(analyze(ws({ builder: "@angular-devkit/build-angular:browser-esbuild", configurations: { production: { budgets: [{ type: "initial" }] } } })).findings.some(f => f.where === "builder" && f.level === "info"));
out = analyze(ws(NEW, { server: { builder: "@angular-devkit/build-angular:server" }, "serve-ssr": { builder: "@nguniversal/builders:ssr-dev-server" } }));
assert.deepEqual(where(out).filter(w => !w.includes("autoCsp")), ["info app server", "info app serve-ssr"]);

// SSR and autoCsp.
const ssr = opts => analyze(ws({ ...NEW, options: { ...NEW.options, ...opts } }));
assert.equal(ssr({ outputMode: "server", server: "src/main.server.ts", security: { autoCsp: true } }).findings[0].level, "high");
assert.ok(ssr({ outputMode: "server", server: "src/main.server.ts" }).findings.some(f => f.where === "outputMode" && /GHSA-w34w-96hf-98hj/.test(f.text)));
assert.ok(!ssr({ outputMode: "server", server: "src/main.server.ts" }).findings.some(f => f.where === "security.autoCsp"), "no autoCsp suggestion with SSR");
assert.match(ssr({ security: { autoCsp: true } }).findings.find(f => f.where === "security.autoCsp").text, /frame-ancestors must come from an HTTP header/);

// Misconfigured targets and other project types.
assert.match(analyze(ws({ ...NEW, defaultConfiguration: "prod" })).findings.find(f => f.where === "defaultConfiguration").text, /ng build stops/);
assert.ok(where(analyze(ws({ builder: "@angular/build:application", options: {} }))).includes("warn app configurations"));
out = analyze(JSON.stringify({ projects: { lib: { projectType: "library", architect: { build: { builder: "@angular/build:ng-packagr" } } } } }));
assert.deepEqual(out.findings, []);
assert.deepEqual(analyze('{ // comment\n "projects": { "app": { "targets": { "build": ' + JSON.stringify(NEW) + ' } } } }').projects[0].builder, "@angular/build:application", "comments and the targets key are accepted");

// Refusals.
assert.throws(() => analyze(" "), /Paste an angular\.json/);
assert.throws(() => analyze("{ nope"), /Not valid JSON/);
assert.throws(() => analyze('{"version":1}'), /no "projects" object/);
assert.throws(() => analyze('{"projects":{}}'), /no projects/);

// Wiring.
assert.equal(window.NgWorkspace.links().length, 5);
assert.match(readFileSync(new URL("../public/ngjson-tools.html", import.meta.url), "utf8"), /ngjson-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="ngjson-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/ngjson +\/ngjson-tools +302$/m);

console.log("angular.json OK — effective production build, optimization, source maps, AOT, budgets, CommonJS, builders, SSR and autoCsp.");
