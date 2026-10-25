// End-of-support date maths, shared by the release radar and the news page.
//
// The radar has always known that .NET 9 ends in 16 days. The news page — the one that
// actually gets opened each morning — did not, so the most time-critical thing on the
// site lived on a page you might not visit. Both pages now read the same numbers from
// here rather than keeping two copies of the arithmetic.
window.Deadlines = (() => {
  const DAY = 864e5;

  // Compared at midday UTC so a reader's timezone can never shift the answer by a day.
  // `now` is injectable so the tests do not depend on when they run.
  const daysLeft = (eol, now = Date.now()) =>
    Math.round((Date.parse(eol + "T12:00:00Z") - now) / DAY);

  return {
    daysLeft,

    load: () => fetch("releases.json?" + Date.now()).then(r => r.json()),

    // What a reader should act on: going soon, or recently gone. Most urgent first.
    // Something that expired months ago is history, not a deadline, so it drops off
    // rather than nagging forever.
    pressing(runtimes, { within = 30, expiredWithin = 60, now = Date.now() } = {}) {
      return (runtimes || [])
        .filter(r => {
          const d = daysLeft(r.eol, now);
          return d <= within && d >= -expiredWithin;
        })
        .sort((a, b) => daysLeft(a.eol, now) - daysLeft(b.eol, now));
    },

    // "16d", "today", "overdue" — short enough to sit inline on a phone.
    short(days) {
      if (days < 0) return "overdue";
      if (days === 0) return "today";
      return days + "d";
    }
  };
})();
