import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../public/theme.js", import.meta.url), "utf8");
for (const [systemDark, saved, blocked] of [[true, null, false], [false, null, false],
  [true, "light", false], [false, "dark", false], [true, "invalid", false], [true, null, true]]) {
  const root = { dataset: { theme: "auto" } };
  const button = { setAttribute() {} };
  const store = { getItem() { if (blocked) throw Error("Blocked"); return saved; },
    setItem() { if (blocked) throw Error("Blocked"); } };
  // theme-color tags start as the pages ship them: one per system scheme.
  const metas = [{ content: "#f6f7f9" }, { content: "#0f1115" }];
  const bg = () => ({ light: "#f6f7f9", dark: "#0f1115" })[root.dataset.theme] ?? (systemDark ? "#0f1115" : "#f6f7f9");
  vm.runInNewContext(source, { document: { documentElement: root, querySelectorAll: () => metas,
    getElementById: () => button, addEventListener: (_, fn) => fn() },
    getComputedStyle: () => ({ getPropertyValue: () => ` ${bg()}` }),
    localStorage: store, matchMedia: () => ({ matches: systemDark }) });
  const wasDark = saved === "dark" || (saved !== "light" && systemDark);
  const bar = () => metas.map(m => m.content);
  // A saved choice recolours the bar on load; no choice leaves the per-scheme tags alone.
  assert.deepEqual(bar(), root.dataset.theme === "auto" ? ["#f6f7f9", "#0f1115"] : [bg(), bg()], "bar on load");
  button.onclick();
  assert.equal(root.dataset.theme, wasDark ? "light" : "dark", "first click must change the effective theme");
  assert.deepEqual(bar(), [bg(), bg()], "the bar follows the toggle");
  button.onclick();
  assert.equal(root.dataset.theme, wasDark ? "dark" : "light");
  assert.deepEqual(bar(), [bg(), bg()]);
}
console.log("theme OK — system preference, overrides, invalid preference, blocked storage, browser bar colour");
