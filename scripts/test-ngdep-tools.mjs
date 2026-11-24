// Checks the Angular deprecated APIs scan. Run: node scripts/test-ngdep-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["ng-deprecations.js", "ngdep-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links, MEMBERS, TEMPLATE } = NgDeprecations;
const fixture = f => readFileSync(new URL(`./fixtures/ngdep/${f}`, import.meta.url), "utf8");
const where = r => r.findings.map(f => `${f.level} ${f.line} ${f.where}`);
const has = (r, re) => r.findings.some(f => re.test(f.where + " " + f.text));

// The generated data: Angular's own list, and every rule in the tool names an entry in it.
const data = NG_DEPRECATIONS;
assert.equal(data.version, "22.3.0");
assert.ok(data.exports.length >= 100 && data.members.length >= 20);
const exp = new Set(data.exports.map(([m, n]) => `${m}|${n}`)), mem = new Set(data.members.map(([m, n]) => `${m}|${n}`));
for (const r of [...MEMBERS, ...TEMPLATE]) {
  const key = `${r.module}|${r.name}`;
  assert.ok(exp.has(key) || mem.has(key) || exp.has(`${r.module}|${r.name.split(".")[0]}`), `${key} is in ng-deprecations.js`);
}
assert.ok(exp.has("@angular/common|NgIf") && exp.has("@angular/common/http|HttpClientModule") && !data.exports.some(([, n]) => n.startsWith("ɵ")), "private ɵ names are left out");

// Real main.ts: four deprecated imports, two with removal announced.
const main = analyze(fixture("tecnoal.main.ts"));
assert.deepEqual(where(main), ["warn 8 import from @angular/platform-browser/animations", "warn 10 import from @angular/platform-browser/animations/async",
  "info 2 import from @angular/platform-browser-dynamic", "info 9 import from @angular/common/http"]);
assert.match(main.findings[0].text, /^provideAnimations is deprecated since 20\.2: Use `animate\.enter` or `animate\.leave` instead\. Intent to remove in v23\.$/);
assert.equal(main.findings[0].url, "https://angular.dev/api/platform-browser/animations/provideAnimations");
assert.equal(main.imports, 6, "named @angular imports: core, platform-browser-dynamic, platform-browser, animations, animations/async, http");

// Real component: grouped animation imports, *ngIf, a bare @trigger attribute, two old core symbols.
const busy = analyze(fixture("angular2-busy.busy.component.ts"));
assert.deepEqual(where(busy), ["warn 15 import from @angular/animations", "warn 33 *ngIf", "warn 33 Legacy animation bindings ([@trigger])",
  "info 6 import from @angular/core", "info 6 import from @angular/core"]);
assert.match(busy.findings[0].text, /^trigger, state, style, transition, animate are deprecated since 20\.2/);
assert.equal(busy.findings[0].count, 5);
assert.match(busy.findings[1].text, /Intent to remove in a future major release\. The schematic ng generate @angular\/core:control-flow/);

// Written feature: every member rule it uses, and template rules in a commented template.
const feature = analyze(fixture("orders-feature.ts"));
for (const n of ["Route.canLoad", "CreateEffectOptions.allowSignalWrites", "Router.getCurrentNavigation", "HttpRequest.reportProgress",
  "HttpResponseBase.statusText", "TestBed.flushEffects", "ngModel with formControl", "[ngSwitch]", "*ngSwitchCase", "*ngSwitchDefault"])
  assert.ok(feature.findings.some(f => f.where === n), n);
assert.ok(has(feature, /HttpClientTestingModule is deprecated: Add `provideHttpClientTesting\(\)` to your providers instead\.$/));

// Imports: aliases, type imports, default plus named, multi-line, trailing commas, other packages, and no run-on matches.
assert.ok(has(analyze("import { HttpClientModule as Http } from '@angular/common/http';"), /HttpClientModule is deprecated/));
assert.ok(has(analyze("import type { CanLoad } from '@angular/router';"), /CanLoad is deprecated: Use CanMatch instead\./));
assert.ok(has(analyze("import {\n  trigger,\n  state,\n} from '@angular/animations';"), /trigger, state are deprecated since 20\.2/), "multi-line, trailing comma, one finding per shared note");
assert.equal(analyze("import { NgIf, NgFor } from '@angular/common';").findings.length, 2, "different notes, different findings");
assert.equal(analyze("import { NgIf } from '@angular/material';").findings.length, 0, "the name only counts for its own package");
assert.equal(analyze("import { NgIf } from './shim';\nimport { Component } from '@angular/core';").findings.length, 0, "review: an earlier import's names never run on into an @angular one");
assert.equal(analyze("import { Component, signal } from '@angular/core';").findings.length, 0);

// Templates: control flow is not *ngIf, prose is not an animation binding, email addresses are not triggers.
const t = s => analyze(s).findings.map(f => f.where);
assert.deepEqual(t('@if (open) { <p>Open</p> } @for (x of xs; track x) { <li>{{x}}</li> }'), []);
assert.deepEqual(t('<li *ngFor="let x of xs">{{x}}</li><li *ngFor="let y of ys"></li>'), ["*ngFor"]);
assert.equal(analyze('<li *ngFor="let x of xs"></li><li *ngFor="let y of ys"></li>').findings[0].count, 2);
assert.deepEqual(t('<div [@fade]="state" (@fade.done)="end()"></div>'), ["Legacy animation bindings ([@trigger])"]);
assert.deepEqual(t('<div class="x" @slideIn></div>'), ["Legacy animation bindings ([@trigger])"]);
assert.deepEqual(t('The (@Input) decorator and (@if) blocks. <input placeholder="me@example.com"> <a title="ask @team">'), []);
assert.deepEqual(t('<input [formControl]="c" [(ngModel)]="v">'), ["ngModel with formControl"]);
assert.deepEqual(t('<input [(ngModel)]="v"> <input formControlName="x" (ngModelChange)="f()">'), [], "ngModel alone, or ngModelChange, is not the deprecated pair");

// Members with conditions.
assert.deepEqual(t("platformBrowserDynamic().bootstrapModule(AppModule, { ngZone: 'noop' });").filter(w => w.startsWith("Bootstrap")), ["BootstrapOptions.ngZone"]);
assert.deepEqual(t("const zone = { ngZone: 'x' };"), [], "ngZone: only next to bootstrapModule");
assert.deepEqual(t("label.statusText = 'ok';"), [], "statusText only in code that uses Angular's HTTP types");
assert.deepEqual(t("router.isActive('/a', true)"), ["Router.isActive"]);
assert.deepEqual(t("router.isActive('/a', { paths: 'exact' })"), []);
assert.deepEqual(t("this.router.onSameUrlNavigation = 'reload';"), ["Router.onSameUrlNavigation"]);
assert.deepEqual(t("if (this.router.onSameUrlNavigation === 'reload') {}"), [], "reading is not setting");

// Refusals and wiring.
assert.throws(() => analyze("   "), /Paste a component/);
const page = readFileSync(new URL("../public/ngdep-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
assert.ok(links().every(u => u.startsWith("https://angular.dev/")));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="ngdep-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/ngdep +\/ngdep-tools +302$/m);

console.log("Angular deprecations OK — Angular's own list, imports in every form, control flow and legacy animation templates, ngModel with forms, members by spelling, and no run-on matches.");
