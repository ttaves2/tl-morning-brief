// "Coming up": dated events from public/events.json (conferences, launches), Azure OpenAI model retirements from
// public/models.json, plus the next Patch Tuesday, which is worked out by patch-tuesday.js rather than stored. The home page
// shows the first few; events.html shows them all. Dates are whole days in the reader's own
// calendar: an event stays listed until its last day is over, and is "on now" from its first
// day to its last. Built with DOM methods and textContent like tips.js, so nothing in the file
// becomes markup.
window.Events = (() => {
  const DAY = 864e5;
  const LABEL = { security: "Security", dotnet: ".NET", angular: "Angular", azure: "Azure", ai: "AI" };
  // UTC because the strings are calendar days, not instants: 10 November is 10 November everywhere.
  const days = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  const pad = n => String(n).padStart(2, "0");
  const localDay = now => { const d = new Date(now); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const names = list => list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

  // Azure OpenAI model versions retiring in the next `within` days (models.json, copied each morning from Microsoft
  // Learn's retirement schedule): one row per date, so seven versions going on one day are one line, not seven.
  function retirements(models, now = Date.now(), within = 30) {
    const today = localDay(now), last = localDay(now + within * DAY), byDay = new Map();
    for (const m of Array.isArray(models) ? models : [])
      if (m && typeof m.retires === "string" && m.retires >= today && m.retires <= last)
        byDay.set(m.retires, [...(byDay.get(m.retires) || []), m]);
    return [...byDay].map(([day, list]) => {
      const models = [...new Set(list.map(m => m.model))], shown = models.slice(0, 3), more = models.length - shown.length;
      return { name: `Azure OpenAI retires ${more ? `${shown.join(", ")} and ${more} more` : names(shown)}`, start: day, end: day, category: "ai",
        where: "Azure OpenAI in Microsoft Foundry, per Microsoft Learn's model retirement schedule",
        about: `Retiring: ${list.map(m => `${m.model} ${m.version}`).join(", ")}. What happens to a deployment then depends on its upgrade option and deployment type: paste your Bicep, ARM or Terraform into the Azure OpenAI deployments tool to see.` +
               (list.some(m => m.note) ? " Learn qualifies some of these dates in its notes." : ""),
        url: "aoai-tools.html", source: "Azure OpenAI deployments" };
    });
  }

  // → upcoming rows, soonest first. `runtimes` (the radar's rows) is optional: with it, the
  // Patch Tuesday row names what gets its last update that day. `models` (models.json's rows) adds retirements.
  function agenda(events, now = Date.now(), runtimes, models) {
    const today = localDay(now);
    const rows = [...(Array.isArray(events) ? events : []).filter(e => e && e.end >= today), ...retirements(models, now)];
    if (window.PatchTuesday) {
      try {
        const { next } = PatchTuesday.around(now);
        const day = new Date(next).toISOString().slice(0, 10);   // 10:00 Pacific: the UTC date is Pacific's too
        const ending = names(PatchTuesday.endingOn(runtimes, next).map(r => r.name));
        rows.push({ name: "Patch Tuesday", start: day, end: day, category: "security",
          where: "Windows Update and the Security Update Guide, usually 10:00 Pacific",
          about: "Microsoft's monthly security updates; .NET servicing releases land the same day." +
                 (ending ? ` Also the last day of support for ${ending}.` : ""),
          url: "patches.html", source: "Patch list" });
      } catch {}   // no time-zone data: leave it out rather than show a wrong day
    }
    return rows.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  }

  // "10 Nov – 12 Nov" in the reader's own date style; one date for a one-day event.
  const dates = e => days.formatRange(new Date(e.start), new Date(e.end));

  function until(e, now = Date.now()) {
    const today = localDay(now);
    if (e.start <= today) return e.start === e.end ? "today" : "on now";
    const n = Math.round((Date.parse(e.start) - Date.parse(today)) / DAY);
    return n === 1 ? "tomorrow" : `in ${n} days`;
  }

  function el(tag, props, text) {
    const n = Object.assign(document.createElement(tag), props);
    if (text != null) n.textContent = text;
    return n;
  }
  const link = (e, text) => /^https:/.test(e.url)
    ? el("a", { href: e.url, target: "_blank", rel: "noopener noreferrer" }, text)
    : el("a", { href: e.url }, text);

  // One line for the home page: name (linked), dates, how soon.
  function line(e, now) {
    const li = el("li");
    li.append(link(e, e.name), ` · ${dates(e)} · ${until(e, now)}`);
    return li;
  }

  // A card for events.html.
  function card(e, now, onCalendar) {
    const a = el("article", { className: "tip event" });
    const row = el("div", { className: "tagrow" });
    row.append(el("span", { className: `tag ${e.category}` }, LABEL[e.category] || e.category),
               el("span", { className: "tip-date" }, `${dates(e)} · ${until(e, now)}`));
    a.append(row, el("h2", {}, e.name), el("p", { className: "event-where" }, e.where), el("p", { className: "sum" }, e.about));
    const meta = el("div", { className: "meta" });
    meta.append(link(e, `Details: ${e.source}`));
    a.append(meta);
    if (onCalendar) {
      const actions = el("div", { className: "story-actions" });
      const button = el("button", { className: "pill", type: "button" }, "Add to calendar");
      button.setAttribute("aria-label", `Add ${e.name} to calendar`);
      button.onclick = () => onCalendar(e);
      actions.append(button);
      a.append(actions);
    }
    return a;
  }

  return { agenda, retirements, until, dates, line, card };
})();
