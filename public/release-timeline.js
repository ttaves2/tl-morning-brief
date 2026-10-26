// The radar's Timeline view: one bar per runtime, from today to its end of support, on a shared
// time axis. Grouping by technology or by month answers "what ends when" as a list; this answers
// "which goes first, and by how much" at a glance, which is the upgrade-planning question.
//
// Dates are YYYY-MM-DD read as UTC midnight, the same as Deadlines.daysLeft, so the reader's time
// zone cannot move a bar. Pure: the page turns the layout into markup.
window.ReleaseTimeline = (() => {
  const DAY = 864e5;
  const utc = iso => Date.parse(`${iso}T00:00:00Z`);

  // → { ticks: [{ year, pct }], rows: [{ runtime, days, pct }] }, rows in end-date order.
  // The axis runs from today to the 1 January after the latest end date, so the longest bar
  // never touches the edge and every tick is a round year. A row that has already ended gets
  // pct 0: no bar, and its label says so.
  function layout(runtimes, now = Date.now()) {
    const d = new Date(now);
    const today = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const rows = runtimes.slice().sort((a, b) => a.eol.localeCompare(b.eol));
    const latest = Math.max(today, ...rows.map(r => utc(r.eol)));
    const endYear = new Date(latest).getUTCFullYear() + 1;
    const span = Date.UTC(endYear, 0, 1) - today;
    const pct = t => Math.max(0, Math.min(100, (t - today) / span * 100));
    const ticks = [];
    for (let y = new Date(today).getUTCFullYear() + 1; y <= endYear; y++) ticks.push({ year: y, pct: pct(Date.UTC(y, 0, 1)) });
    return { ticks, rows: rows.map(r => ({ runtime: r, days: Math.round((utc(r.eol) - today) / DAY), pct: pct(utc(r.eol)) })) };
  }

  return { layout };
})();
