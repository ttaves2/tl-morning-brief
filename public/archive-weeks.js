// Groups archived stories into the week they were published, newest week first.
//
// Weeks start on Monday and are computed in UTC from the YYYY-MM-DD `published` date, so a
// reader's timezone cannot move a story into a neighbouring week. Year boundaries are the
// usual place for this kind of arithmetic to go wrong; scripts/test-archive.mjs covers them.
window.ArchiveWeeks = (() => {
  const weekOf = day => {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);   // back to Monday
    return d.toISOString().slice(0, 10);
  };

  function group(stories) {
    const weeks = new Map();
    for (const s of stories || []) {
      const w = weekOf(s.published);
      if (!weeks.has(w)) weeks.set(w, []);
      weeks.get(w).push(s);
    }
    for (const list of weeks.values()) list.sort((a, b) => b.published.localeCompare(a.published));
    return [...weeks].sort((a, b) => b[0].localeCompare(a[0]));
  }

  return { weekOf, group };
})();
