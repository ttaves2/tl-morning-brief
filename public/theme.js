// One theme control for every page, including browsers that block storage.
// Hidden extra: ↑ ↑ ↓ ↓ ← → ← → switches to a green-phosphor "terminal" theme; the same keys, or
// the theme button, switch back to the system scheme.
(() => {
  const root = document.documentElement;
  const THEMES = ["light", "dark", "terminal"];
  const CODE = "ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight";
  try {
    const saved = localStorage.getItem("theme");
    if (THEMES.includes(saved)) root.dataset.theme = saved;
  } catch {}
  // The browser bar, and an installed app's title bar, take their colour from the theme-color
  // tags, which follow the system scheme. A manual choice overrides the scheme, so they follow it;
  // with no choice they go back to what the page shipped.
  let shipped = null;
  const syncBar = () => {
    const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
    shipped ??= metas.map(meta => meta.content);
    if (!THEMES.includes(root.dataset.theme)) return metas.forEach((meta, i) => { meta.content = shipped[i]; });
    const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
    if (bg) for (const meta of metas) meta.content = bg;
  };
  const set = theme => {
    if (theme) root.dataset.theme = theme; else root.dataset.theme = "auto";
    try { theme ? localStorage.setItem("theme", theme) : localStorage.removeItem("theme"); } catch {}
    syncBar();
  };
  document.addEventListener("DOMContentLoaded", () => {
    syncBar();
    const button = document.getElementById("theme");
    if (!button) return;
    button.setAttribute("aria-label", "Toggle theme");
    button.onclick = () => {
      const current = root.dataset.theme;
      if (current === "terminal") return set(null);
      const dark = current === "dark" || (current !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
      set(dark ? "light" : "dark");
    };
  });
  // Arrow keys still scroll: nothing here prevents them. Keys typed into a field never count.
  let keys = [];
  document.addEventListener("keydown", e => {
    const target = e.target;
    if (e.ctrlKey || e.altKey || e.metaKey || target?.isContentEditable ||
        target?.closest?.("input,textarea,select,[role='textbox']")) { keys = []; return; }
    keys = [...keys, e.key].slice(-8);
    if (keys.join(" ") !== CODE) return;
    keys = [];
    set(root.dataset.theme === "terminal" ? null : "terminal");
  });
})();
