// Portable read marks contain URLs only. No file or URL is fetched by this helper.
window.ReadHistory = (() => {
  const LIMIT = 2 * 1024 * 1024, MAX = 500;
  const format = 'morning-brief-read';
  function validURL(value) {
    if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\/[^\s]+$/.test(value)) return false;
    try { const u = new URL(value); return !!u.hostname && !u.username && !u.password; } catch { return false; }
  }
  function parse(text) {
    if (typeof text !== 'string' || text.length > LIMIT) throw Error('Choose a read-history backup no larger than 2 MiB.');
    let data;
    try { data = JSON.parse(text); } catch { throw Error('This file is not valid JSON.'); }
    if (!data || data.format !== format || data.version !== 1 || !Array.isArray(data.urls) ||
        data.urls.length > MAX || !data.urls.every(validURL))
      throw Error('This is not a valid Morning Brief read-history backup (up to 500 HTTPS story URLs).');
    return [...new Set(data.urls)];
  }
  function exportJSON(current) {
    const urls = [...current];
    if (urls.length > MAX || !urls.every(validURL)) throw Error('The stored read history contains invalid URLs and cannot be exported.');
    return JSON.stringify({format, version: 1, urls}, null, 2);
  }
  function merge(current, incoming) {
    const existing = new Set(current), candidates = incoming.filter(u => !existing.has(u));
    const room = Math.max(0, MAX - existing.size);
    // Keep every current mark. If space is tight, prefer the backup's latest marks.
    const added = room ? candidates.slice(-room) : [];
    return {next: new Set([...existing, ...added]), added: added.length,
      already: incoming.length - candidates.length, skipped: candidates.length - added.length};
  }
  function mount({document, current, storage, onChange}) {
    const get = id => document.getElementById(id);
    const file = get('readfile'), panel = get('readpreview'), summary = get('readsummary');
    const status = get('readstatus'), apply = get('readapply');
    let revision = 0, pending = null, baseline = '';
    const signature = () => JSON.stringify([...current]);
    function cancel() {
      revision++; pending = null; panel.hidden = true; apply.disabled = true; file.value = '';
    }
    function preview(urls) {
      pending = urls; baseline = signature();
      const plan = merge(current, urls);
      summary.textContent = `${urls.length} unique read marks: ${plan.added} to add, ${plan.already} already here` +
        (plan.skipped ? `, ${plan.skipped} skipped to keep all existing marks within the 500-mark limit` : '') + '.';
      get('readurls').textContent = urls.slice(-10).join('\n') || 'The backup is empty.';
      get('readmore').textContent = urls.length > 10 ? 'Showing the last 10 URLs in the backup.' : '';
      panel.hidden = false; apply.disabled = plan.added === 0;
    }
    get('readexport').onclick = () => {
      try {
        const json = exportJSON(current);
        const url = URL.createObjectURL(new Blob([json], {type: 'application/json'}));
        const link = document.createElement('a');
        link.href = url; link.download = `morning-brief-read-${new Date().toISOString().slice(0,10)}.json`;
        link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        status.textContent = `Exported ${current.size} read marks. The file contains your story URLs; share it only where intended.`;
      } catch (e) { status.textContent = e.message; }
    };
    get('readimport').onclick = () => { cancel(); status.textContent = ''; file.click(); };
    get('readcancel').onclick = () => { cancel(); status.textContent = 'Import cancelled. No read marks changed.'; };
    file.onchange = async () => {
      const selected = file.files?.[0];
      cancel(); const token = revision;
      if (!selected) return;
      try {
        if (selected.size > LIMIT) throw Error('Choose a read-history backup no larger than 2 MiB.');
        const text = await selected.text();
        if (token !== revision) return;
        preview(parse(text)); status.textContent = 'Review the backup, then choose Import read marks. Nothing has changed yet.';
        apply.focus();
      } catch (e) { if (token === revision) status.textContent = `${e.message} No read marks changed.`; }
    };
    apply.onclick = () => {
      if (!pending) return;
      if (baseline !== signature()) {
        preview(pending);
        status.textContent = 'Your read marks changed while this preview was open. Review the updated counts before importing.';
        return;
      }
      const plan = merge(current, pending);
      if (!plan.added) return;
      try { storage.setItem('read', JSON.stringify([...plan.next])); }
      catch { status.textContent = 'Could not save read marks. Browser storage may be full or unavailable; nothing changed. You can retry.'; return; }
      current.clear(); plan.next.forEach(url => current.add(url));
      cancel(); onChange();
      status.textContent = `Imported ${plan.added} read marks. Existing marks were kept` +
        (plan.skipped ? `; ${plan.skipped} did not fit within the 500-mark limit` : '') + '.';
    };
  }
  return {LIMIT, MAX, parse, exportJSON, merge, mount};
})();
