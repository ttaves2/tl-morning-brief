// Search everything: one query across the tools, reference pages, news, archive, patch list, radar,
// hardening checklist, tips, events and changelog. Each page already searches itself; this is for "where was
// that?" when you do not know which page. Literal and case-insensitive: every word must appear
// somewhere in an entry, and nothing typed is treated as a pattern or markup.
window.SiteSearch = (() => {
  const KINDS = [
    ["tool", "Tools"], ["page", "Pages"], ["news", "News"], ["cve", "Patch list"], ["radar", "Release radar"],
    ["hardening", "Hardening checklist"], ["tip", "Tips"], ["event", "Coming up"], ["archive", "Archive"], ["change", "Changelog"]
  ];
  const list = v => Array.isArray(v) ? v : [];
  const https = u => typeof u === "string" && /^https:\/\//.test(u);
  const page = u => typeof u === "string" && /^[a-z0-9-]+\.html$/.test(u);

  // → [{ kind, title, text, meta, url }]. Every source is optional; one that did not load is just absent.
  // `url` is an https link or a page on this site, never anything else.
  function index({ news, archive, tips, hardening, events, releases, models, changelog, tools, pages, kev, now = Date.now() } = {}) {
    const docs = [];
    const add = (kind, title, text, meta, url) => {
      if (typeof title === "string" && title && (https(url) || page(String(url).split(/[?#]/)[0]))) docs.push({ kind, title, text, meta, url });
    };
    for (const t of list(tools)) add("tool", t.title, `${t.summary || ""} ${t.keywords || ""}`, "", t.url);
    // Sections of the reference pages (the upgrade guide's changes, the About page), read from the pages by search.html.
    for (const p of list(pages)) add("page", p.title, p.text || "", p.meta || "", p.url);
    const live = new Set(list(news).map(s => s && s.url));
    for (const s of list(news)) add("news", s.title, `${s.summary} ${s.source}`, `${s.source} · ${s.published}`, s.url);
    // A story on both pages is listed once, as news.
    const archived = list(archive).filter(s => s && typeof s.published === "string").sort((a, b) => b.published.localeCompare(a.published));
    for (const s of archived) if (!live.has(s.url)) add("archive", s.title, `${s.summary} ${s.source}`, `${s.source} · ${s.published}`, s.url);
    if (window.Patches) for (const r of window.Patches.collect([...list(news), ...list(archive)].filter(s => s && s.title && s.published), kev))
      add("cve", r.id, r.stories.map(s => s.title).join(" "), `${r.exploited ? "Exploited · " : ""}${r.stories[0].title}`, `patches.html?q=${r.id}`);
    for (const r of list(releases)) add("radar", r.name, `${r.track} ${r.version} ${r.note || ""} ${r.stack}`, `End of support ${r.eol}`, ItemLinks.href("radar", r));
    for (const h of list(hardening)) add("hardening", h.title, `${h.area} ${h.why} ${h.source}`, h.area, ItemLinks.href("hardening", h));
    for (const t of list(tips)) add("tip", t.title, `${t.body} ${t.code || ""} ${t.source}`, t.date, ItemLinks.href("tip", t));
    // What the Coming up page shows: finished events stay in the file until the morning run next touches it.
    const upcoming = window.Events ? window.Events.agenda(list(events), now, list(releases), list(models)) : list(events);
    for (const e of upcoming) add("event", e.name, `${e.where} ${e.about} ${e.source}`, e.end && e.end !== e.start ? `${e.start} to ${e.end}` : e.start, ItemLinks.href("event", e));
    for (const c of list(changelog)) add("change", c.title, `${c.summary} ${c.model} ${c.agent || ""}`, String(c.at || "").slice(0, 10), page(c.link) ? c.link : "changelog.html");
    return docs;
  }

  // → [[label, results]] in KINDS order, groups with no match left out. Within a group, entries whose
  // title holds every word come first; otherwise the order of the source (newest first where it has one).
  function search(docs, query) {
    const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
    if (!words.length) return [];
    const hits = list(docs).filter(d => { const hay = `${d.title} ${d.text}`.toLowerCase(); return words.every(w => hay.includes(w)); });
    const inTitle = d => words.every(w => d.title.toLowerCase().includes(w));
    return KINDS.map(([kind, label]) => {
      const group = hits.filter(d => d.kind === kind);
      const newest = ["change", "tip"].includes(kind) ? group.reverse() : group;   // those two files are oldest first
      return [label, [...newest.filter(inTitle), ...newest.filter(d => !inTitle(d))]];
    }).filter(([, rows]) => rows.length);
  }

  return { index, search, KINDS };
})();
