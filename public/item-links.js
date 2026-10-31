// The search index and destination pages share exactly the same stable item keys.
window.ItemLinks = (() => {
  const pages = { radar: 'releases.html', hardening: 'hardening.html', tip: 'tips.html', event: 'events.html' };
  function id(kind, item) {
    const key = kind === 'radar' ? item.name : kind === 'hardening' ? item.id :
      kind === 'tip' ? item.date : kind === 'event' ? `${item.start}:${item.name}` : '';
    if (!pages[kind] || typeof key !== 'string' || !key) throw Error('Unknown item link.');
    // Escape underscores too, so a literal "_20_" cannot collide with an encoded space.
    return `item-${kind}-` + key.replace(/[^a-zA-Z0-9-]/gu, c => `_${c.codePointAt(0).toString(16)}_`);
  }
  function href(kind, item) { return `${pages[kind]}#${id(kind, item)}`; }
  function attach(node, kind, item) { node.id = id(kind, item); node.tabIndex = -1; return node; }
  let revealed = null, highlighted = null, focused = null;
  function reveal() {
    const hash = window.location?.hash || '';
    let key;
    try { key = decodeURIComponent(hash.slice(1)); } catch { return false; }
    if (highlighted) { delete highlighted.dataset.linked; highlighted = null; }
    if (!key.startsWith('item-')) { revealed = hash; return false; }
    const target = document.getElementById(key);
    if (!target) return false; // It may not have loaded yet; the page calls again after rendering.
    // :target alone is unreliable when an element is inserted after fragment navigation.
    target.dataset.linked = 'true'; highlighted = target;
    if (hash === revealed) {
      // A redraw (the radar draws again once the stack loads) replaced the element we focused, so focus fell
      // back to the page. Give it to the new copy without scrolling; if the reader moved focus, leave it.
      const active = document.activeElement;
      if (focused && focused !== target && focused.isConnected === false && (!active || active === document.body)) {
        target.focus({ preventScroll: true }); focused = target;
      }
      return false;
    }
    revealed = hash;
    target.focus({ preventScroll: true }); focused = target;
    target.scrollIntoView({ block: 'center' });
    return true;
  }
  window.addEventListener?.('hashchange', reveal);
  return { id, href, attach, reveal };
})();
