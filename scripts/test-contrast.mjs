// Checks the theme colours in style.css meet WCAG AA contrast. Run: node scripts/test-contrast.mjs
//
// Category tags, warnings and badges are small coloured text, and several surfaces sit on the
// page background rather than a white card: a read story, a resolved CVE, a code sample. The
// light Angular pink passed on a card (4.60:1) but failed on the page (4.29:1), which is where
// every read Angular story's tag sits. So every text colour is checked against BOTH surfaces.
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../public/style.css", import.meta.url), "utf8");
let failed = 0;
const fail = msg => { failed++; console.error(`FAIL ${msg}`); };

const vars = block => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3}(?:[0-9a-f]{3})?)\b/gi)]
  .map(([, name, value]) => [name, value.length === 4 ? "#" + [...value.slice(1)].map(c => c + c).join("") : value.toLowerCase()]));
const light = vars(css.match(/:root\{([^}]*)\}/)[1]);
const autoDark = vars(css.match(/@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{([^}]*)\}/)[1]);
const manualDark = vars(css.match(/:root\[data-theme="dark"\]\{([^}]*)\}/)[1]);
// The hidden terminal theme (theme.js) gets the same checks as the two real ones.
const terminal = vars(css.match(/:root\[data-theme="terminal"\]\{([^}]*)\}/)[1]);

// The dark palette is written twice: once for the OS setting, once for the manual toggle. If they
// drift, the same reader sees different colours depending on how they chose dark mode.
if (JSON.stringify(autoDark) !== JSON.stringify(manualDark))
  fail(`the two dark palettes differ: ${Object.keys({ ...autoDark, ...manualDark }).filter(k => autoDark[k] !== manualDark[k]).join(", ")}`);

const luminance = hex => {
  const [r, g, b] = hex.slice(1).match(/../g).map(x => parseInt(x, 16) / 255)
    .map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

// Every colour used for text, on both surfaces; then the badges that invert it (page-coloured
// text on a filled pill: pressed pills, the "affects you" badge, checked stack choices).
const TEXT = ["fg", "muted", "accent", "sec", "net", "ng", "az", "ai", "warn", "ok"];
for (const [theme, t] of [["light", light], ["dark", manualDark], ["terminal", terminal]]) {
  for (const name of [...TEXT, "bg", "card"]) if (!t[name]) fail(`${theme}: --${name} is not defined as a hex colour`);
  for (const fg of TEXT) for (const bg of ["bg", "card"]) {
    const r = ratio(t[fg], t[bg]);
    if (r < 4.5) fail(`${theme}: --${fg} on --${bg} is ${r.toFixed(2)}:1, below 4.5:1`);
  }
  for (const fill of ["fg", "accent"]) {
    const r = ratio(t.bg, t[fill]);
    if (r < 4.5) fail(`${theme}: --bg text on a --${fill} fill is ${r.toFixed(2)}:1, below 4.5:1`);
  }
}

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("contrast OK — every text colour on page and card at 4.5:1 or more, in all three themes; dark palettes agree");
