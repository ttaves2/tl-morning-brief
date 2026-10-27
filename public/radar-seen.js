// "Changed since your last visit" for the release radar. A morning run moves a version
// (10.0.13 → 10.0.14 is a patch to roll out) or, rarer and more important, an end-of-support
// date. Both were silent: the row just showed the new value. This remembers what each row said
// at the last visit and reports the difference.
//
// Same visit rules as the news page and the changelog: a first visit shows nothing (everything
// would be "new", which is noise), and the result is held for the tab's session so a reload does
// not wipe what you have not read. Rows are keyed by name, which prompts/morning.md already asks
// runs to keep stable.
window.RadarSeen = (() => {
  const SEEN = "radar-seen", HELD = "radar-changes";
  const read = (store, key) => { try { return JSON.parse(store.getItem(key) || "null"); } catch { return null; } };
  const write = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch {} };
  const str = v => typeof v === "string";

  // Stored values are readable and writable by the reader: keep only the shapes this file writes.
  function change(c) {
    if (!c || typeof c !== "object") return null;
    if (c.added === true) return { added: true };
    const out = {};
    if (str(c.version)) out.version = c.version;
    if (str(c.eol)) out.eol = c.eol;
    return out.version || out.eol ? out : null;
  }
  const toMap = obj => new Map(Object.entries(obj).map(([name, c]) => [name, change(c)]).filter(([, c]) => c));

  // → Map of row name → { version: was } and/or { eol: was }, or { added: true }.
  function changes(runtimes, updated, storage, session) {
    const rows = (runtimes || []).filter(r => r && str(r.name) && str(r.version) && str(r.eol));
    const held = read(session, HELD);
    if (held && held.updated === updated && held.changes && typeof held.changes === "object") return toMap(held.changes);

    const seen = read(storage, SEEN);
    const prev = seen && typeof seen === "object" && !Array.isArray(seen) ? seen : null;
    const out = {};
    if (prev) for (const r of rows) {
      if (!Object.hasOwn(prev, r.name)) { out[r.name] = { added: true }; continue; }
      const was = prev[r.name];
      if (!Array.isArray(was) || !str(was[0]) || !str(was[1])) continue;   // damaged: say nothing
      const c = {};
      if (was[0] !== r.version) c.version = was[0];
      if (was[1] !== r.eol) c.eol = was[1];
      if (c.version || c.eol) out[r.name] = c;
    }
    write(session, HELD, { updated, changes: out });
    write(storage, SEEN, Object.fromEntries(rows.map(r => [r.name, [r.version, r.eol]])));
    return toMap(out);
  }

  return { changes };
})();
