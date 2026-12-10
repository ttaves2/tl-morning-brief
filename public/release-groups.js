window.ReleaseGroups = (() => {
  const technologies = [['dotnet','.NET'],['azure','Azure'],['ai','AI models'],['angular','Angular'],['node','Node.js'],['sql','SQL Server']];
  function sections(runtimes, {mode = 'technology', now = Date.now(), locale} = {}) {
    const sorted = runtimes.slice().sort((a,b)=>a.eol.localeCompare(b.eol));
    if (mode !== 'deadline') return technologies.map(([key,label])=>({key,label,rows:sorted.filter(r=>r.stack===key)})).filter(group=>group.rows.length);
    const groups = new Map();
    const month = new Intl.DateTimeFormat(locale,{month:'long',year:'numeric',timeZone:'UTC'});
    for (const row of sorted) {
      const days = Deadlines.daysLeft(row.eol, now);
      const key = days < 0 ? 'ended' : days === 0 ? 'today' : row.eol.slice(0,7);
      const label = key === 'ended' ? 'Support ended' : key === 'today' ? 'Ends today'
        : month.format(new Date(key+'-01T12:00:00Z'));
      if (!groups.has(key)) groups.set(key,{key,label,rows:[]});
      groups.get(key).rows.push(row);
    }
    return [...groups.values()];
  }
  return {sections, technologies};
})();
