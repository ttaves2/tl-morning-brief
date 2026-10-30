// Builds an iCalendar (.ics) file of end-of-support dates, so a deadline reaches the reader
// as a calendar reminder instead of only when they happen to open the radar.
//
// RFC 5545 details that are easy to get wrong, all covered by scripts/test-ics.mjs:
//  - every line ends in CRLF, not LF;
//  - text values escape backslash, semicolon, comma and newline;
//  - lines longer than 75 OCTETS are folded (CRLF plus one space), counted in UTF-8 bytes,
//    without ever splitting a multi-byte character (the notes contain em dashes);
//  - an all-day event's DTEND is the day AFTER: it is exclusive.
window.Ics = (() => {
  const esc = s => String(s ?? "")
    .replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");

  const bytes = new TextEncoder();
  function fold(line) {
    if (bytes.encode(line).length <= 75) return line;
    const parts = [];
    let part = "", used = 0, room = 75;
    for (const ch of line) {                 // code points, so a character is never split
      const n = bytes.encode(ch).length;
      if (used + n > room) { parts.push(part); part = ""; used = 0; room = 74; }  // the leading space takes one
      part += ch; used += n;
    }
    parts.push(part);
    return parts.join("\r\n ");
  }

  const compact = iso => iso.replace(/-/g, "");
  const dayAfter = iso => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const utcStamp = now => new Date(now).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // `runtimes` are radar rows. The caller decides which: the radar passes the rows on screen,
  // minus any deadline that has already passed.
  function calendar(runtimes, { now = Date.now() } = {}) {
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Morning Brief//Release radar//EN",
                   "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Support deadlines"];
    for (const r of runtimes || []) {
      const about = [r.note, r.version && `Version ${r.version}`, r.url, r.guide && `How to move off it: ${r.guide}`].filter(Boolean).join("\n");
      lines.push(
        "BEGIN:VEVENT",
        // Stable, so importing the file again updates events rather than duplicating them.
        `UID:eol-${slug(r.name)}-${compact(r.eol)}@mb.taveslabs.com`,
        `DTSTAMP:${utcStamp(now)}`,
        `DTSTART;VALUE=DATE:${compact(r.eol)}`,
        `DTEND;VALUE=DATE:${compact(dayAfter(r.eol))}`,
        `SUMMARY:${esc(`${r.name} end of support`)}`,
        `DESCRIPTION:${esc(about)}`,
        ...(r.url ? [`URL:${r.url}`] : []),
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM", "ACTION:DISPLAY",
        `DESCRIPTION:${esc(`${r.name} support ends in two weeks`)}`,
        "TRIGGER:-P14D", "END:VALARM",
        "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  // Conferences carry dates, not verified start times. Keep them all-day, with no alarm.
  // Source URL + first day identifies an occurrence even if its displayed name is edited.
  function eventsCalendar(events, { now = Date.now() } = {}) {
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Morning Brief//Coming up//EN",
      "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Coming up"];
    for (const e of events || []) {
      const url = new URL(e.url, "https://mb.taveslabs.com/").href;
      lines.push("BEGIN:VEVENT",
        `UID:event-${encodeURIComponent(url)}-${compact(e.start)}@mb.taveslabs.com`,
        `DTSTAMP:${utcStamp(now)}`,
        `DTSTART;VALUE=DATE:${compact(e.start)}`,
        `DTEND;VALUE=DATE:${compact(dayAfter(e.end))}`,
        `SUMMARY:${esc(e.name)}`,
        `LOCATION:${esc(e.where)}`,
        `DESCRIPTION:${esc([e.about, "Dates only; check the source for session times and registration.", url].join("\n"))}`,
        `URL:${url}`, "TRANSP:TRANSPARENT", "END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }

  return { calendar, eventsCalendar, fold, esc };
})();
