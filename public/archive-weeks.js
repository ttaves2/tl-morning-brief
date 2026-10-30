// Groups and filters archived stories by published or retired week, newest week first.
//
// Weeks start on Monday and are computed in UTC from the YYYY-MM-DD date, so a reader's
// timezone cannot move a story into a neighbouring week. Year boundaries are the usual
// place for this kind of arithmetic to go wrong; scripts/test-archive.mjs covers them.
window.ArchiveWeeks = (() => {
  const weekOf = day => {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);   // back to Monday
    return d.toISOString().slice(0, 10);
  };

  // Filtering and the explanatory badge must always use the same match as the news page.
  const matches = s => (window.Stack && typeof window.Stack.hits === "function")
    ? window.Stack.hits(`${s?.title || ""} ${s?.summary || ""} ${s?.source || ""}`)
    : [];

  function select(stories, { cat = "all", query = "", mineOnly = false } = {}) {
    const term = String(query || "").trim().toLowerCase();
    return (stories || []).filter(s => {
      if (!s) return false;
      if (cat !== "all" && s.category !== cat) return false;
      if (mineOnly && !matches(s).length) return false;
      if (term) {
        const hay = `${s.title || ""} ${s.summary || ""} ${s.source || ""} ${s.published || ""} ${s.retired || ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }

  function group(stories, by = "published") {
    const field = by === "retired" ? "retired" : "published";
    const weeks = new Map();
    for (const s of stories || []) {
      const day = s?.[field] || s?.published;
      if (!day) continue;
      const w = weekOf(day);
      if (!weeks.has(w)) weeks.set(w, []);
      weeks.get(w).push(s);
    }
    for (const list of weeks.values()) {
      list.sort((a, b) => {
        const d1 = a[field] || a.published || "";
        const d2 = b[field] || b.published || "";
        const cmp = d2.localeCompare(d1);
        if (cmp !== 0) return cmp;
        return (b.published || "").localeCompare(a.published || "");
      });
    }
    return [...weeks].sort((a, b) => b[0].localeCompare(a[0]));
  }

  function readView(search) {
    const base = window.BriefCopy.readView(search);
    const params = new URLSearchParams(search);
    return { cat: base.cat, query: (params.get("q") || "").slice(0, 200),
      mineOnly: base.mineOnly, groupBy: params.get("by") === "retired" ? "retired" : "published" };
  }

  function writeView(view = {}) {
    // Reuse the common category/Mine format, but preserve literal whitespace in archive searches.
    const params = new URLSearchParams(window.BriefCopy.writeView({cat: view.cat, mineOnly: view.mineOnly}));
    const query = String(view.query || "").slice(0, 200).trim();
    if (query) params.set("q", query);
    if (view.groupBy === "retired") params.set("by", "retired");
    const result = params.toString();
    return result ? `?${result}` : "";
  }

  return { weekOf, matches, select, group, readView, writeView };
})();
