// The patch list: CVEs read from the stories, and the reader's own status for each one.
//
// The point is persistence. A security story is on the front page for a day or two and then
// rotates into the archive, and a CVE you have not dealt with used to go with it. Status is
// stored per CVE, not per story, so it survives the daily refresh, and one CVE that appears in
// several stories (the Node Brotli flaw is in both a security and an Azure story: patch Node,
// or add the interim WAF rule) is tracked once.
window.Patches = (() => {
  const CVE = /\bCVE-\d{4}-\d{4,}\b/g;
  const IS_CVE = /^CVE-\d{4}-\d{4,}$/;
  const STATES = ["patched", "na"];          // "open" is the absence of a mark
  const KEY = "patch-state";
  const SNAPSHOTS = "patch-stories";
  const LIMIT = 500;
  const FORMAT = "morning-brief-patches";
  const CATEGORIES = ["security", "dotnet", "angular", "azure", "ai"];
  const ids = s => [...new Set(`${s.title} ${s.summary}`.match(CVE) || [])];
  const realDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

  // Stored snapshots are user-controlled input, just like imported saved stories.
  function snapshot(s) {
    if (!s || typeof s !== "object" || !CATEGORIES.includes(s.category) || !realDate(s.published)) return null;
    for (const [key, max] of [["title",1000], ["summary",8000], ["source",500], ["url",8192]])
      if (typeof s[key] !== "string" || !s[key].trim() || s[key].length > max) return null;
    try { if (new URL(s.url).protocol !== "https:") return null; } catch { return null; }
    if (s.retired !== undefined && (!realDate(s.retired) || s.retired < s.published)) return null;
    const clean = {category:s.category, title:s.title, summary:s.summary, source:s.source, url:s.url, published:s.published};
    if (s.retired) clean.retired = s.retired;
    const exploited = exploitedIn(s);
    if (exploited.length) clean.exploited = exploited;
    if (s.kev !== undefined) {
      if (!Array.isArray(s.kev) || s.kev.length > ids(s).length ||
          s.kev.some(e => !validKev(e) || !ids(s).includes(e.cve)) ||
          new Set(s.kev.map(e => e.cve)).size !== s.kev.length) return null;
      clean.kev = [...kevMap({entries:s.kev})].map(([cve, e]) => ({cve, ...e}));
    }
    return clean;
  }

  // `exploited` lists the CVEs a story's source says are exploited in the wild. Only ids the
  // story itself names count, so a stray or hostile entry cannot flag some other CVE.
  function exploitedIn(s) {
    if (!Array.isArray(s.exploited)) return [];
    const named = ids(s);
    return [...new Set(s.exploited.filter(id => typeof id === "string" && named.includes(id)))];
  }

  // kev.json's entries (CISA's Known Exploited Vulnerabilities, copied by scripts/kev.mjs) → Map of CVE → entry.
  // Anything malformed is dropped rather than shown with a wrong date.
  const validKev = e => e && typeof e.cve === "string" && IS_CVE.test(e.cve) &&
    realDate(e.added) && realDate(e.due) && e.due >= e.added && typeof e.ransomware === "boolean";
  function kevMap(kev) {
    const map = new Map();
    for (const e of Array.isArray(kev && kev.entries) ? kev.entries : [])
      if (validKev(e))
        map.set(e.cve, { added: e.added, due: e.due, ransomware: e.ransomware === true });
    return map;
  }

  // → [{ id, stories, exploited, kev }]. Exploited CVEs first, since they are the ones to patch today: a story's
  // source said so, or CISA's KEV lists the CVE (CISA's word, even for a story written before the listing).
  // Among them, the soonest KEV due date first; then by newest story, newest first.
  function collect(stories, kev) {
    const listed = kevMap(kev);
    // Cached metadata is a fallback, never a replacement for the current catalog entry.
    for (const s of stories || [])
      for (const [id, entry] of kevMap({entries:s.kev}))
        if (ids(s).includes(id) && !listed.has(id)) listed.set(id, {...entry, saved:true});
    const by = new Map();
    for (const s of stories || []) {
      for (const id of new Set(`${s.title} ${s.summary}`.match(CVE) || [])) {
        if (!by.has(id)) by.set(id, []);
        by.get(id).push(s);
      }
    }
    return [...by]
      .map(([id, list]) => ({ id, stories: list.sort((a, b) => b.published.localeCompare(a.published)),
                              exploited: listed.has(id) || list.some(s => exploitedIn(s).includes(id)), kev: listed.get(id) || null }))
      .sort((a, b) => b.exploited - a.exploited
                   || (a.kev ? a.kev.due : "9999").localeCompare(b.kev ? b.kev.due : "9999")
                   || b.stories[0].published.localeCompare(a.stories[0].published)
                   || b.id.localeCompare(a.id, undefined, { numeric: true }));
  }

  // "CISA KEV since 2026-10-30 · federal due date 2026-11-13, in 12 days". Days count UTC calendar days, as
  // CISA's dates are plain dates.
  function kevText(entry, now = Date.now()) {
    if (!entry) return "";
    const days = Math.round((Date.parse(entry.due) - Date.parse(new Date(now).toISOString().slice(0, 10))) / 864e5);
    const when = days === 0 ? "today" : days === 1 ? "tomorrow" : days > 1 ? `in ${days} days` : days === -1 ? "yesterday" : `${-days} days ago`;
    return `CISA KEV since ${entry.added} · federal due date ${entry.due}, ${when}${entry.ransomware ? " · known ransomware use" : ""}${entry.saved ? " · saved KEV data; check CISA for updates" : ""}`;
  }

  // A complete CVE selects that row, even when its story names several CVEs.
  // Other queries are literal text, across every story attached to the row.
  function search(rows, query = "") {
    const q = query.trim().toUpperCase();
    if (!q) return rows;
    if (IS_CVE.test(q)) return rows.filter(r => r.id === q);
    return rows.filter(r => r.id.includes(q) || r.stories.some(s =>
      [s.title, s.summary, s.source].some(value => String(value || "").toUpperCase().includes(q))));
  }

  // Compare identifiers only. A sibling CVE in the same story is a different row.
  function compareReport(rows, text) {
    if (text.length > 200000) return { rows: [], missing: [], error: "Use a report excerpt of 200,000 characters or fewer." };
    if (!text.trim()) return null;
    const wanted = new Set(text.toUpperCase().match(CVE) || []);
    if (!wanted.size) return { rows: [], missing: [], error: "No complete CVE IDs found. Paste IDs such as CVE-2026-1234." };
    const total = wanted.size;
    const matched = rows.filter(row => wanted.delete(row.id));
    return { rows: matched, missing: [...wanted], total };
  }

  // Storage is passed in so tests can hand it a broken one. Anything unrecognised in it is
  // ignored rather than trusted: this value is readable and writable by the reader.
  function open(storage) {
    let marks = {};
    try {
      const raw = JSON.parse(storage.getItem(KEY) || "{}");
      if (raw && typeof raw === "object" && !Array.isArray(raw))
        for (const [id, state] of Object.entries(raw))
          if (IS_CVE.test(id) && STATES.includes(state)) marks[id] = state;
    } catch {}   // a blocked or damaged store must not stop the page showing CVEs

    let snapshots = [], damaged = false;
    try {
      const text = storage.getItem(SNAPSHOTS);
      if (text) {
        if (text.length > 2000000) throw Error("oversized snapshots");
        const raw = JSON.parse(text);
        if (raw.version !== 1 || !Array.isArray(raw.stories) || raw.stories.length > LIMIT) throw Error("unknown snapshots");
        snapshots = raw.stories.map(snapshot).filter(s => s && ids(s).length);
        damaged = snapshots.length !== raw.stories.length;
      }
    } catch { damaged = true; }

    return {
      get: id => marks[id] || "open",
      sync(current, kev) {
        const live = (current || []).map(snapshot).filter(Boolean);
        const listed = kevMap(kev);
        // The published subset covers only IDs still in the feeds. Absence can correct a
        // current CVE, but says nothing about a CVE whose last story has been pruned.
        // Failed/malformed catalog loads must not erase a previously saved listing.
        const authoritative = Array.isArray(kev && kev.entries) && kev.entries.every(validKev);
        const currentIds = new Set(live.flatMap(ids));
        const urls = new Set(live.map(s => s.url));
        const by = new Map(snapshots.map(s => [s.url, s]));
        const previous = new Map();
        for (const s of snapshots) for (const [id, e] of kevMap({entries:s.kev})) previous.set(id, e);
        for (const s of live) {
          // A corrected current story that no longer names a CVE supersedes its old copy.
          if (ids(s).length) by.set(s.url, s); else by.delete(s.url);
        }
        const all = [...by.values()].map(s => {
          const clean = {...s};
          delete clean.kev;
          const entries = ids(s).flatMap(cve => {
            const entry = listed.get(cve) || (authoritative && currentIds.has(cve) ? null : previous.get(cve));
            return entry ? [{cve, ...entry}] : [];
          });
          if (entries.length) clean.kev = entries;
          return clean;
        }).sort((a,b) => b.published.localeCompare(a.published));
        const pending = s => ids(s).some(id => !marks[id]);
        const unresolved = all.filter(pending);
        // Evict resolved history first. Never silently evict unresolved work to make room.
        const next = [...unresolved, ...all.filter(s => !pending(s))].slice(0, LIMIT);
        const stories = all.map(s => urls.has(s.url) ? s : {...s, localSnapshot:true});
        let saved = false;
        if (unresolved.length <= LIMIT) {
          try {
            const text = JSON.stringify({version:1, stories:next});
            if (text.length > 2000000) throw Error("snapshots full");
            storage.setItem(SNAPSHOTS, text);
            snapshots = next;
            saved = true;
          } catch {} // keep the previous cache; current stories remain visible
        }
        return {stories, saved, damaged};
      },
      set(id, state) {
        if (!IS_CVE.test(id) || !(state === "open" || STATES.includes(state))) return false;
        const next = { ...marks };
        if (state === "open") delete next[id]; else next[id] = state;
        try { storage.setItem(KEY, JSON.stringify(next)); } catch { return false; }
        marks = next;                          // only once the write has stuck
        return true;
      },

      // Moving patch work between browsers. The owner reads on desktop and on a phone, and marks
      // live in one browser; a static site cannot sync them, so this is the static answer (as
      // Saved stories already do). The file carries the marks AND the story snapshots behind
      // them, so a CVE whose story the other browser never saw still appears after import.
      exportJSON: () => JSON.stringify({ format: FORMAT, version: 1, marks, stories: snapshots }, null, 2),

      // All or nothing. A backup is untrusted input: every mark and story passes the same checks
      // as stored data, and one bad entry rejects the whole file rather than half-applying it.
      // Imported marks win for the same CVE (it is the newer action, from the other device);
      // local marks it does not mention are kept. It cannot reopen anything: open is the
      // absence of a mark.
      importJSON(text) {
        let data;
        try { data = JSON.parse(text); } catch { return { ok: false }; }
        if (!data || data.format !== FORMAT || data.version !== 1 || !data.marks ||
            typeof data.marks !== "object" || Array.isArray(data.marks) ||
            !Array.isArray(data.stories) || data.stories.length > LIMIT) return { ok: false };
        const incoming = {};
        for (const [id, state] of Object.entries(data.marks)) {
          if (!IS_CVE.test(id) || !STATES.includes(state)) return { ok: false };
          incoming[id] = state;
        }
        const stories = data.stories.map(snapshot);
        if (stories.some(s => !s || !ids(s).length)) return { ok: false };

        const by = new Map(snapshots.map(s => [s.url, s]));
        for (const s of stories) if (!by.has(s.url)) by.set(s.url, s);   // a local copy may be fresher
        const nextStories = [...by.values()].sort((a, b) => b.published.localeCompare(a.published));
        if (nextStories.length > LIMIT) return { ok: false };
        const storiesText = JSON.stringify({ version: 1, stories: nextStories });
        if (storiesText.length > 2000000) return { ok: false };
        const nextMarks = { ...marks, ...incoming };

        // Two keys, two writes. If the second fails, put the first back, so a half-imported
        // backup never sticks.
        try { storage.setItem(SNAPSHOTS, storiesText); } catch { return { ok: false }; }
        try { storage.setItem(KEY, JSON.stringify(nextMarks)); }
        catch {
          try { storage.setItem(SNAPSHOTS, JSON.stringify({ version: 1, stories: snapshots })); } catch {}
          return { ok: false };
        }
        marks = nextMarks;
        snapshots = nextStories;
        return { ok: true, marks: Object.keys(incoming).length, stories: stories.length };
      }
    };
  }

  // The official record, where the CNA's own description and score live: the list has no
  // severity of its own because the stories quote CVSS inconsistently. Only a validated id
  // becomes a URL; anything else gets no link.
  const recordUrl = id => IS_CVE.test(id) ? `https://www.cve.org/CVERecord?id=${id}` : null;

  return { collect, search, compareReport, open, recordUrl, kevText };
})();
