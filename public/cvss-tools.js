// CVSS 3.0 and 3.1 vector strings: scores and plain-English meanings. The weights and formulas
// are FIRST's own, as in its reference calculators (first.org/cvss/calculator/cvsscalc30.js and
// cvsscalc31.js); scripts/test-cvss-tools.mjs holds scores those calculators produced. The two
// versions differ only in rounding and in the changed-scope environmental impact. Nothing here
// fetches anything: a vector is a few letters, read in the tab.
window.Cvss = (() => {
  class CvssError extends Error {}

  const W = {
    AV: { N: 0.85, A: 0.62, L: 0.55, P: 0.2 },
    AC: { H: 0.44, L: 0.77 },
    PR: { U: { N: 0.85, L: 0.62, H: 0.27 }, C: { N: 0.85, L: 0.68, H: 0.5 } },   // by Scope
    UI: { N: 0.85, R: 0.62 },
    S: { U: 6.42, C: 7.52 },
    CIA: { N: 0, L: 0.22, H: 0.56 },
    E: { X: 1, U: 0.91, P: 0.94, F: 0.97, H: 1 },
    RL: { X: 1, O: 0.95, T: 0.96, W: 0.97, U: 1 },
    RC: { X: 1, U: 0.92, R: 0.96, C: 1 },
    CIAR: { X: 1, L: 0.5, M: 1, H: 1.5 }
  };

  // Every metric: its group, name and what each value means for the reader.
  const BASE = {
    AV: ["Attack vector", { N: "Network: reachable remotely, across the internet or any routed network",
      A: "Adjacent: the attacker must be on the same local network, Bluetooth range or VPN segment",
      L: "Local: the attacker needs a session on the machine, or a user to open a file",
      P: "Physical: the attacker must touch the device" }],
    AC: ["Attack complexity", { L: "Low: works every time, with no special conditions",
      H: "High: depends on something outside the attacker's control, such as winning a race or sitting in the middle of a connection" }],
    PR: ["Privileges required", { N: "None: no account needed", L: "Low: an ordinary user account",
      H: "High: an administrator-level account" }],
    UI: ["User interaction", { N: "None: nobody else has to do anything",
      R: "Required: a user must do something, such as open a file or click a link" }],
    S: ["Scope", { U: "Unchanged: the damage stays inside the vulnerable component",
      C: "Changed: it reaches beyond the vulnerable component, such as a VM escape or script running in a visitor's browser" }],
    C: ["Confidentiality", { N: "None: nothing can be read", L: "Low: some data can be read, without the attacker choosing what",
      H: "High: everything it holds can be read, or the secrets that matter (passwords, keys)" }],
    I: ["Integrity", { N: "None: nothing can be changed", L: "Low: some data can be changed, with limited control",
      H: "High: anything can be changed, or the data that matters most" }],
    A: ["Availability", { N: "None: no effect on service", L: "Low: slower, or interrupted at times",
      H: "High: the attacker can take it down completely" }]
  };
  const TEMPORAL = {
    E: ["Exploit code maturity", { U: "Unproven: no exploit code known, or only theory",
      P: "Proof of concept: demonstration code exists, not a practical attack", F: "Functional: working exploit code exists",
      H: "High: exploitation is reliable and widespread, or needs no code at all" }],
    RL: ["Remediation level", { O: "Official fix: the vendor has released a patch or upgrade",
      T: "Temporary fix: an official interim hotfix or mitigation", W: "Workaround: an unofficial mitigation only",
      U: "Unavailable: no fix or workaround yet" }],
    RC: ["Report confidence", { U: "Unknown: reports of impact, cause not confirmed",
      R: "Reasonable: significant details published, not fully confirmed", C: "Confirmed: the vendor or the code confirms it" }]
  };
  const REQ = { L: "Low importance in your organisation", M: "Medium importance in your organisation",
    H: "High importance in your organisation" };
  const ENV = {
    CR: ["Confidentiality requirement", REQ], IR: ["Integrity requirement", REQ], AR: ["Availability requirement", REQ],
    ...Object.fromEntries(Object.entries(BASE).map(([k, [name, values]]) =>
      ["M" + k, [`Modified ${name.toLowerCase()}`, Object.fromEntries(Object.entries(values).map(([v, text]) => [v, `In your environment: ${text}`]))]]))
  };
  const GROUP = { ...Object.fromEntries(Object.keys(BASE).map(k => [k, "Base"])),
    ...Object.fromEntries(Object.keys(TEMPORAL).map(k => [k, "Temporal"])),
    ...Object.fromEntries(Object.keys(ENV).map(k => [k, "Environmental"])) };
  const META = { ...BASE, ...TEMPORAL, ...ENV };

  // FIRST's 3.1 Roundup works on integers, so 0.42000000000000004 does not round up to 0.5.
  const round31 = x => { const i = Math.round(x * 100000); return i % 10000 === 0 ? i / 100000 : (Math.floor(i / 10000) + 1) / 10; };
  const round30 = x => Math.ceil(x * 10) / 10;
  const severity = s => s === 0 ? "None" : s < 4 ? "Low" : s < 7 ? "Medium" : s < 9 ? "High" : "Critical";

  // → { version, metrics }: metric → one-letter value, in the order written. Throws CvssError.
  function parse(text) {
    const s = String(text);
    const v = /^CVSS:(\d+\.\d+)\//.exec(s);
    if (!v) {
      if (/^\(?AV:[NALP]\/AC:[LMH]\/Au:/.test(s)) throw new CvssError("This is a CVSS 2.0 vector. Only 3.0 and 3.1 are read here; NVD stopped scoring with 2.0 in 2022.");
      if (/^AV:[A-Z]\//.test(s)) throw new CvssError("A vector starts with its version, CVSS:3.1/ or CVSS:3.0/. Add the one the advisory states; the two can score differently.");
      throw new CvssError("Not a CVSS vector: it should start with CVSS:3.1/ or CVSS:3.0/.");
    }
    if (v[1] === "4.0") throw new CvssError("This is a CVSS 4.0 vector. 4.0 scores come from FIRST's lookup tables, not a formula, and are not read here yet; use FIRST's 4.0 calculator.");
    if (v[1] !== "3.0" && v[1] !== "3.1") throw new CvssError(`CVSS ${v[1]} is not a version this reads: only 3.0 and 3.1.`);
    const metrics = new Map();
    for (const part of s.slice(v[0].length).split("/")) {
      const m = /^([A-Z]{1,3}):([A-Z])$/.exec(part);
      const meta = m && META[m[1]];
      if (!meta) throw new CvssError(part ? `"${part}" is not a CVSS ${v[1]} metric.` : "There is an empty part: two slashes together, or one at the end.");
      if (metrics.has(m[1])) throw new CvssError(`${meta[0]} (${m[1]}) is given twice.`);
      if (!(m[2] in meta[1]) && !(m[2] === "X" && GROUP[m[1]] !== "Base"))
        throw new CvssError(`${meta[0]} (${m[1]}) cannot be ${m[2]}: it takes ${Object.keys(meta[1]).join(", ")}${GROUP[m[1]] === "Base" ? "" : " or X"}.`);
      metrics.set(m[1], m[2]);
    }
    const missing = Object.keys(BASE).filter(k => !metrics.has(k));
    if (missing.length) throw new CvssError(`Every base metric is needed; missing ${missing.join(", ")}.`);
    return { version: v[1], metrics };
  }

  // → { version, base, temporal, environmental } scores (numbers, one decimal), plus which groups the
  // vector actually set. The formulas follow FIRST's calculators line for line.
  function score(text) {
    const { version, metrics } = parse(text);
    const g = k => metrics.get(k) || "X";
    const mod = k => g("M" + k) !== "X" ? g("M" + k) : g(k);
    const round = version === "3.1" ? round31 : round30;
    const [S, MS] = [g("S"), mod("S")];

    const iss = 1 - (1 - W.CIA[g("C")]) * (1 - W.CIA[g("I")]) * (1 - W.CIA[g("A")]);
    const impact = S === "U" ? W.S.U * iss : W.S.C * (iss - 0.029) - 3.25 * Math.pow(iss - 0.02, 15);
    const exploit = 8.22 * W.AV[g("AV")] * W.AC[g("AC")] * W.PR[S][g("PR")] * W.UI[g("UI")];
    const base = impact <= 0 ? 0 : round(Math.min((S === "U" ? 1 : 1.08) * (impact + exploit), 10));

    const t = W.E[g("E")] * W.RL[g("RL")] * W.RC[g("RC")];
    const temporal = round(base * t);

    const miss = Math.min(1 - (1 - W.CIA[mod("C")] * W.CIAR[g("CR")]) * (1 - W.CIA[mod("I")] * W.CIAR[g("IR")]) *
                              (1 - W.CIA[mod("A")] * W.CIAR[g("AR")]), 0.915);
    const mImpact = MS === "U" ? W.S.U * miss
      : version === "3.1" ? W.S.C * (miss - 0.029) - 3.25 * Math.pow(miss * 0.9731 - 0.02, 13)
      : W.S.C * (miss - 0.029) - 3.25 * Math.pow(miss - 0.02, 15);
    const mExploit = 8.22 * W.AV[mod("AV")] * W.AC[mod("AC")] * W.PR[MS][mod("PR")] * W.UI[mod("UI")];
    const environmental = mImpact <= 0 ? 0 : round(round(Math.min((MS === "U" ? 1 : 1.08) * (mImpact + mExploit), 10)) * t);

    const set = group => [...metrics].some(([k, v]) => GROUP[k] === group && v !== "X");
    return { version, base, temporal, environmental, hasTemporal: set("Temporal"), hasEnvironmental: set("Environmental"), metrics };
  }

  // → everything the page shows: scores with severities, one row per metric written, and a
  // sentence on how reachable the flaw is, which is what decides how soon to patch.
  function explain(text) {
    const r = score(text);
    const scores = [["Base", r.base]];
    if (r.hasTemporal) scores.push(["Temporal", r.temporal]);
    if (r.hasEnvironmental) scores.push(["Environmental", r.environmental]);
    const rows = [...r.metrics].map(([k, v]) => ({ key: k, group: GROUP[k], name: META[k][0],
      value: v, meaning: v === "X"
        ? (k.startsWith("M") ? "Not defined: the base metric is used" : "Not defined: no adjustment (weight 1)")
        : META[k][1][v] }));
    const m = k => r.metrics.get(k);
    const reach = { N: "over the network", A: "from the same local network", L: "with local access", P: "with physical access" }[m("AV")];
    const who = { N: "with no account", L: "with an ordinary account", H: "with an administrator account" }[m("PR")];
    const act = m("UI") === "N" ? "and nobody has to click anything" : "but a user has to do something";
    return { version: r.version, rows,
      scores: scores.map(([name, s]) => ({ name, score: s.toFixed(1), severity: severity(s) })),
      reach: `Exploitable ${reach}, ${who}, ${act}${m("AC") === "H" ? ", under conditions the attacker does not control" : ""}.` };
  }

  return { parse, score, explain, severity, CvssError };
})();
