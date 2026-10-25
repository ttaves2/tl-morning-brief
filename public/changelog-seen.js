// "New since your last visit" for the changelog. The owner runs several agents overnight and
// comes back to see what they shipped; this marks the entries added since they last looked.
//
// Simpler than the news page's version because check.mjs GUARANTEES changelog entries are in
// timestamp order: one "last seen" stamp is enough, with no set of ids to keep. Like the news
// page, the result is held for the tab's session, so reloading does not wipe badges you have
// not read yet, and a first visit shows nothing new rather than calling everything new.
window.ChangelogSeen = (() => {
  const SEEN = "changelog-seen", HELD = "changelog-new";
  const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
  const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
  const write = (store, key, value) => { try { store.setItem(key, value); } catch {} };

  // → a Set of the `at` stamps that are new to this browser.
  function mark(entries, storage, session) {
    const stamps = (entries || []).map(e => e && e.at).filter(at => STAMP.test(at || ""));
    if (!stamps.length) return new Set();
    const newest = stamps.reduce((a, b) => (b > a ? b : a));

    try {
      const held = JSON.parse(read(session, HELD) || "null");
      if (held && held.newest === newest && Array.isArray(held.ats)) return new Set(held.ats.filter(a => STAMP.test(a)));
    } catch {}                                      // a damaged session value is ignored

    const seen = read(storage, SEEN);
    // A value that is not a UTC stamp is treated as no visit at all, never as "everything new".
    const fresh = STAMP.test(seen || "") ? stamps.filter(at => at > seen) : [];
    write(session, HELD, JSON.stringify({ newest, ats: fresh }));
    write(storage, SEEN, newest);
    return new Set(fresh);
  }

  return { mark };
})();
