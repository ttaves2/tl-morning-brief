// Runs regular expressions off the page's thread, so regex-tools.html can stop one that never returns. It posts before each
// timing: if the next message does not come, the page knows which input hung. Only the page that started it talks to it.
self.window = self;                                      // regex-tools.js registers itself on window
self.importScripts(`regex-tools.js${self.location.search}`);
self.onmessage = ({ data }) => {
  if (data.sample !== undefined) {
    const re = new RegExp(data.pattern, [...new Set(`${data.flags}gd`)].join("")), matches = [];
    let total = 0;
    for (const m of data.sample.matchAll(re)) {
      if (++total > 200) break;
      matches.push({ at: m.index, text: m[0], groups: m.slice(1).map(g => g ?? null), names: m.groups ? Object.keys(m.groups) : [] });
    }
    self.postMessage({ matches, total });
    return;
  }
  const re = new RegExp(data.pattern, data.flags);
  for (let k = data.from; k < data.attacks.length; k++) {
    const points = [];
    for (const n of RegexTools.sizes(data.attacks[k])) {
      const text = RegexTools.build(data.attacks[k], n);
      self.postMessage({ k, n, points });
      const start = performance.now(); re.test(text);
      const ms = performance.now() - start; points.push([n, ms]);
      if (ms >= RegexTools.SLOW) break;
    }
    self.postMessage({ k, points, done: true });
    if (points.at(-1)?.[1] >= RegexTools.SLOW) return;      // one slow input is the answer
  }
  self.postMessage({ finished: true });
};
