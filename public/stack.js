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
  let loaded = false;
  let error = '';

  const bound = kw => {
    const core = kw.replace(SPECIAL, "\\$&");
    const lead = WORDY.test(kw[0]) ? B : "";
    const tail = WORDY.test(kw[kw.length - 1]) ? B : "";
    return new RegExp(lead + core + tail, "i");
  };

  const read = () => {
    try {
      const raw = localStorage.getItem(KEY);
      const value = raw === null ? [] : JSON.parse(raw);
      if (!Array.isArray(value) || value.length > 500 ||
          value.some(id => typeof id !== 'string' || !id.length || id.length > 100)) throw Error('Invalid selection');
      return new Set(value);
    } catch {
      error = 'Your saved stack could not be read. Pick your technologies again; changes must save before they take effect.';
      return new Set();
    }
  };
  let chosen = read();

  return {
    get chosen() { return chosen; },
    get items() { return items; },
    get active() { return chosen.size > 0; },
    get error() { return error; },

    load: () => fetch("stack.json?" + Date.now()).then(r => {
      if (r.ok === false) throw Error('Could not load stack catalog');
      return r.json();
    }).then(d => {
      if (!Array.isArray(d.items)) throw Error('Could not load stack catalog');
      items = d.items.map(i => ({ ...i, rx: (i.match || []).map(bound) }));
      const known = new Set(items.map(i => i.id));
      const valid = new Set([...chosen].filter(id => known.has(id)));
      if (valid.size !== chosen.size) error = 'Some saved technologies are no longer in the catalog. Only available selections are shown.';
      chosen = valid;
      loaded = true;
      return items;
    }),

    toggle(id, on) {
      if (!items.some(i => i.id === id)) { error = 'That technology is not in the loaded catalog.'; return false; }
      const next = new Set(chosen);
      on ? next.add(id) : next.delete(id);
      try { localStorage.setItem(KEY, JSON.stringify([...next])); }
      catch { error = 'Your stack could not be saved. Previous selections kept. Check browser storage and try again.'; return false; }
      chosen = next; error = ''; return true;
    },

    clear() {
      try { localStorage.removeItem(KEY); }
      catch { error = 'Your stack could not be cleared. Previous selections kept. Check browser storage and try again.'; return false; }
      chosen = new Set(); error = ''; return true;
    },

    backup() {
      if (!loaded) throw Error('Load the stack catalog before exporting.');
      return JSON.stringify({ type: 'morning-brief-stack', version: 1,
        selected: items.filter(i => chosen.has(i.id)).map(i => i.id) }, null, 2) + '\n';
    },

    previewBackup(text) {
      if (!loaded) throw Error('Load the stack catalog before importing.');
      if (typeof text !== 'string' || text.length > 128 * 1024) throw Error('Choose a stack backup under 128 KiB.');
      let data;
      try { data = JSON.parse(text); } catch { throw Error('That file is not valid JSON. No selections changed.'); }
      if (!data || data.type !== 'morning-brief-stack' || data.version !== 1 ||
          !Array.isArray(data.selected) || data.selected.length > 500 ||
          data.selected.some(id => typeof id !== 'string' || !id.length || id.length > 100))
        throw Error('That is not a supported stack backup. No selections changed.');
      const known = new Set(items.map(i => i.id)), ids = [...new Set(data.selected)];
      return { ids: ids.filter(id => known.has(id)), ignored: ids.filter(id => !known.has(id)).length };
    },

    mergeBackup(ids) {
      if (!loaded || !Array.isArray(ids) || ids.some(id => !items.some(i => i.id === id))) {
        error = 'The backup selection is not in the loaded catalog.'; return false;
      }
      const next = new Set([...chosen, ...ids]);
      try { localStorage.setItem(KEY, JSON.stringify([...next])); }
      catch { error = 'Your stack could not be saved. Previous selections kept. Check browser storage and try again.'; return false; }
      chosen = next; error = ''; return true;
    },

    // Returns [] when nothing is selected, so an unconfigured site behaves as before.
    hits(text) {
      if (!chosen.size) return [];
      return items.filter(i => chosen.has(i.id) && i.rx.some(rx => rx.test(text)))
                  .map(i => i.label);
    }
  };
})();
