import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../public/theme.js", import.meta.url), "utf8");
const SHIPPED = ["#f6f7f9", "#0f1115"]; // theme-color tags as pages ship them: one per system scheme
const BG = { light: "#f6f7f9", dark: "#0f1115", terminal: "#070d08" };

// Loads theme.js against a fake page and returns its handles.
function page({ systemDark = false, saved = null, blocked = false } = {}) {
  const root = { dataset: { theme: "auto" } };
  const button = { setAttribute() {} };
  const stored = new Map(saved === null ? [] : [["theme", saved]]);
  const guard = fn => (...a) => { if (blocked) throw Error("Blocked"); return fn(...a); };
  const store = { getItem: guard(k => stored.get(k) ?? null), setItem: guard((k, v) => stored.set(k, v)),
    removeItem: guard(k => stored.delete(k)) };
  const metas = SHIPPED.map(content => ({ content }));
  const bg = () => BG[root.dataset.theme] ?? (systemDark ? BG.dark : BG.light);
  let keydown;
  vm.runInNewContext(source, { document: { documentElement: root, querySelectorAll: () => metas,
    getElementById: () => button,
    addEventListener: (type, fn) => { if (type === "DOMContentLoaded") fn(); else if (type === "keydown") keydown = fn; } },
    getComputedStyle: () => ({ getPropertyValue: () => ` ${bg()}` }),
    localStorage: store, matchMedia: () => ({ matches: systemDark }) });
  const type = (list, target = {}, mods = {}) => list.split(" ").forEach(key => keydown({ key, target, ...mods }));
  return { root, button, stored, bar: () => metas.map(m => m.content), bg, type };
}

// The light/dark toggle, unchanged.
for (const [systemDark, saved, blocked] of [[true, null, false], [false, null, false],
  [true, "light", false], [false, "dark", false], [true, "invalid", false], [true, null, true]]) {
  const p = page({ systemDark, saved, blocked });
  const wasDark = saved === "dark" || (saved !== "light" && systemDark);
  // A saved choice recolours the bar on load; no choice leaves the per-scheme tags alone.
  assert.deepEqual(p.bar(), p.root.dataset.theme === "auto" ? SHIPPED : [p.bg(), p.bg()], "bar on load");
  p.button.onclick();
  assert.equal(p.root.dataset.theme, wasDark ? "light" : "dark", "first click must change the effective theme");
  assert.deepEqual(p.bar(), [p.bg(), p.bg()], "the bar follows the toggle");
  p.button.onclick();
  assert.equal(p.root.dataset.theme, wasDark ? "dark" : "light");
  assert.deepEqual(p.bar(), [p.bg(), p.bg()]);
}

// The hidden terminal theme.
const CODE = "ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight";
let p = page();
p.type(CODE);
assert.equal(p.root.dataset.theme, "terminal", "the code switches it on");
assert.equal(p.stored.get("theme"), "terminal", "and it is remembered");
assert.deepEqual(p.bar(), [BG.terminal, BG.terminal]);
p.type(CODE);
assert.equal(p.root.dataset.theme, "auto", "the code again switches it off");
assert.equal(p.stored.has("theme"), false, "back to following the system");
assert.deepEqual(p.bar(), SHIPPED, "and the bar goes back to the shipped per-scheme colours");

p = page({ saved: "terminal" });
assert.equal(p.root.dataset.theme, "terminal", "a saved terminal theme loads");
p.button.onclick();
assert.equal(p.root.dataset.theme, "auto", "the theme button leaves it");
assert.deepEqual(p.bar(), SHIPPED);

p = page();
p.type("ArrowUp " + CODE);
assert.equal(p.root.dataset.theme, "terminal", "an extra press first still counts (the last eight keys decide)");
p = page();
p.type("ArrowUp ArrowUp ArrowDown j ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight");
assert.equal(p.root.dataset.theme, "auto", "another key in between breaks it");
p = page();
p.type(CODE, { closest: s => (s.includes("textarea") ? {} : null) });
assert.equal(p.root.dataset.theme, "auto", "arrows typed in a text field never count");
p = page();
p.type("ArrowUp ArrowUp ArrowDown ArrowDown");
p.type("ArrowLeft", { closest: () => ({}) });
p.type("ArrowRight ArrowLeft ArrowRight");
assert.equal(p.root.dataset.theme, "auto", "a key in a field resets the sequence");
p = page();
p.type(CODE, {}, { ctrlKey: true });
assert.equal(p.root.dataset.theme, "auto", "modifier shortcuts never count");
p = page({ blocked: true });
p.type(CODE);
assert.equal(p.root.dataset.theme, "terminal", "works for the visit when storage is blocked");

console.log("theme OK — system preference, overrides, invalid preference, blocked storage, browser bar colour, hidden terminal theme");
