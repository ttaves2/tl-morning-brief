// A markdown note of the stories on screen, plus the news page's link format.
// Story text is untrusted — the morning file, or a story imported from a backup — so it is
// flattened onto indented list lines. A title must not be able to become a heading, a new
// item, or a markdown link. URLs sit on their own line for the same reason: link syntax
// would let a title's "]" close the label and point somewhere else.
window.BriefCopy = (() => {
  const oneLine = value => String(value ?? "").replace(/\s+/g, " ").trim();

  // Flattening stops text breaking OUT of its line, but not what it contains. A title of
  // "[Patch now](https://evil.example)" is still a complete link once pasted into anything
  // that renders markdown, and "<img onerror=…>" is raw HTML in renderers that allow it.
  // So untrusted text also gets the characters that make links, images, HTML and autolinks
  // escaped, plus a leading marker that would start a heading, quote or list (in CommonMark
  // "- # x" is a list item containing a heading). Emphasis is left alone: harmless, and
  // escaping it would litter a plain-text paste with backslashes. Backslash goes first so a
  // title cannot pre-escape its way past the rest.
  const inline = value => oneLine(value)
    .replace(/[\\[\]<]/g, ch => "\\" + ch)
    .replace(/^([#>+*|=-]|\d+[.)])/, "\\$1");

  function httpsUrl(value) {
    const url = oneLine(value);
    if (!/^https:\/\/\S+$/.test(url)) return "";
    try {
      const parsed = new URL(url);
      // Credentials in a note are a leak, not a link. Reject them rather than strip them:
      // a stripped URL is a different address than the one the story named.
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) return "";
      return url;
    } catch {
      return "";
    }
  }

  // What the reader is looking at, in words. Empty means the whole brief — the note must
  // not imply a filter that is not on.
  function scopeText(view = {}, labels = {}) {
    const parts = [];
    if (view.cat && view.cat !== "all") parts.push(oneLine(labels[view.cat] || view.cat));
    if (view.query) parts.push(`matching "${inline(view.query)}"`);
    if (view.hideRead) parts.push("unread only");
    if (view.mineOnly) parts.push("matching your stack");
    if (view.savedOnly) parts.push("saved only");
    return parts.join(", ");
  }

  function markdown({ updated, stories, labels, scope, href, archive = false } = {}) {
    const rows = (Array.isArray(stories) ? stories : []).filter(story => story && typeof story === "object");
    const bits = [`${rows.length} ${rows.length === 1 ? "story" : "stories"}`];
    const when = oneLine(updated);
    if (when) bits.push(`updated ${when}`);
    const scopeLine = oneLine(scope);
    if (scopeLine) bits.push(scopeLine);
    const lines = [archive ? "# Morning brief archive" : "# Morning brief", bits.join(" · ")];
    const page = httpsUrl(href);
    if (page) lines.push(page);
    lines.push("");
    if (!rows.length) {
      lines.push("Nothing in this view.");
      return lines.join("\n") + "\n";
    }
    let category = null;
    for (const story of rows) {
      const cat = oneLine(story.category) || "other";
      if (cat !== category) {
        category = cat;
        lines.push(`## ${oneLine(labels?.[cat] || cat)}`, "");
      }
      lines.push(`- ${inline(story.title) || "Untitled"}`);
      const url = httpsUrl(story.url);
      if (url) lines.push(`  ${url}`);
      const summary = inline(story.summary);
      if (summary) lines.push(`  ${summary}`);
      const dates = archive
        ? [story.published && `Published ${inline(story.published)}`, story.retired && `Retired ${inline(story.retired)}`]
        : [inline(story.published)];
      const meta = [inline(story.source), ...dates].filter(Boolean).join(" · ");
      if (meta) lines.push(`  ${meta}`);
      const stack = Array.isArray(story.stack) ? story.stack.map(inline).filter(Boolean) : [];
      if (stack.length) lines.push(`  Matches your stack: ${stack.join(", ")}`);
      lines.push("");
    }
    return lines.join("\n").trimEnd() + "\n";
  }

  // The caller supplies only visible CVEs, in their displayed order, with local statuses.
  function patchMarkdown({ rows = [], status = "open", query = "", at = "", notice = "" } = {}) {
    const names = { open: "Open", patched: "Patched", na: "Not affected", all: "All" };
    const visible = rows.filter(row => row && /^CVE-\d{4}-\d{4,}$/.test(row.id));
    const lines = ["# Morning brief patch list",
      `${visible.length} ${visible.length === 1 ? "CVE" : "CVEs"} · ${names[status] || "All"}${query.trim() ? ` · matching "${inline(query)}"` : ""}`];
    if (at) lines.push(`Copied ${inline(at)}`);
    lines.push("Statuses are local to this browser. This note is a snapshot, not a backup.",
      "Exploited means a story reports attacks in the wild or CISA's KEV lists the CVE; no flag does not mean no exploitation.");
    if (notice) lines.push(`Notice: ${inline(notice)}`);
    lines.push("");
    if (!visible.length) lines.push("Nothing in this view.");
    for (const row of visible) {
      lines.push(`## ${row.id} — ${names[row.state] || "Open"}${row.exploited === true ? " · Exploited" : ""}`, "");
      if (row.kev && /^\d{4}-\d{2}-\d{2}$/.test(row.kev.due)) lines.push(`CISA KEV due date ${row.kev.due}${row.kev.ransomware === true ? " · known ransomware use" : ""}${row.kev.saved ? " · saved KEV data; check CISA for updates" : ""}`, "");
      for (const story of row.stories || []) {
        lines.push(`- ${inline(story.title) || "Untitled"}`);
        const url = httpsUrl(story.url);
        if (url) lines.push(`  ${url}`);
        const meta = [inline(story.source), inline(story.published),
          story.localSnapshot ? "saved locally" : story.retired ? "archived" : ""].filter(Boolean).join(" · ");
        if (meta) lines.push(`  ${meta}`);
      }
      lines.push("");
    }
    return lines.join("\n").trimEnd() + "\n";
  }

  // The week as one note for a team chat: what is exploited, what was published, what ends and
  // what is coming. Titles and links only; the summaries are a click away and would make a long
  // paste. `week` is Week.pick()'s result.
  function weekMarkdown(week = {}, { labels = {}, href = "" } = {}) {
    const list = value => Array.isArray(value) ? value : [];
    const stories = list(week.stories), lines = [`# Morning brief: ${inline(week.from)} to ${inline(week.to)}`];
    lines.push(`${stories.length} ${stories.length === 1 ? "story" : "stories"} published in these seven days`);
    const page = httpsUrl(href);
    if (page) lines.push(page);
    lines.push("");
    const exploited = list(week.exploited).map(row => ({ story: row?.story || {}, due: /^\d{4}-\d{2}-\d{2}$/.test(row?.due || "") ? row.due : "",
      ids: list(row?.ids).filter(id => /^CVE-\d{4}-\d{4,}$/.test(id)) })).filter(row => row.ids.length);
    if (exploited.length) {
      lines.push("## Exploited: patch first", "");
      for (const row of exploited) {
        lines.push(`- ${row.ids.join(", ")}: ${inline(row.story.title) || "Untitled"}${row.due ? ` (CISA due ${row.due})` : ""}`);
        const url = httpsUrl(row.story.url);
        if (url) lines.push(`  ${url}`);
      }
      lines.push("");
    }
    let category = null;
    for (const story of stories) {
      const cat = oneLine(story.category) || "other";
      if (cat !== category) {
        if (category !== null) lines.push("");
        category = cat;
        lines.push(`## ${oneLine(labels[cat] || cat)}`, "");
      }
      lines.push(`- ${inline(story.title) || "Untitled"}`);
      const url = httpsUrl(story.url);
      if (url) lines.push(`  ${url}`);
      const meta = [inline(story.source), inline(story.published)].filter(Boolean).join(" · ");
      if (meta) lines.push(`  ${meta}`);
    }
    if (stories.length) lines.push("");
    const deadlines = list(week.deadlines);
    if (deadlines.length) {
      lines.push("## Support ending in the next 30 days", "");
      for (const r of deadlines) lines.push(`- ${inline(r.name)}: ${inline(r.eol)}`);
      lines.push("");
    }
    const events = list(week.events);
    if (events.length) {
      lines.push("## Coming up in the next 14 days", "");
      for (const e of events) lines.push(`- ${inline(e.name)}: ${inline(e.start)}${e.end && e.end !== e.start ? ` to ${inline(e.end)}` : ""}`);
      lines.push("");
    }
    if (!stories.length && !exploited.length && !deadlines.length && !events.length) lines.push("Nothing this week.");
    return lines.join("\n").trimEnd() + "\n";
  }

  // The hardening checklist as a markdown task list, for a GitHub issue or a work item: one
  // section per area, "- [x]" for what is ticked here, the why and the official source under each.
  // `openOnly` leaves the ticked ones out, which is what a backlog wants.
  function taskMarkdown(items, done, { openOnly = false, href = "", at = "" } = {}) {
    const rows = (Array.isArray(items) ? items : []).filter(item => item && typeof item.title === "string");
    const ticked = rows.filter(item => done.has(item.id)).length;
    const lines = [`# Hardening checklist: ${ticked} of ${rows.length} done`];
    const from = [httpsUrl(href) && `From ${httpsUrl(href)}`, at && `copied ${inline(at)}`].filter(Boolean).join(", ");
    if (from) lines.push(from);
    lines.push("Ticks are from one browser; check each item against the app before closing it.");
    let area = null;
    for (const item of rows) {
      const isDone = done.has(item.id);
      if (openOnly && isDone) continue;
      if (item.area !== area) { area = item.area; lines.push("", `## ${inline(area) || "Other"}`, ""); }
      lines.push(`- [${isDone ? "x" : " "}] ${inline(item.title)}`);
      const why = inline(item.why);
      if (why) lines.push(`  ${why}`);
      const url = httpsUrl(item.url);
      if (url) lines.push(`  ${inline(item.source) || "Source"}: ${url}`);
    }
    if (openOnly && ticked === rows.length) lines.push("", "Nothing left: every item is ticked.");
    return lines.join("\n").trimEnd() + "\n";
  }

  // The link is the only memory of a filtered view. It is not written to localStorage:
  // a later visit to the plain page must not silently hide stories.
  function readView(search, options = {}) {
    const allowed = new Set(options.categories || ["security", "dotnet", "angular", "azure", "ai"]);
    const raw = typeof search === "string" ? search.replace(/^\?/, "") : "";
    const params = new URLSearchParams(raw);
    const cat = params.get("cat");
    return {
      cat: allowed.has(cat) ? cat : "all",
      query: oneLine(params.get("q") || "").slice(0, 200),
      hideRead: params.get("hide") === "read",
      mineOnly: params.get("mine") === "1",
      savedOnly: params.get("saved") === "1"
    };
  }

  function writeView(view = {}) {
    const params = new URLSearchParams();
    if (view.cat && view.cat !== "all") params.set("cat", view.cat);
    const query = oneLine(view.query || "").slice(0, 200);
    if (query) params.set("q", query);
    if (view.hideRead) params.set("hide", "read");
    if (view.mineOnly) params.set("mine", "1");
    if (view.savedOnly) params.set("saved", "1");
    const q = params.toString();
    return q ? `?${q}` : "";
  }

  function filename(updated) {
    const day = oneLine(updated).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? `morning-brief-${day}.md` : "morning-brief.md";
  }

  return { markdown, patchMarkdown, weekMarkdown, taskMarkdown, readView, writeView, scopeText, filename, httpsUrl };
})();
