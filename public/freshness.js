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

  // A publication day as "today", "yesterday", "3d ago". Both sides are calendar days: the story's date as published, and
  // the reader's own date. Counting hours from a fixed time instead called this morning's stories "soon" until noon UTC.
  function daysAgo(date, now = new Date()) {
    const days = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.parse(`${date}T00:00:00Z`)) / 864e5);
    if (!Number.isFinite(days)) return date;
    // One day ahead is a publisher east of the reader, where it is already tomorrow.
    if (days < -1) return "soon";
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 7) return days + "d ago";
    if (days < 28) return Math.floor(days / 7) + "w ago";
    return Math.max(1, Math.floor(days / 30)) + "mo ago";
  }

  return { age, daysAgo, STALE_AFTER_HOURS };
})();
