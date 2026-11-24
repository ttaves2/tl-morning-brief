// Writes public/ng-deprecations.js: every public export of the @angular packages whose declaration carries @deprecated in the
// published typings, with Angular's own note, plus deprecated members of exported classes and interfaces. Run it when a new
// Angular minor or major ships; the site has no npm dependencies, so it takes the tools from outside the repository:
//
//   npm pack @angular/{core,common,router,forms,platform-browser,platform-browser-dynamic,animations,platform-server}@<version>
//   (unpack each .tgz into <dir>/<name>/), and npm install typescript somewhere, then:
//   node scripts/ng-deprecations.cjs <dir> <path to node_modules/typescript> <version>
const fs = require("fs"), path = require("path");
const [dir, tsPath, version] = process.argv.slice(2);
if (!dir || !tsPath || !version) { console.error("usage: node scripts/ng-deprecations.cjs <unpacked packages dir> <typescript dir> <version>"); process.exit(2); }
const ts = require(path.resolve(tsPath));
const exportsOut = [], membersOut = [];
// "{@link CanMatch}" → "CanMatch", "{@link Router#navigate navigate()}" → "navigate()".
const note = tag => (ts.getTextOfJSDocComment(tag.comment) || "").replace(/\{@link(?:code|plain)?\s+([^\s}]+)(?:\s+([^}]*))?\}/g, (m, target, text) => (text || target).trim()).replace(/\s+/g, " ").trim();
const deprecatedTags = decls => decls.map(d => ts.getJSDocTags(d).filter(t => t.tagName.text === "deprecated"));
for (const sub of fs.readdirSync(dir)) {
  const pkgFile = [path.join(dir, sub, "package", "package.json"), path.join(dir, sub, "package.json")].find(f => fs.existsSync(f));
  if (!pkgFile) continue;
  const pkgDir = path.dirname(pkgFile), pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8"));
  if (pkg.version !== version) throw new Error(`${pkg.name} is ${pkg.version}, not ${version}`);
  for (const [entry, v] of Object.entries(pkg.exports || {})) {
    if (!v || typeof v !== "object" || !v.types) continue;
    const file = path.join(pkgDir, v.types), module = pkg.name + (entry === "." ? "" : entry.slice(1));
    const program = ts.createProgram([file], { noEmit: true, skipLibCheck: true, types: [] });
    const checker = program.getTypeChecker(), modSym = checker.getSymbolAtLocation(program.getSourceFile(file));
    if (!modSym) continue;
    for (const exported of checker.getExportsOfModule(modSym)) {
      const name = exported.getName();
      if (name.startsWith("ɵ")) continue;   // ɵ-prefixed names are private API
      const sym = exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported;
      const decls = sym.getDeclarations() || [], tags = deprecatedTags(decls);
      // Deprecated only when every declaration says so: one deprecated overload does not deprecate the export.
      if (decls.length && tags.every(t => t.length)) { exportsOut.push([module, name, note(tags[0][0])]); continue; }
      if (!(sym.flags & (ts.SymbolFlags.Class | ts.SymbolFlags.Interface))) continue;
      for (const m of [...(sym.members ? sym.members.values() : []), ...(sym.exports ? sym.exports.values() : [])]) {
        const md = m.getDeclarations() || [], mt = deprecatedTags(md);
        if (md.length && mt.every(t => t.length)) membersOut.push([module, `${name}.${m.getName()}`, note(mt[0][0])]);
      }
    }
  }
}
const uniq = a => [...new Map(a.map(x => [x.join("\u0000"), x])).values()].sort((x, y) => x[0].localeCompare(y[0]) || x[1].localeCompare(y[1]));
const data = { version, exports: uniq(exportsOut), members: uniq(membersOut) };
if (data.exports.length < 50) throw new Error(`Only ${data.exports.length} deprecated exports found; ng-deprecations.js left as it was.`);
fs.writeFileSync(path.join(__dirname, "../public/ng-deprecations.js"),
  `// Deprecated Angular ${version} APIs: [module, name, Angular's @deprecated note], read from the packages' published typings by\n` +
  `// scripts/ng-deprecations.cjs. Do not edit by hand; rerun the script for a new Angular release.\n` +
  `window.NG_DEPRECATIONS = ${JSON.stringify(data, null, 0).replace(/\],\[/g, "],\n[")};\n`);
console.log(`ng-deprecations.js: ${data.exports.length} deprecated exports and ${data.members.length} members (Angular ${version}).`);
