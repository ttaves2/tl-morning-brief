// "My stack": which technologies the reader actually runs, kept in localStorage, used to
// mark stories and radar rows that affect them. Shared by index.html and releases.html.
//
// Matching is deliberately conservative: an item matches only if one of its hand-written
// keywords appears as a whole word. Every match is reported with the item that caused it,
// so a badge can always say WHY it is there - a match the reader cannot explain is worse
// than no match at all.
window.Stack = (() => {
  const KEY = "stack";
  const SPECIAL = /[.*+?^${}()|[\]\\]/g;
  const WORDY = /[a-z0-9]/i;
  const B = "\\b";
  let items = [];

  const bound = kw => {
    const core = kw.replace(SPECIAL, "\\$&");
    const lead = WORDY.test(kw[0]) ? B : "";
    const tail = WORDY.test(kw[kw.length - 1]) ? B : "";
    return new RegExp(lead + core + tail, "i");
  };

  const read = () => {
    try { return new Set(JSON.parse(localStorage.getItem(KEY) || "[]")); }
    catch { return new Set(); }
  };
  let chosen = read();

  return {
    get chosen() { return chosen; },
    get items() { return items; },
    get active() { return chosen.size > 0; },

    load: () => fetch("stack.json?" + Date.now()).then(r => r.json()).then(d => {
      items = (d.items || []).map(i => ({ ...i, rx: (i.match || []).map(bound) }));
      return items;
    }),

    toggle(id, on) {
      on ? chosen.add(id) : chosen.delete(id);
      try { localStorage.setItem(KEY, JSON.stringify([...chosen])); } catch {}
    },

    clear() {
      chosen = new Set();
      try { localStorage.removeItem(KEY); } catch {}
    },

    // Returns [] when nothing is selected, so an unconfigured site behaves as before.
    hits(text) {
      if (!chosen.size) return [];
      return items.filter(i => chosen.has(i.id) && i.rx.some(rx => rx.test(text)))
                  .map(i => i.label);
    }
  };
})();
