// "This week": the last seven days of the brief in one place, for a Friday catch-up or a note to
// the team. It only selects; every rule it applies belongs to the page that owns it, so the week
// can never disagree with them: exploitation from patches.js, deadlines from deadlines.js, dates
// from events.js. Story dates are calendar days in UTC, like the archive's weeks.
window.Week = (() => {
  const DAY = 864e5;
  const ORDER = ["security", "dotnet", "angular", "azure", "ai"];
  const day = t => new Date(t).toISOString().slice(0, 10);

  // `kev` is kev.json (CISA KEV entries), which marks a CVE exploited as it does on the patch list.
  // → { from, to, stories, exploited: [{ ids, story, due }], deadlines, events }. Every input may be missing: a file that
  // did not load leaves its section empty rather than the page blank.
  function pick({ news, archive, runtimes, events, models, kev, now = Date.now() } = {}) {
    const from = day(now - 6 * DAY), to = day(now);
    const seen = new Set();
    // The front page first, so a story that is on both keeps its live copy.
    const stories = [...(Array.isArray(news) ? news : []), ...(Array.isArray(archive) ? archive : [])]
      .filter(s => s && typeof s.url === "string" && typeof s.published === "string" &&
                   s.published >= from && s.published <= to && !seen.has(s.url) && seen.add(s.url))
      .sort((a, b) => (ORDER.indexOf(a.category) + 1 || 99) - (ORDER.indexOf(b.category) + 1 || 99)
                   || b.published.localeCompare(a.published));
    // One line per story: a story naming two exploited CVEs (PHP2Shell) is one thing to patch.
    const exploited = [];
    for (const r of window.Patches ? window.Patches.collect(stories, kev).filter(r => r.exploited) : []) {
      const same = exploited.find(e => e.story.url === r.stories[0].url);
      const due = r.kev ? r.kev.due : null;
      if (same) { same.ids.push(r.id); if (due && (!same.due || due < same.due)) same.due = due; }
      else exploited.push({ ids: [r.id], story: r.stories[0], due });
    }
    // The soonest CISA due date first, as on the patch list; stories with none keep their order after them.
    exploited.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
    const deadlines = window.Deadlines ? window.Deadlines.pressing(runtimes, { within: 30, expiredWithin: 0, now }) : [];
    const soon = day(now + 14 * DAY);
    const dates = window.Events ? window.Events.agenda(events, now, runtimes, models).filter(e => e.start <= soon) : [];
    return { from, to, stories, exploited, deadlines, events: dates };
  }

  return { pick };
})();
