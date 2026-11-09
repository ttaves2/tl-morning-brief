// Checks the tsconfig.json for Angular checker. Run: node scripts/test-tsconfig-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["jsonc.js", "tsconfig-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, STRICT_FAMILY } = TsconfigCheck;
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const fixture = f => readFileSync(new URL(`./fixtures/tsconfig/${f}`, import.meta.url), "utf8");
const cfg = (co = {}, ng, extra = {}) => JSON.stringify({ compilerOptions: co, ...(ng ? { angularCompilerOptions: ng } : {}), ...extra });
const value = (out, name) => out.rows.find(r => r.name === name)?.value;
const NG_NEW = { noImplicitOverride: true, noPropertyAccessFromIndexSignature: true, noImplicitReturns: true, noFallthroughCasesInSwitch: true, target: "ES2022", module: "preserve" };
const NG_NEW_ANGULAR = { enableI18nLegacyMessageIdFormat: false, strictInjectionParameters: true, strictInputAccessModifiers: true };

// TypeScript's strict family, as its tsconfig reference lists it.
assert.deepEqual([...STRICT_FAMILY].sort(), ["alwaysStrict", "noImplicitAny", "noImplicitThis", "strictBindCallApply", "strictBuiltinIteratorReturn",
  "strictFunctionTypes", "strictNullChecks", "strictPropertyInitialization", "useUnknownInCatchVariables"]);

// Real files (MIT; source comment in each). flagsy is strict but carries three TypeScript 6 deprecations; ngx-leaflet-markercluster
// already moved to TypeScript 6, silences baseUrl with ignoreDeprecations, and keeps strict off.
let out = analyze(fixture("flagsy.json"));
assert.deepEqual(where(out), ["warn compilerOptions"]);
assert.match(out.findings[0].text, /^TypeScript 6 deprecates downlevelIteration .*moduleResolution node .*baseUrl .*TypeScript 7\.0 will not support/);
assert.equal(value(out, "strict"), true); assert.equal(value(out, "strictTemplates"), true);
out = analyze(fixture("ngx-leaflet-markercluster.json"));
assert.deepEqual(where(out), ["warn compilerOptions.strict", "info compilerOptions"]);
assert.match(out.findings[0].text, /^strict is false, so noImplicitAny, .*strictNullChecks.*Strict template checking obeys strictNullChecks/);
assert.match(out.findings[1].text, /baseUrl.*"ignoreDeprecations": "6\.0" silences the errors for now/);
assert.equal(out.strict, false);
// On TypeScript 5 the same file's deprecations are a heads-up, not a warning.
assert.deepEqual(where(analyze(fixture("flagsy.json"), 5)), ["info compilerOptions"]);
assert.match(analyze(fixture("flagsy.json"), 5).findings[0].text, /^When you move to TypeScript 6 \(Angular 22 requires it\)/);

// What `ng new` writes today (strict omitted, strictTemplates omitted) is clean on TypeScript 6: both default on.
out = analyze(cfg(NG_NEW, NG_NEW_ANGULAR));
assert.deepEqual(where(out), ["info compilerOptions.strict"]);
assert.match(out.findings[0].text, /TypeScript 6's default applies: it is on.*explicit "strict": false/);
assert.equal(value(out, "strict"), true); assert.equal(value(out, "strictTemplates"), true); assert.equal(value(out, "typeCheckHostBindings"), true);
assert.equal(out.rows.find(r => r.name === "strict").source, "TypeScript 6 default");
// The same file on TypeScript 5: strict is off by default.
out = analyze(cfg(NG_NEW, NG_NEW_ANGULAR), 5);
assert.deepEqual(where(out), ["warn compilerOptions.strict"]); assert.equal(out.strict, false);
assert.match(out.findings[0].text, /TypeScript 5's default is false/);

// Strict family turned off one by one under strict.
out = analyze(cfg({ ...NG_NEW, strict: true, strictNullChecks: false, noImplicitAny: false }, NG_NEW_ANGULAR));
assert.deepEqual(where(out), ["warn compilerOptions"]);
assert.match(out.findings[0].text, /noImplicitAny, strictNullChecks are turned off one by one\. Without strictNullChecks/);
assert.equal(value(out, "strictNullChecks"), false);
// strict false with some family members back on: only the rest are listed.
assert.match(analyze(cfg({ ...NG_NEW, strict: false, strictNullChecks: true }, NG_NEW_ANGULAR)).findings[0].text, /^strict is false, so noImplicitAny, noImplicitThis, strictFunctionTypes/);

// ng new's other strict options.
out = analyze(cfg({ strict: true }, { strictTemplates: true }));
assert.deepEqual(where(out), ["info compilerOptions", "info angularCompilerOptions.strictInjectionParameters", "info angularCompilerOptions.strictInputAccessModifiers"]);
assert.match(out.findings[0].text, /noImplicitOverride, noPropertyAccessFromIndexSignature, noImplicitReturns, noFallthroughCasesInSwitch; they are not on/);
assert.match(out.findings[1].text, /recommended value is true, but the default value is false/);

// Template checking: basic mode, single flags relaxed, host bindings, fullTemplateTypeCheck.
out = analyze(cfg({ ...NG_NEW, strict: true }, { ...NG_NEW_ANGULAR, strictTemplates: false }));
assert.deepEqual(where(out), ["warn angularCompilerOptions.strictTemplates"]);
assert.match(out.findings[0].text, /validates only top-level expressions.*embedded views such as @if and @for/);
assert.equal(out.strictTemplates, false);
out = analyze(cfg({ ...NG_NEW, strict: true }, { ...NG_NEW_ANGULAR, strictNullInputTypes: false, strictDomEventTypes: false, typeCheckHostBindings: false, fullTemplateTypeCheck: true }));
assert.deepEqual(where(out), ["info angularCompilerOptions", "info angularCompilerOptions.typeCheckHostBindings", "info angularCompilerOptions.fullTemplateTypeCheck"]);
assert.match(out.findings[0].text, /strictNullInputTypes, strictDomEventTypes turned off.*libraries built without strictNullChecks/);
assert.equal(value(out, "typeCheckHostBindings"), false);
assert.equal(where(analyze(cfg({ ...NG_NEW, strict: true }, { ...NG_NEW_ANGULAR, strictTemplates: false, strictNullInputTypes: false }))).length, 1, "relaxed flags matter only under strictTemplates");

// Every TypeScript 6 deprecation the announcement lists that lives in tsconfig.json.
out = analyze(cfg({ ...NG_NEW, strict: true, target: "es5", module: "umd", moduleResolution: "classic", esModuleInterop: false, allowSyntheticDefaultImports: false, alwaysStrict: false, outFile: "a.js" }, NG_NEW_ANGULAR));
const dep = out.findings.find(f => f.text.startsWith("TypeScript 6 deprecates")).text;
for (const s of ["target es5", "module umd", "moduleResolution classic", "esModuleInterop false", "allowSyntheticDefaultImports false", "alwaysStrict false", "outFile"]) assert.ok(dep.includes(s), s);
for (const m of ["amd", "System", "none"]) assert.match(analyze(cfg({ ...NG_NEW, module: m }, NG_NEW_ANGULAR)).findings.find(f => f.where === "compilerOptions").text, new RegExp(`module ${m}`));
assert.match(analyze(cfg({ ...NG_NEW, moduleResolution: "Node10" }, NG_NEW_ANGULAR)).findings.find(f => f.where === "compilerOptions").text, /moduleResolution Node10/);
assert.deepEqual(where(analyze(cfg({ ...NG_NEW, moduleResolution: "bundler", esModuleInterop: true, target: "ES2015" }, NG_NEW_ANGULAR))).filter(w => w === "warn compilerOptions"), []);
assert.match(analyze(cfg({ ...NG_NEW, ignoreDeprecations: "6.0" }, NG_NEW_ANGULAR)).findings.find(f => f.where === "compilerOptions.ignoreDeprecations").text, /no deprecated option is set in this file/);

// extends: inherited options are not judged as missing.
out = analyze(JSON.stringify({ extends: "./tsconfig.json", compilerOptions: { outDir: "./out-tsc/app", types: [] }, files: ["src/main.ts"] }));
assert.deepEqual(where(out), ["info extends"]);
assert.match(out.findings[0].text, /extends \.\/tsconfig\.json.*tsc --showConfig/);
assert.match(out.rows.find(r => r.name === "strict").source, /unless the base sets it/);
assert.deepEqual(where(analyze(JSON.stringify({ extends: ["@tsconfig/strictest", "./base.json"], compilerOptions: { strict: false } }))), ["warn compilerOptions.strict", "info extends"]);

// Comments and trailing commas (tsconfig is JSONC); refusals.
assert.equal(analyze(`// app\n{\n  "compilerOptions": { /* x */ "strict": true, },\n  "angularCompilerOptions": { "strictTemplates": false, },\n}`).strictTemplates, false);
assert.throws(() => analyze(""), /Paste a tsconfig/);
assert.throws(() => analyze("{ nope"), /Not valid JSON, even allowing comments/);
assert.throws(() => analyze("[1]"), /is a JSON object/);
assert.throws(() => analyze(`{"name":"app","version":"1.0.0"}`), /not a tsconfig\.json/);
assert.ok(TsconfigCheck.links().every(u => u.startsWith("https://")));
console.log("tsconfig OK — real files, TypeScript 6 defaults and every tsconfig deprecation, strict family, ng new's strict options, template checking, extends, comments and refusals.");
