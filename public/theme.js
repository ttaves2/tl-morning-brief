// One theme control for every page, including browsers that block storage.
(() => {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") root.dataset.theme = saved;
  } catch {}
  document.addEventListener("DOMContentLoaded", () => {
    const button = document.getElementById("theme");
    if (!button) return;
    button.setAttribute("aria-label", "Toggle theme");
    button.onclick = () => {
      const current = root.dataset.theme;
      const dark = current === "dark" || (current !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
      const next = dark ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("theme", next); } catch {}
    };
  });
})();
