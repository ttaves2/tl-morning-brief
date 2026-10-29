// One theme control for every page, including browsers that block storage.
(() => {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") root.dataset.theme = saved;
  } catch {}
  // The browser bar, and an installed app's title bar, take their colour from the theme-color
  // tags, which follow the system scheme. A manual choice overrides the scheme, so they follow it.
  const syncBar = () => {
    const theme = root.dataset.theme;
    if (theme !== "light" && theme !== "dark") return;
    const bg = getComputedStyle(root).getPropertyValue("--bg").trim();
    if (bg) for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = bg;
  };
  document.addEventListener("DOMContentLoaded", () => {
    syncBar();
    const button = document.getElementById("theme");
    if (!button) return;
    button.setAttribute("aria-label", "Toggle theme");
    button.onclick = () => {
      const current = root.dataset.theme;
      const dark = current === "dark" || (current !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
      const next = dark ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch {}
      syncBar();
    };
  });
})();
