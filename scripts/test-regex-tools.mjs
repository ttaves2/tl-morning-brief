// Checks the regex slow-input finder. Run: node scripts/test-regex-tools.mjs
// Its attacks were also run on 20 known-vulnerable and 11 safe patterns, 2,048 regexes from this repository, and the same
// inputs in .NET 10 (devlog, 2026-12-17). Here: parsing, attack shapes, classification and one real timing of each kind.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import vm from "node:vm";

globalThis.window = globalThis;
const read = f => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");
new Function(read("regex-tools.js"))();
const { prepare, attacks, build, sizes, classify, SLOW } = RegexTools;

// Pasted from code.
assert.deepEqual(RegexTools.read("/a\\/b[/]+/gi;"), { pattern: "a\\/b[/]+", flags: "gi" });
assert.deepEqual(RegexTools.read('@"^\\d+""$"'), { pattern: '^\\d+"$', flags: "" });
assert.deepEqual(RegexTools.read("a+"), { pattern: "a+", flags: "" });
// .NET spellings with an exact equivalent, and refusals by name.
const net = (p, f = "") => { const r = prepare(p, f, "net"); return [r.pattern, r.flags]; };
assert.deepEqual(net("(?i)\\A(?'word'\\w+)\\z"), ["^(?<word>\\w+)$", "i"]);
assert.deepEqual(net("[a[]\\Z(?#note)"), ["[a\\[](?=\\n?$)", ""]);
for (const [p, re] of [["(?>a+)b", /Atomic groups/], ["(?(x)a|b)", /Conditionals/], ["(?<o-c>x)", /Balancing/], ["[a-z-[aeiou]]", /subtraction/], ["(?x)a b", /no JavaScript equivalent/], ["\\Gx", /\\G/]])
  assert.throws(() => prepare(p, "", "net"), re);
assert.throws(() => prepare("(", ""), /Invalid regular expression/);
assert.throws(() => prepare("a".repeat(5001)), /under 5,000/);

// Attack shapes: nested loops first, the failing character from outside the loop, leading text repeated.
const first = (p, f = "") => attacks(p, f)[0];
assert.deepEqual(first("^(a+)+$"), { prefix: "", pump: "a", suffix: "\u0000" });
assert.ok(attacks("^(\\(.*\\)|[^()]+)*$").some(a => a.pump === "a" && a.suffix === "("), "a stop character the loop refuses");
assert.ok(attacks("<!--(.*?)--\\s*>").some(a => a.pump === "<!--"), "an unanchored search restarting at each lead-in");
assert.ok(attacks("^\\s*(.*?)\\s*$").some(a => a.prefix === " a" && a.pump === " "), "an earlier optional loop taking a turn");
assert.deepEqual(attacks("^\\d{4}-\\d{2}$"), [], "nothing unbounded, nothing to try");
assert.equal(build({ prefix: "<", pump: "ab", suffix: "!" }, 3), "<ababab!");
assert.equal(sizes({ pump: "abcd" }).at(-1), 16000, "inputs stay under 64,000 characters");

// Classification from timings: [repeats, ms].
assert.equal(classify([[16, 1], [20, 16], [24, 250]], null).kind, "exponential");
assert.equal(classify([[16, .1], [20, .2]], 24).kind, "exponential");
assert.deepEqual(classify([[1000, 1], [2000, 4], [4000, 16], [8000, 64], [16000, 256]], null), { kind: "polynomial", degree: 2 });
assert.deepEqual(classify([[500, 5], [1000, 40], [2000, 320]], null), { kind: "polynomial", degree: 3 });
assert.equal(classify([[64000, 3]], null), null);
assert.equal(prepare("^(\\w+)\\1(?=x)$").blockers.join(), "backreferences,lookarounds");

// One real timing of each kind, with a short watchdog in place of the page's worker.
function measure(p, f = "") {
  const r = prepare(p, f), ctx = vm.createContext({ re: new RegExp(r.pattern, r.flags), t: "" }), script = new vm.Script("re.test(t)");
  for (const a of r.attacks) {
    const points = []; let hung = null;
    for (const n of sizes(a)) {
      ctx.t = build(a, n); const start = performance.now();
      try { script.runInContext(ctx, { timeout: 400 }); } catch { hung = n; break; }
      points.push([n, performance.now() - start]); if (points.at(-1)[1] >= SLOW) break;
    }
    const c = classify(points, hung); if (c) return c.kind;
  }
  return "ok";
}
assert.equal(measure("^(\\w+\\s?)*$"), "exponential");
assert.equal(measure("\\s+$"), "polynomial");
assert.equal(measure("^[a-z0-9._-]+@[a-z0-9.-]+$", "i"), "ok");

// Wiring.
assert.match(read("regex-tools.html"), /new Worker\(WORKER\)/);
assert.match(read("regex-worker.js"), /importScripts\(`regex-tools\.js\$\{self\.location\.search\}`\)/);
assert.match(read("tools.html"), /href="regex-tools\.html"/);
assert.match(read("_redirects"), /^\/regex +\/regex-tools +302$/m);

console.log("Regex slow-input finder OK — pasted literals, .NET rewrites and refusals, attack shapes, classification, and real exponential, polynomial and safe timings.");
