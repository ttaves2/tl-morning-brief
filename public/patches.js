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

  // → [{ id, stories }], CVEs ordered by their newest story, newest first.
  function collect(stories) {
    const by = new Map();
    for (const s of stories || []) {
      for (const id of new Set(`${s.title} ${s.summary}`.match(CVE) || [])) {
        if (!by.has(id)) by.set(id, []);
        by.get(id).push(s);
      }
    }
    return [...by]
      .map(([id, list]) => ({ id, stories: list.sort((a, b) => b.published.localeCompare(a.published)) }))
      .sort((a, b) => b.stories[0].published.localeCompare(a.stories[0].published)
                   || b.id.localeCompare(a.id, undefined, { numeric: true }));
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

    return {
      get: id => marks[id] || "open",
      set(id, state) {
        if (!IS_CVE.test(id) || !(state === "open" || STATES.includes(state))) return false;
        const next = { ...marks };
        if (state === "open") delete next[id]; else next[id] = state;
        try { storage.setItem(KEY, JSON.stringify(next)); } catch { return false; }
        marks = next;                          // only once the write has stuck
        return true;
      }
    };
  }

  return { collect, open };
})();
