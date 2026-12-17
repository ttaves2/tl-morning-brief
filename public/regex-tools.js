// Finds input that makes a regular expression slow. The pattern is parsed (JavaScript syntax, or .NET rewritten to it), an attack
// is built around every unbounded quantifier (text that reaches it, text that repeats it, text that then fails), and each one is
// timed at growing lengths in the browser's own engine. regex-worker.js does the timing, so a pattern that never returns can be
// stopped. A measurement, not a proof: "nothing slow found" means these attacks did not find it.
window.RegexTools = (() => {
  const LEARN = "https://learn.microsoft.com/en-us/dotnet/standard/base-types/";
  const SRC = {
    best: `${LEARN}best-practices-regex`,
    backtracking: `${LEARN}backtracking-in-regular-expressions`,
    options: `${LEARN}regular-expression-options`,
    owasp: "https://community.owasp.org/attacks/Regular_expression_Denial_of_Service_-_ReDoS"
  };
  const MAX_PATTERN = 5000, MAX_INPUT = 64000, SLOW = 150;
  // Repeat counts to time. The small ones find exponential patterns, the large ones polynomial.
  const SIZES = [16, 20, 24, 28, 32, 40, 50, 64, 100, 200, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000];

  // "/a+/i", @"a+" and "a+" pasted from code → pattern and flags. Anything else is the pattern as typed.
  function read(text, flags = "") {
    const s = String(text ?? "");
    const js = /^\s*\/((?:[^/\\[\r\n]|\\.|\[(?:[^\]\\\r\n]|\\.)*\])+)\/([a-z]*)\s*[;,]?\s*$/.exec(s);
    if (js) return { pattern: js[1], flags: [...new Set(js[2] + flags)].join("") };
    const verbatim = /^\s*@"((?:[^"]|"")*)"\s*[;,]?\s*$/.exec(s);
    if (verbatim) return { pattern: verbatim[1].replace(/""/g, '"'), flags };
    return { pattern: s, flags };
  }

  // .NET spellings with an exact JavaScript equivalent. The rest is refused by name: timing a different pattern would mislead.
  function fromDotNet(pattern, flags) {
    let out = "", inClass = false;
    const inline = /^\(\?([imnsx]+)\)/.exec(pattern);
    if (inline) {
      if (/[nx]/.test(inline[1])) throw new Error(`The inline option (?${inline[1]}) has no JavaScript equivalent. Write the pattern without x or n.`);
      flags = [...new Set(flags + inline[1])].join(""); pattern = pattern.slice(inline[0].length);
    }
    for (let i = 0; i < pattern.length; i++) {
      const c = pattern[i], two = pattern.slice(i, i + 2);
      if (c === "\\") {
        const next = pattern[i + 1];
        if (!inClass && next === "A") { if (flags.includes("m")) throw new Error("\\A together with the m flag has no JavaScript equivalent here."); out += "^"; }
        else if (!inClass && (next === "z" || next === "Z")) { if (flags.includes("m")) throw new Error(`\\${next} together with the m flag has no JavaScript equivalent here.`); out += next === "z" ? "$" : "(?=\\n?$)"; }
        else if (!inClass && next === "G") throw new Error("\\G has no JavaScript equivalent.");
        else if (next === "a") out += "\\x07"; else if (next === "e") out += "\\x1b";
        else out += pattern.slice(i, i + 2);
        i++; continue;
      }
      if (inClass) {
        if (two === "-[") throw new Error("Character class subtraction ([a-z-[aeiou]]) has no JavaScript equivalent here.");
        if (c === "]") inClass = false;
        out += c === "[" ? "\\[" : c; continue;
      }
      if (c === "[") { inClass = true; out += c; if (pattern[i + 1] === "^") out += pattern[++i]; if (pattern[i + 1] === "]") { out += "\\]"; i++; } continue; }
      if (two === "(?") {
        const rest = pattern.slice(i + 2);
        if (rest[0] === ">") throw new Error("Atomic groups (?>…) do not exist in JavaScript, so this browser cannot time them. They stop backtracking into the group, which is often the fix.");
        if (rest[0] === "#") { const end = pattern.indexOf(")", i); if (end < 0) throw new Error("A (?# comment is not closed."); i = end; continue; }
        if (rest[0] === "(") throw new Error("Conditionals (?(…)…|…) have no JavaScript equivalent.");
        if (/^<[^>=!]*-|^'[^']*-/.test(rest)) throw new Error("Balancing groups have no JavaScript equivalent.");
        const quoted = /^'(\w+)'/.exec(rest);
        if (quoted) { out += `(?<${quoted[1]}>`; i += 1 + quoted[0].length; continue; }
      }
      out += c;
    }
    return { pattern: out, flags };
  }

  // ---- A parser for what the attack builder needs: what each part can match, and where the loops are. ----
  // node: { t: "char", src } | { t: "cat", items } | { t: "alt", items } | { t: "rep", node, min, max } | { t: "group", node, n, name }
  //       | { t: "look" } (zero width, its content only searched for loops) | { t: "ref", to } | { t: "assert" }
  function parse(src) {
    let i = 0, groups = 0;
    const alt = () => {
      const items = [cat()];
      while (src[i] === "|") { i++; items.push(cat()); }
      return items.length === 1 ? items[0] : { t: "alt", items };
    };
    const cat = () => {
      const items = [];
      while (i < src.length && src[i] !== "|" && src[i] !== ")") items.push(quantified(atom()));
      return { t: "cat", items };
    };
    const quantified = node => {
      const m = /^(?:([*+?])|\{(\d+)(,(\d*))?\})\??/.exec(src.slice(i, i + 40));
      if (!m) return node;
      i += m[0].length;
      const [min, max] = m[1] === "*" ? [0, Infinity] : m[1] === "+" ? [1, Infinity] : m[1] === "?" ? [0, 1]
        : [Number(m[2]), m[3] === undefined ? Number(m[2]) : m[4] ? Number(m[4]) : Infinity];
      return { t: "rep", node, min, max };
    };
    const atom = () => {
      const c = src[i];
      if (c === "(") {
        const m = /^\((?:\?(?::|[a-z-]+:|<([^>=!][^>]*)>|(<?[=!])))?/.exec(src.slice(i));
        i += m[0].length;
        const capture = m[0] === "(" || m[1] !== undefined, n = capture ? ++groups : 0;
        const node = alt(); i++;                      // the closing bracket: the engine has already accepted the pattern
        return m[2] ? { t: "look", node } : { t: "group", node, n, name: m[1] };
      }
      if (c === "[") {
        const start = i++; if (src[i] === "^") i++;
        while (i < src.length && src[i] !== "]") i += src[i] === "\\" ? 2 : 1;
        return { t: "char", src: src.slice(start, ++i) };
      }
      if (c === "^" || c === "$") { i++; return { t: "assert" }; }
      if (c === "\\") {
        const rest = src.slice(i);
        if (/^\\[bB]/.test(rest)) { i += 2; return { t: "assert" }; }
        const named = /^\\k<([^>]+)>/.exec(rest), num = /^\\([1-9]\d?)/.exec(rest);
        if (named) { i += named[0].length; return { t: "ref", to: named[1] }; }
        if (num) { i += num[0].length; return { t: "ref", to: Number(num[1]) }; }
        const m = /^\\(?:x[0-9a-fA-F]{2}|u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|[pP]\{[^}]*\}|c[A-Za-z]|[^])/.exec(rest);
        i += m ? m[0].length : 1; return { t: "char", src: m ? m[0] : "\\\\" };
      }
      i++; return { t: "char", src: c === "." ? "." : c.replace(/[\]{}/]/g, "\\$&") };
    };
    return alt();
  }

  // Attacks: [{ prefix, pump, suffix }], most telling first, at most `limit`.
  function attacks(pattern, flags = "", limit = 160) {
    const f = flags.replace(/[gyd]/g, "");
    const root = parse(pattern);
    const tests = new Map();
    const accepts = (node, ch) => {
      if (!tests.has(node.src)) { let r = null; try { r = new RegExp(`^(?:${node.src})$`, f); } catch { /* an odd escape: matches nothing */ } tests.set(node.src, r); }
      return tests.get(node.src)?.test(ch) ?? false;
    };
    // Characters worth trying: common ones, everything written in the pattern, and the edges of its ranges.
    const pool = new Set("a0 A_-.,/:@\t\n\"'<>=&;!#(x1zZ9é\u0000".split(""));
    for (const ch of pattern) if (ch.length === 1) pool.add(ch);
    const chars = [...pool];
    const memo = new Map();
    const options = node => { if (!memo.has(node)) memo.set(node, chars.filter(ch => accepts(node, ch))); return memo.get(node); };

    const byRef = new Map();
    const index = node => { if (!node) return; if (node.t === "group") { if (node.n) byRef.set(node.n, node); if (node.name) byRef.set(node.name, node); }
      if (node.node) index(node.node); node.items?.forEach(index); };
    index(root);

    // Text the node matches, preferring `want` wherever a character is free; `pick` selects among alternatives, `extra` adds
    // one optional turn to each quantifier.
    const example = (node, want, pick = 0, extra = 0, depth = 0) => {
      if (depth > 60) return "";
      switch (node.t) {
        case "char": { const o = options(node); return o.includes(want) ? want : o[0] ?? ""; }
        case "cat": return node.items.map(n => example(n, want, pick, extra, depth + 1)).join("");
        case "alt": return example(node.items[pick % node.items.length], want, pick, extra, depth + 1);
        case "group": return example(node.node, want, pick, extra, depth + 1);
        case "rep": return example(node.node, want, pick, extra, depth + 1).repeat(Math.min(node.max, Math.min(node.min + extra, 200)));
        case "ref": { const to = byRef.get(node.to); return to && depth < 20 ? example(to, want, pick, extra, depth + 10) : ""; }
        default: return "";
      }
    };
    const firstChars = (node, out = []) => {          // characters that loops inside this node can consume
      if (node.t === "char") out.push(...options(node).slice(0, 12));
      if (node.node) firstChars(node.node, out); node.items?.forEach(n => firstChars(n, out));
      return out;
    };

    const found = [], seen = new Set();
    const add = (prefix, pump, rank, stops) => {
      if (!pump || pump.length > 200 || prefix.length > 400) return;
      stops.forEach((suffix, i) => {
        const key = JSON.stringify([prefix, pump, suffix]);
        if (!seen.has(key)) { seen.add(key); found.push({ prefix, pump, suffix, rank: rank + i }); }
      });
    };
    // The text after the repeats has to make the match fail: first characters the loop itself refuses, then general ones.
    const stopsFor = node => {
      const inside = new Set(), visit = n => { if (n.t === "char") options(n).forEach(c => inside.add(c)); if (n.node) visit(n.node); n.items?.forEach(visit); };
      visit(node);
      return [...new Set(["\u0000", ...chars.filter(c => !inside.has(c)).slice(0, 2), "a", "", "\n\n"])];
    };
    // `before`: what precedes this node, shortest, and with every optional loop taken once.
    const walk = (node, before, inLoop) => {
      if (node.t === "cat") {
        let b = before;
        for (const n of node.items) { walk(n, b, inLoop); b = [b[0] + example(n, "a"), b[1] + example(n, "a", 0, 1)]; }
      }
      else if (node.t === "alt") node.items.forEach(n => walk(n, before, inLoop));
      else if (node.t === "group" || node.t === "look") walk(node.node, before, inLoop);
      else if (node.t === "rep") {
        if (node.max === Infinity || node.max >= 20) {
          const simple = node.node.t === "char", stops = stopsFor(node.node), prefixes = [...new Set([...before, ""])];
          // A nested or composite loop is the classic exponential case: try it first.
          [...new Set(firstChars(node.node))].slice(0, simple ? 10 : 8).forEach((ch, k) => {
            for (const pick of simple ? [0] : [0, 1, 2]) for (const extra of simple ? [0] : [0, 1]) for (const [x, prefix] of prefixes.entries())
              add(prefix, example(node.node, ch, pick, extra), (simple ? inLoop ? 4 : 8 : 0) + k + 3 * x, stops);
          });
          // An unanchored search restarts at every repeat of what leads into the loop: "<!--<!--<!--".
          for (const lead of before) add("", lead, 9, stops);
        }
        walk(node.node, before, true);
      }
    };
    walk(root, ["", ""], false);
    return found.sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ prefix, pump, suffix }) => ({ prefix, pump, suffix }));
  }

  const build = (a, n) => a.prefix + a.pump.repeat(n) + a.suffix;
  const sizes = a => SIZES.filter(n => n * a.pump.length <= MAX_INPUT);

  // points: [[repeats, ms]], hung: the repeat count that never came back (or null); HANG: how long it was given.
  // The slope on log axes is the degree: about 2 for quadratic, and steep without limit for exponential.
  // → { kind: "exponential" | "polynomial", degree } | null when it is not slow
  const HANG = 1000;
  function classify(points, hung) {
    const last = points.at(-1);
    if (hung === null && !(last && last[1] >= SLOW)) return null;
    const all = hung === null ? points : [...points, [hung, HANG]];
    const [a, b] = all.filter(p => p[1] >= .3).slice(-2);
    const slope = b ? Math.log(b[1] / a[1]) / Math.log(b[0] / a[0]) : null;
    if (all.at(-1)[0] <= 32 || slope > 6) return { kind: "exponential", degree: null };
    // A run that was stopped only gives a lower bound, so no degree is claimed from it.
    return { kind: "polynomial", degree: slope && hung === null ? Math.max(2, Math.round(slope)) : null };
  }

  // What .NET's linear-time mode cannot run.
  function nonBacktrackingBlockers(pattern) {
    const out = new Set(), visit = n => { if (n.t === "look") out.add("lookarounds"); if (n.t === "ref") out.add("backreferences"); if (n.node) visit(n.node); n.items?.forEach(visit); };
    visit(parse(pattern)); return [...out];
  }

  // → { source, flags, regex, attacks, blockers } ready to time; throws with the engine's own message on a bad pattern.
  function prepare(text, flagText = "", flavor = "js") {
    let { pattern, flags } = read(text, flagText);
    if (!pattern) throw new Error("Paste a regular expression.");
    if (pattern.length > MAX_PATTERN) throw new Error(`Keep the pattern under ${MAX_PATTERN.toLocaleString("en-US")} characters.`);
    if (flavor === "net") ({ pattern, flags } = fromDotNet(pattern, flags));
    try { new RegExp(pattern, flags); } catch (e) { throw new Error(e.message); }
    if (flags.includes("v")) throw new Error("The v flag's nested character classes are not covered. Use u if the pattern allows it.");
    return { pattern, flags: flags.replace(/[gyd]/g, ""), attacks: attacks(pattern, flags), blockers: nonBacktrackingBlockers(pattern) };
  }

  return { read, prepare, attacks, build, sizes, classify, SLOW, HANG, SRC, links: () => Object.values(SRC) };
})();
