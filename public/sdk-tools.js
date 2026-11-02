// global.json SDK resolver: which installed .NET SDK `dotnet` picks for a global.json, by the roll-forward rules on
// Learn's "global.json overview" (x.y.znn: z is the feature band, nn the patch). The installed list is pasted from
// `dotnet --list-sdks`; nothing runs. The chosen SDK's .NET version is checked against the release radar through
// ProjectTools.support. Comments in global.json are allowed, as the SDK allows them (shared jsonc.js).
window.SdkResolver = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/dotnet/core/tools/global-json";
  const SRC = { version: LEARN + "#version", rollForward: LEARN + "#rollforward", prerelease: LEARN + "#allowprerelease", rules: LEARN + "#matching-rules", paths: LEARN + "#paths" };
  const POLICIES = ["patch", "feature", "minor", "major", "latestPatch", "latestFeature", "latestMinor", "latestMajor", "disable"];

  // "8.0.403" or "11.0.100-rc.2.25502.107" → { major, minor, band, patch, pre, text }; null if it is not one.
  function parseVersion(s) {
    const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(s).trim());
    if (!m) return null;
    const p = +m[3];
    return { major: +m[1], minor: +m[2], band: Math.floor(p / 100), patch: p % 100, full: p, pre: m[4] || "", text: String(s).trim() };
  }
  // SemVer order: numbers, then a prerelease sorts before its release; prerelease identifiers compared piece by piece.
  function compare(a, b) {
    for (const k of ["major", "minor", "full"]) if (a[k] !== b[k]) return a[k] - b[k];
    if (a.pre === b.pre) return 0;
    if (!a.pre) return 1;
    if (!b.pre) return -1;
    const x = a.pre.split("."), y = b.pre.split(".");
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      if (x[i] === undefined) return -1;
      if (y[i] === undefined) return 1;
      const nx = /^\d+$/.test(x[i]), ny = /^\d+$/.test(y[i]);
      if (nx && ny && +x[i] !== +y[i]) return +x[i] - +y[i];
      if (nx !== ny) return nx ? -1 : 1;
      if (!nx && x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    }
    return 0;
  }

  // `dotnet --list-sdks` ("8.0.403 [C:\Program Files\dotnet\sdk]"), or plain versions one per line or comma separated.
  function parseInstalled(text) {
    const out = [], bad = [];
    for (const raw of String(text).split(/[\r\n,]+/)) {
      const t = raw.trim();
      if (!t) continue;
      const v = parseVersion(t.split(/\s+/)[0]);
      if (v) { if (!out.some(o => compare(o, v) === 0)) out.push(v); } else bad.push(t);
    }
    return { versions: out.sort(compare), bad };
  }

  // The SDK one policy picks from the installed list, following Learn's table step by step.
  function pick(policy, requested, installed) {
    const same = (v, ...keys) => keys.every(k => v[k] === requested[k]);
    const atLeast = v => compare(v, requested) >= 0;
    const highest = list => list.length ? list[list.length - 1] : null;
    const latestPatchIn = (list, band) => highest(list.filter(v => v.band === band.band && v.minor === band.minor && v.major === band.major));
    // The nearest band above the requested one: the lowest candidate at or above it (the list is sorted), then that band's
    // latest patch. Within a minor this is the next feature band; across minors or majors, the next one up.
    const nextBand = list => list.length ? latestPatchIn(list, list[0]) : null;
    if (!requested) return highest(installed);
    switch (policy) {
      case "disable": return installed.find(v => compare(v, requested) === 0) || null;
      case "patch": return installed.find(v => compare(v, requested) === 0) || highest(installed.filter(v => same(v, "major", "minor", "band") && atLeast(v)));
      case "latestPatch": return highest(installed.filter(v => same(v, "major", "minor", "band") && atLeast(v)));
      case "latestFeature": return highest(installed.filter(v => same(v, "major", "minor") && atLeast(v)));
      case "latestMinor": return highest(installed.filter(v => same(v, "major") && atLeast(v)));
      case "latestMajor": return highest(installed.filter(atLeast));
      case "feature": case "minor": case "major": {
        const inBand = highest(installed.filter(v => same(v, "major", "minor", "band") && atLeast(v)));
        if (inBand) return inBand;
        const scope = policy === "feature" ? ["major", "minor"] : policy === "minor" ? ["major"] : [];
        return nextBand(installed.filter(v => same(v, ...scope) && atLeast(v)));
      }
      default: return null;
    }
  }

  function resolve(globalJson, installedText, { runtimes = [], now = Date.now() } = {}) {
    const findings = [];
    const add = (level, what, text, url) => findings.push({ level, what, text, url });
    let sdk = {}, hasFile = !!String(globalJson || "").trim();
    if (hasFile) {
      let doc;
      try { doc = JSON.parse(window.Jsonc.strict(String(globalJson).replace(/^\uFEFF/, ""))); }
      catch (e) { throw new Error(`global.json is not valid JSON, even allowing comments: ${e.message}`); }
      if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new Error("global.json must be a JSON object.");
      sdk = doc.sdk && typeof doc.sdk === "object" ? doc.sdk : {};
      if (!doc.sdk) add("info", "no sdk section", "This global.json has no sdk section, so it does not choose an SDK: the highest installed one is used.", SRC.rules);
    }
    const { versions: installed, bad } = parseInstalled(installedText);
    if (bad.length) add("info", "installed list", `Ignored ${bad.length} line${bad.length === 1 ? "" : "s"} that ${bad.length === 1 ? "is not an SDK version" : "are not SDK versions"}: ${bad.slice(0, 3).join(" · ")}${bad.length > 3 ? " …" : ""}`, SRC.rules);

    // An invalid version or policy does not stop dotnet: hostfxr logs "Invalid global.json … Ignoring SDK settings in
    // global.json: the latest installed .NET SDK (including prereleases) will be used", visible only with COREHOST_TRACE=1
    // (tried with the 10.0.202 SDK on 2 November 2026). So the pin silently does nothing.
    const ignored = (what, message, url, fix) => {
      add("high", what, `dotnet finds this global.json invalid ("${message}") and ignores its whole sdk section without an error: you only see why with COREHOST_TRACE=1. It uses the latest installed SDK instead, previews included. ${fix}`, url);
      const chosen = pick("latestMajor", null, installed);
      supportCheck(chosen);
      findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level));
      return { requested: null, policy: "latestMajor", chosen, installed, findings, table: [], hasFile, allowPre: true, ignored: true };
    };
    const supportCheck = chosen => {
      if (!chosen || !window.ProjectTools) return;
      const r = window.ProjectTools.support(".NET", chosen.major, runtimes, `SDK ${chosen.text}`, now);
      if (r.level === "high" || r.level === "warn") add(r.level, `SDK ${chosen.text}`, `The chosen SDK is .NET ${chosen.major}: ${r.text} Builds keep working, but that SDK gets no more security fixes.`, r.url || SRC.rules);
    };
    let requested = null;
    if (sdk.version !== undefined) {
      requested = parseVersion(sdk.version);
      if (!requested) return ignored("version", `Version '${sdk.version}' is not valid for the 'sdk/version' value`, SRC.version, "Write the full version, such as 10.0.100: not 10, 10.0, 10.0.x, a wildcard or a range.");
    }
    let policy = sdk.rollForward === undefined ? (requested ? "patch" : "latestMajor") : String(sdk.rollForward);
    const known = POLICIES.find(p => p.toLowerCase() === policy.toLowerCase());
    if (!known) return ignored("rollForward", `The roll-forward policy '${policy}' is not supported for the 'sdk/rollForward' value`, SRC.rollForward, `The values are ${POLICIES.join(", ")}.`);
    policy = known;
    if (sdk.rollForward !== undefined && !requested && policy !== "latestMajor")
      add("warn", "rollForward", `rollForward is ${policy} but there is no version. Learn: a version must be specified with a rollForward value, unless it is latestMajor; without one the highest installed SDK is used.`, SRC.rollForward);
    if (requested && sdk.rollForward === undefined)
      add("info", "rollForward", `No rollForward, so the default for a pinned version applies: patch (the exact version, or the latest patch in the ${requested.major}.${requested.minor}.${requested.band}xx band). A CI agent that has moved to a newer band will fail; latestFeature is the usual choice for "this band or newer, same major".`, SRC.rules);

    // Prerelease SDKs count unless allowPrerelease is false (outside Visual Studio the default is true).
    const allowPre = sdk.allowPrerelease === undefined ? true : sdk.allowPrerelease === true;
    if (sdk.allowPrerelease === undefined && installed.some(v => v.pre))
      add("info", "allowPrerelease", "allowPrerelease is not set: the dotnet CLI considers prerelease SDKs, but Visual Studio only does when you use a preview or turned on its preview SDK option. Set it to false to keep previews out everywhere.", SRC.prerelease);
    const pool = installed.filter(v => allowPre || !v.pre);
    const effective = requested ? policy : "latestMajor";
    const chosen = pick(effective, requested, pool);

    if (Array.isArray(sdk.paths) && sdk.paths.length)
      add("info", "paths", `paths (.NET 10 SDK and later) searches ${sdk.paths.join(", ")} in order and uses the first match there, so the installed list you pasted may not be where the SDK comes from.`, SRC.paths);
    if (!installed.length) add("warn", "installed list", "Paste the output of dotnet --list-sdks to see which SDK is chosen.", SRC.rules);
    else if (!chosen) add("high", "no match", `No installed SDK satisfies ${requested ? `${requested.text} with ${effective}` : "this file"}${!allowPre && installed.some(v => v.pre) ? " (prerelease SDKs are excluded)" : ""}, so dotnet fails${typeof sdk.errorMessage === "string" ? ` with your message: "${sdk.errorMessage}"` : ""}. Install a matching SDK, or widen rollForward.`, SRC.rollForward);
    supportCheck(chosen);
    if (chosen && chosen.pre) add("info", `SDK ${chosen.text}`, "The chosen SDK is a prerelease. Builds print \"You're using a preview version of .NET\".", SRC.prerelease);

    const table = requested ? POLICIES.map(p => ({ policy: p, chosen: pick(p, requested, pool), current: p === policy })) : [];
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level));
    return { requested, policy: effective, chosen, installed, findings, table, hasFile, allowPre };
  }
  const LEVELS = ["high", "warn", "info"];

  const links = () => [LEARN];
  return { parseVersion, compare, parseInstalled, pick, resolve, links, POLICIES };
})();
