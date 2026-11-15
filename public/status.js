// Site status: is every content file being refreshed as prompts/morning.md says it should be?
// The site is kept up by unattended runs, and the morning prompt tells a run that cannot search
// to change nothing and stop. The news page warns when the news goes quiet (freshness.js); this
// does the same for every file, so a radar nobody has checked for a fortnight is visible too.
window.SiteStatus = (() => {
  const HOUR = 36e5;
  // Cadences are prompts/morning.md's. `lateAfter` is in hours; null means no schedule to miss,
  // and the file is shown with its age only. The 30 hours are freshness.js's, for the same reason.
  const FILES = [
    { file: "news.json", what: "News", page: "index.html", cadence: "every morning", lateAfter: 30 },
    { file: "tips.json", what: "Tip of the day", page: "tips.html", cadence: "every morning", lateAfter: 30 },
    { file: "archive.json", what: "Archive", page: "archive.html", cadence: "with each news refresh", lateAfter: null },
    { file: "releases.json", what: "Release radar", page: "releases.html", cadence: "weekly", lateAfter: 8 * 24 },
    { file: "kev.json", what: "CISA KEV due dates", page: "patches.html", cadence: "every morning", lateAfter: 30 },
    { file: "models.json", what: "Azure OpenAI model retirements", page: "aoai-tools.html", cadence: "every morning", lateAfter: 30 },
    { file: "events.json", what: "Coming up", page: "events.html", cadence: "when an event is announced", lateAfter: null },
    { file: "hardening.json", what: "Hardening checklist", page: "hardening.html", cadence: "rarely", lateAfter: null },
    { file: "stack.json", what: "Stack catalog", page: "releases.html", cadence: "rarely", lateAfter: null }
  ];

  function ago(hours) {
    if (hours < 1) return "less than an hour ago";
    if (hours < 48) return `${Math.floor(hours)} hour${Math.floor(hours) === 1 ? "" : "s"} ago`;
    return `${Math.floor(hours / 24)} days ago`;
  }

  // `data` maps a file name to its parsed JSON, or null when it did not load.
  // → one row per file: { what, page, cadence, state: "ok" | "late" | "unscheduled" | "unreadable", text, updated }
  function rows(data, now = Date.now()) {
    return FILES.map(f => {
      const d = data[f.file];
      const t = d ? Date.parse(d.updated) : NaN;
      const base = { what: f.what, page: f.page, cadence: f.cadence, updated: d ? d.updated : null };
      if (!d) return { ...base, state: "unreadable", text: `${f.file} did not load.` };
      if (Number.isNaN(t)) return { ...base, state: "unreadable", text: `${f.file} has no readable "updated" stamp.` };
      const hours = Math.max(0, (now - t) / HOUR);   // a future stamp is clock skew, not news from tomorrow
      const list = Object.values(d).find(Array.isArray) || [];
      const text = `Updated ${ago(hours)} · ${list.length} ${list.length === 1 ? "entry" : "entries"} · refreshed ${f.cadence}`;
      const state = f.lateAfter == null ? "unscheduled" : hours >= f.lateAfter ? "late" : "ok";
      return { ...base, state, text: state === "late" ? `${text}, so a refresh was missed` : text };
    });
  }

  // The newest change, and the newest code review, from changelog.json's entries.
  function changes(entries) {
    const list = Array.isArray(entries) ? entries : [];
    return { last: list[list.length - 1] || null, review: [...list].reverse().find(e => e.title === "Code review") || null };
  }

  return { FILES, rows, changes, ago };
})();
