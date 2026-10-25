// Azure Functions timer schedules (NCRONTAB): parse an expression and list its next runs.
//
// The rules here are taken from the NCrontab source, the library Functions uses, not from
// tutorials, which disagree with each other and with it:
//  - six fields, SECONDS FIRST: second minute hour day month day-of-week;
//  - day of week is 0-6 with Sunday = 0. `7` is an error, unlike many other crons;
//  - names match as a case-insensitive PREFIX of the full name, first match in list order,
//    so "Mon", "mon" and "Monday" all work, and "Ju" means June (it comes before July);
//  - only digits, names, `*`, `-`, `/` and `,`. `?` and `#` are errors. Quartz's `L` (last day)
//    is not supported either, but it is not a special token: in the weekday field a lone `W`
//    is simply a prefix of Wednesday;
//  - when BOTH day-of-month and day-of-week are restricted, a run needs BOTH to match (AND).
//    Classic Unix cron uses OR, so "0 0 0 13 * 5" is every Friday the 13th here, but "the
//    13th or any Friday" in classic cron. NCrontab finds the day-of-month match, then checks
//    the weekday, and retries from the end of the day if it does not match.
// Runs are computed in UTC, which is what Functions uses unless WEBSITE_TIME_ZONE is set.
window.CronTools = (() => {
  const FIELDS = [
    { key: "second", label: "Second", min: 0, max: 59 },
    { key: "minute", label: "Minute", min: 0, max: 59 },
    { key: "hour",   label: "Hour",   min: 0, max: 23 },
    { key: "day",    label: "Day of month", min: 1, max: 31 },
    { key: "month",  label: "Month",  min: 1, max: 12, names: ["January", "February", "March", "April", "May",
        "June", "July", "August", "September", "October", "November", "December"] },
    { key: "dow",    label: "Day of week", min: 0, max: 6, names: ["Sunday", "Monday", "Tuesday", "Wednesday",
        "Thursday", "Friday", "Saturday"] },
  ];

  function value(text, f) {
    if (/^\d+$/.test(text)) {
      const n = Number(text);
      if (n < f.min || n > f.max)
        throw new Error(`${f.label}: ${n} is out of range (${f.min}–${f.max})` +
          (f.key === "dow" && n === 7 ? ". Use 0 for Sunday; NCRONTAB does not accept 7." : "."));
      return n;
    }
    if (f.names) {
      const i = f.names.findIndex(name => name.toLowerCase().startsWith(text.toLowerCase()));
      if (text && i >= 0) return i + f.min;
    }
    throw new Error(`${f.label}: "${text}" is not a valid value.`);
  }

  function field(text, f) {
    const out = new Set();
    for (const part of text.split(",")) {
      const m = /^([^/]+)(?:\/(\d+))?$/.exec(part);
      if (!m) throw new Error(`${f.label}: "${part}" is not valid.`);
      const step = m[2] === undefined ? 1 : Number(m[2]);
      if (step < 1) throw new Error(`${f.label}: a step must be at least 1.`);
      let lo, hi;
      if (m[1] === "*") [lo, hi] = [f.min, f.max];
      else if (m[1].includes("-")) {
        const [a, b, extra] = m[1].split("-");
        if (extra !== undefined) throw new Error(`${f.label}: "${part}" has too many dashes.`);
        [lo, hi] = [value(a, f), value(b, f)];
        if (lo > hi) throw new Error(`${f.label}: the range "${m[1]}" runs backwards.`);
      } else {
        lo = value(m[1], f);
        hi = m[2] === undefined ? lo : f.max;          // "5/10" means 5, 15, 25 … to the end
      }
      for (let v = lo; v <= hi; v += step) out.add(v);
    }
    return [...out].sort((a, b) => a - b);
  }

  // → { fields: { second: [...], ... }, restricted: { day, dow } } or throws an Error whose
  // message is written for the reader.
  function parse(input) {
    const text = String(input ?? "").trim();
    if (!text) throw new Error("Enter a schedule.");
    if (/^\d{1,2}:\d{2}:\d{2}$/.test(text))
      throw new Error("That is a TimeSpan (hh:mm:ss), which Functions accepts only on App Service plans and " +
        "times from when the app starts. This tool reads NCRONTAB schedules.");
    // Only ? and # can never appear. L and W are NOT special-cased: under the prefix rule a
    // lone "W" in the weekday field is Wednesday, and elsewhere they fail as ordinary values,
    // exactly as NCrontab does.
    if (/[?#]/.test(text))
      throw new Error("NCRONTAB has no ? or #. Use * for “any” and list the values instead.");
    const parts = text.split(/\s+/);
    if (parts.length === 5)
      throw new Error(`Functions needs six fields, seconds first. Did you mean "0 ${text}"?`);
    if (parts.length !== 6)
      throw new Error(`Expected six fields (second minute hour day month day-of-week), found ${parts.length}.`);
    const fields = {};
    FIELDS.forEach((f, i) => { fields[f.key] = field(parts[i], f); });
    return { fields, restricted: { day: parts[3] !== "*", dow: parts[5] !== "*" } };
  }

  const DAY = 864e5;
  // The next `count` runs strictly after `from` (ms since epoch), in UTC. Searches ten years,
  // so "29 February" is found; a schedule that cannot occur ("31 February") returns [].
  function next(schedule, from, count = 10) {
    const { second, minute, hour, day, month, dow } = schedule.fields;
    const want = { day: new Set(day), month: new Set(month), dow: new Set(dow) };
    const runs = [];
    const start = new Date(from);
    let d = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
    for (let i = 0; i < 3660 && runs.length < count; i++, d += DAY) {
      const date = new Date(d);
      if (!want.month.has(date.getUTCMonth() + 1) || !want.day.has(date.getUTCDate()) ||
          !want.dow.has(date.getUTCDay())) continue;               // AND, as NCrontab does
      for (const h of hour) for (const m of minute) for (const s of second) {
        const t = d + ((h * 60 + m) * 60 + s) * 1000;
        if (t > from) { runs.push(t); if (runs.length === count) return runs; }
      }
    }
    return runs;
  }

  return { parse, next, FIELDS };
})();
