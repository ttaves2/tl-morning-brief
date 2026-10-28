// Portable ticks, not checklist content. Import only IDs in the current catalog, and
// merge on explicit Apply. An old backup cannot silently introduce a new checklist item.
window.HardeningBackup = (() => {
  const LIMIT = 128 * 1024;
  const validId = id => typeof id === "string" && id.length <= 100 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id);
  function snapshot(done, items, at = new Date().toISOString()) {
    return {type: "morning-brief-hardening", version: 1, exportedAt: at,
      done: items.filter(item => done.has(item.id)).map(item => item.id)};
  }
  function read(text, items) {
    if (typeof text !== "string" || text.length > LIMIT) throw Error("Choose a checklist backup under 128 KiB.");
    let data;
    try { data = JSON.parse(text); } catch { throw Error("This file is not valid JSON. Choose a checklist backup."); }
    if (!data || data.type !== "morning-brief-hardening" || data.version !== 1 ||
        !Array.isArray(data.done) || data.done.length > 1000 || !data.done.every(validId))
      throw Error("This is not a supported hardening checklist backup. No ticks changed.");
    const catalog = new Set(items.map(item => item.id));
    const unique = [...new Set(data.done)];
    return {ids: unique.filter(id => catalog.has(id)), ignored: unique.filter(id => !catalog.has(id)).length};
  }
  function merge(done, preview, items) {
    const catalog = new Set(items.map(item => item.id));
    const next = new Set(done);
    for (const id of preview.ids) if (catalog.has(id)) next.add(id);
    return {next, added: next.size - done.size};
  }
  return {LIMIT, snapshot, read, merge};
})();
