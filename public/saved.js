// Keep a snapshot: saved stories must survive falling out of tomorrow's feed.
const SavedStories = (() => {
  const key = "saved-stories";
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
