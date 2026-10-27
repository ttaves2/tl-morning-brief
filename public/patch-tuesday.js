// Patch Tuesday: when Microsoft's next monthly security updates land, for the patch list.
//
// The rule, from Microsoft Learn: the monthly security update ships on the SECOND TUESDAY of
// each month, typically at 10:00 Pacific Time (PST or PDT), and .NET servicing releases use
// the same day when there is one. Pacific is UTC-8 in winter and UTC-7 in summer, so the UTC
// hour moves; rather than encode US daylight-saving rules, ask the browser's time-zone data
// which of the two candidate hours is 10:00 in Los Angeles. (The second Tuesday never falls on
// a changeover day: DST starts on the second Sunday of March and ends on the first Sunday of
// November.) Nothing here needs refreshing: it is arithmetic, not content.
window.PatchTuesday = (() => {
  const DAY = 864e5;
  const pacificHour = new Intl.DateTimeFormat("en-US",
    { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" });

  // Day of the month (8–14) of the second Tuesday. `month` is 0-based, like Date.
  function secondTuesday(year, month) {
    const first = new Date(Date.UTC(year, month, 1)).getUTCDay();   // 0 = Sunday, 2 = Tuesday
    return 1 + ((2 - first + 7) % 7) + 7;
  }

  // → ms since epoch of 10:00 Pacific on that month's Patch Tuesday.
  function releaseAt(year, month) {
    const day = secondTuesday(year, month);
    for (const utcHour of [17, 18]) {                                 // PDT, then PST
      const t = Date.UTC(year, month, day, utcHour);
      if (Number(pacificHour.format(t)) === 10) return t;
    }
    throw new Error("Could not place 10:00 Pacific");                 // only without time-zone data
  }

  // → { previous, next }: the release at or before `now`, and the first one after it.
  // A release always falls on the 8th–14th, so the UTC month of `now` is never ambiguous.
  function around(now = Date.now()) {
    const d = new Date(now), y = d.getUTCFullYear(), m = d.getUTCMonth();
    const shift = k => releaseAt(new Date(Date.UTC(y, m + k, 1)).getUTCFullYear(), new Date(Date.UTC(y, m + k, 1)).getUTCMonth());
    const current = releaseAt(y, m);
    return now < current ? { previous: shift(-1), next: current } : { previous: current, next: shift(1) };
  }

  // Calendar days from `now` to `t` in the reader's own time zone: 0 is today, 1 tomorrow.
  // Midnight to midnight, rounded, so a 23- or 25-hour daylight-saving day still counts as one.
  function daysUntil(t, now = Date.now()) {
    const midnight = ms => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
    return Math.round((midnight(t) - midnight(now)) / DAY);
  }

  // Radar rows whose support ends on the Patch Tuesday at `t`. .NET aligns its end-of-life dates
  // with Patch Tuesday by policy, so that day is also the LAST update for those versions. 10:00
  // Pacific is 17:00 or 18:00 UTC, so the UTC date of `t` is the Pacific date too.
  function endingOn(runtimes, t) {
    const day = new Date(t).toISOString().slice(0, 10);
    return (runtimes || []).filter(r => r && r.eol === day);
  }

  return { secondTuesday, releaseAt, around, daysUntil, endingOn };
})();
