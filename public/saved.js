// Keep a snapshot: saved stories must survive falling out of tomorrow's feed.
const SavedStories = (() => {
  const key = "saved-stories";
  const format = "morning-brief-saved";
  const fields = ["category", "title", "url", "source", "summary", "published"];
  const valid = s => s && fields.every(f => typeof s[f] === "string") &&
    /^https:\/\/\S+$/.test(s.url);
  function open(storage) {
    let items = new Map();
    try {
      const rows = JSON.parse(storage.getItem(key) || "[]");
      if (Array.isArray(rows)) items = new Map(rows.filter(valid).map(s => [s.url, s]));
    } catch {} // A blocked or damaged store must not prevent reading the news.
    return {
      has: url => items.has(url),
      get size() { return items.size; },
      list: () => [...items.values()].reverse(),
      exportJSON: () => JSON.stringify({ format, version: 1, stories: [...items.values()] }, null, 2),
      importJSON(text) {
        let data;
        try { data = JSON.parse(text); } catch { return { ok: false }; }
        if (!data || data.format !== format || data.version !== 1 ||
            !Array.isArray(data.stories) || !data.stories.every(valid)) return { ok: false };
        const incoming = new Map(data.stories.map(s => [s.url,
          Object.fromEntries(fields.map(f => [f, s[f]]))]));
        const next = new Map(items);
        for (const [url, story] of incoming) next.set(url, story);
        try { storage.setItem(key, JSON.stringify([...next.values()])); }
        catch { return { ok: false }; }
        items = next;
        return { ok: true, count: incoming.size };
      },
      toggle(story) {
        if (!valid(story)) return false;
        const next = new Map(items);
        if (next.has(story.url)) next.delete(story.url);
        else next.set(story.url, Object.fromEntries(fields.map(f => [f, story[f]])));
        try { storage.setItem(key, JSON.stringify([...next.values()])); }
        catch { return false; }
        items = next;
        return true;
      }
    };
  }
  return { open };
})();
