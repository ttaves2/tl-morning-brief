// How old is the brief? The site exists to be read fresh each morning, and the pipeline has a
// designed-in way to go quiet: the morning prompt tells an agent that cannot search the web to
// change nothing and stop. When that happens the news page would keep showing old stories
// with only a small "updated" stamp to say so. This decides when to say it plainly.
window.Freshness = (() => {
  const HOUR = 36e5;
  // A daily brief refreshes roughly every 24 hours. Thirty hours of slack absorbs a run that is
  // a few hours late without crying wolf; anything past that means a refresh was missed.
  const STALE_AFTER_HOURS = 30;

  // → null when the stamp is unreadable (say nothing rather than guess), otherwise the age.
  function age(updated, now = Date.now()) {
    const t = Date.parse(updated);
    if (Number.isNaN(t)) return null;
    const hours = (now - t) / HOUR;
    // A stamp in the future is clock skew between machines, not a fresh brief from tomorrow.
    return { hours, days: Math.max(0, Math.floor(hours / 24)), stale: hours >= STALE_AFTER_HOURS };
  }

  return { age, STALE_AFTER_HOURS };
})();
