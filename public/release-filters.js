window.ReleaseFilters = {
  // Filtering and the explanatory badge must always use the same match.
  matches: r => Stack.hits(`${r.name} ${r.version} ${r.note || ''}`),
  select(runtimes, {mineOnly = false, status = 'all', now = Date.now()} = {}) {
    return runtimes.filter(r => {
      if (mineOnly && !this.matches(r).length) return false;
      const days = Deadlines.daysLeft(r.eol, now);
      if (status === 'soon') return days >= 0 && days <= 60;
      if (status === 'ended') return days < 0;
      return true;
    });
  }
};
