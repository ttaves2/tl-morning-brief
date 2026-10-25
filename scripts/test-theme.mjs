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
  vm.runInNewContext(source, { document: { documentElement: root,
    getElementById: () => button, addEventListener: (_, fn) => fn() },
    localStorage: store, matchMedia: () => ({ matches: systemDark }) });
  const wasDark = saved === "dark" || (saved !== "light" && systemDark);
  button.onclick();
  assert.equal(root.dataset.theme, wasDark ? "light" : "dark", "first click must change the effective theme");
  button.onclick();
  assert.equal(root.dataset.theme, wasDark ? "dark" : "light");
}
console.log("theme OK — system preference, overrides, invalid preference, blocked storage");
