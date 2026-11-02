// Checks the Angular security scan. Run: node scripts/test-angular-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
new Function(readFileSync(new URL("../public/angular-tools.js", import.meta.url), "utf8"))();
const { scan, links, LIMIT } = window.AngularScan;
const L = lines => lines.join("\n");
const at = (r, line) => r.findings.filter(f => f.line === line).map(f => f.level);

// A careful component: bindings Angular sanitizes, a fixed trusted URL, comments that mention the risky calls.
const clean = scan(L([
  "@Component({",
  "  selector: 'app-note',",
  "  template: `<div [innerHTML]=\"note\"></div><input type=\"file\" accept=\"image/*\"><a [href]=\"link\">x</a>`",
  "})",
  "export class NoteComponent {",
  "  // never: this.el.nativeElement.innerHTML = note",
  "  /* bypassSecurityTrustHtml(userInput) is banned here",
  "     document.write(x) too */",
  "  video = this.sanitizer.bypassSecurityTrustResourceUrl('https://www.youtube-nocookie.com/embed/abc');",
  "  safe = this.sanitizer.sanitize(SecurityContext.HTML, this.note);",
  "}"]));
assert.deepEqual(clean.findings.map(f => [f.line, f.level]), [[9, "info"]], "only the fixed trusted URL, as a Trusted Types note");
assert.equal(clean.counts.innerHtml, 1);

// The risky shapes.
const r = scan(L([
  "this.html = this.sanitizer.bypassSecurityTrustHtml(this.route.snapshot.queryParams['msg']);", // 1
  "this.el.nativeElement.innerHTML = comment.body;",                                              // 2
  "host.insertAdjacentHTML('beforeend', row);",                                                   // 3
  "this.renderer.setProperty(this.box.nativeElement, 'innerHTML', text);",                        // 4
  "const out = this.sanitizer.sanitize(SecurityContext.NONE, value);",                            // 5
  "<div [innerHTML]=\"post.body | safeHtml\"></div>",                                             // 6
  "@Component({ selector: 'x', template: '<h1>' + title + '</h1>' })",                            // 7
  "provideHttpClient(withNoXsrfProtection())",                                                    // 8
  "const url = this.sanitizer.bypassSecurityTrustResourceUrl(`https://cdn.example/${name}.js`);", // 9
  "document.write('<p>' + msg + '</p>');",                                                        // 10
  "el.outerHTML += extra; if (el.innerHTML == '') {}",                                            // 11
  "compiler.compileModuleAndAllComponentsAsync(DynamicModule);"                                   // 12
]));
assert.deepEqual(at(r, 1), ["high"]);
assert.deepEqual(at(r, 2), ["high"]);
assert.deepEqual(at(r, 3), ["high"]);
assert.deepEqual(at(r, 4), ["high"]);
assert.deepEqual(at(r, 5), ["high"]);
assert.deepEqual(at(r, 6), ["warn"]);
assert.deepEqual(at(r, 7), ["high"]);
assert.deepEqual(at(r, 8), ["warn"]);
assert.deepEqual(at(r, 9), ["high"], "a template literal with ${} is not fixed");
assert.match(r.findings.find(f => f.line === 9).text, /never sanitize/);
assert.deepEqual(at(r, 10), ["high"]);
assert.deepEqual(at(r, 11), ["high"], "+= writes HTML; == only compares");
assert.deepEqual(at(r, 12), ["warn"]);
assert.deepEqual(r.counts, { bypass: 2, dom: 5, innerHtml: 1 });
assert.ok(r.findings.every((f, k, a) => !k || "hwi".indexOf(a[k - 1].level[0]) <= "hwi".indexOf(f.level[0])), "most severe first");
for (const f of r.findings) assert.ok(f.url.startsWith("https://angular.dev/best-practices/security#"), f.url);

// Review fix (2026-11-02): a fixed string written through the DOM is not a Risk; anything built still is.
const fixed = scan(L(["host.innerHTML = '';", "box.innerHTML = '<p>Loading…</p>';", "el.insertAdjacentHTML('beforeend', '<hr>');", "el.insertAdjacentHTML('beforeend', row);", "el.innerHTML = `<b>${name}</b>`;"]));
assert.deepEqual(fixed.findings.map(f => f.line), [4, 5]);

// Refusals and wiring.
assert.throws(() => scan("  "), /Paste a component/);
assert.throws(() => scan(" ".repeat(LIMIT + 1)), /under 300,000/);
assert.deepEqual(links(), ["https://angular.dev/best-practices/security"]);
assert.match(readFileSync(new URL("../public/angular-tools.html", import.meta.url), "utf8"), /angular-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="angular-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/angular +\/angular-tools +302$/m);

console.log("Angular scan OK — trusted values fixed or not, DOM writes, Renderer2, SecurityContext.NONE, safe pipes, string templates, JIT, XSRF and comments.");
