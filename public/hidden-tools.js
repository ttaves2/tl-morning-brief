// Characters you cannot see in pasted text or code: bidirectional controls (Trojan Source,
// CVE-2021-42574), zero-width and other invisible characters, Unicode tag characters (used to hide
// instructions from a reader but not from an AI model, "ASCII smuggling"), unusual spaces, control
// characters, and words that mix Latin with look-alike Cyrillic or Greek letters. Code points are
// written as numbers on purpose: this file must not contain the characters it hunts.
window.HiddenChars = (() => {
  const LIMIT = 200000;
  const hex = cp => "U+" + cp.toString(16).toUpperCase().padStart(4, "0");
  const NAMES = {
    0x061C: "Arabic letter mark", 0x200E: "Left-to-right mark", 0x200F: "Right-to-left mark",
    0x202A: "Left-to-right embedding", 0x202B: "Right-to-left embedding", 0x202C: "Pop directional formatting",
    0x202D: "Left-to-right override", 0x202E: "Right-to-left override", 0x2066: "Left-to-right isolate",
    0x2067: "Right-to-left isolate", 0x2068: "First strong isolate", 0x2069: "Pop directional isolate",
    0x200B: "Zero width space", 0x200C: "Zero width non-joiner", 0x200D: "Zero width joiner", 0x2060: "Word joiner",
    0x2061: "Function application", 0x2062: "Invisible times", 0x2063: "Invisible separator", 0x2064: "Invisible plus",
    0xFEFF: "Byte order mark (zero width no-break space)", 0x00AD: "Soft hyphen", 0x034F: "Combining grapheme joiner",
    0x180E: "Mongolian vowel separator", 0x115F: "Hangul choseong filler", 0x1160: "Hangul jungseong filler",
    0x3164: "Hangul filler", 0xFFA0: "Halfwidth Hangul filler", 0x00A0: "No-break space", 0x1680: "Ogham space mark",
    0x2007: "Figure space", 0x202F: "Narrow no-break space", 0x205F: "Medium mathematical space", 0x3000: "Ideographic space",
    0x2028: "Line separator", 0x2029: "Paragraph separator", 0x0085: "Next line"
  };
  const KINDS = {
    bidi: "Changes the display order of text: code can read differently from how it looks (Trojan Source)",
    tag: "Unicode tag characters: invisible on screen, but read by AI models and parsers (hidden instructions)",
    invisible: "Invisible: takes no space, but makes two strings that look the same compare different",
    space: "Looks like a space but is not U+0020, so a split, trim or match may treat it differently",
    control: "Control character: invisible, and unusual outside binary data",
    format: "Other invisible formatting character"
  };

  function kind(cp) {
    if (cp === 0x061C || cp === 0x200E || cp === 0x200F || (cp >= 0x202A && cp <= 0x202E) || (cp >= 0x2066 && cp <= 0x2069)) return "bidi";
    if (cp >= 0xE0000 && cp <= 0xE007F) return "tag";
    if ((cp >= 0x200B && cp <= 0x200D) || (cp >= 0x2060 && cp <= 0x2064) || cp === 0xFEFF || cp === 0x00AD || cp === 0x034F ||
        cp === 0x180E || cp === 0x115F || cp === 0x1160 || cp === 0x3164 || cp === 0xFFA0 || (cp >= 0xE0100 && cp <= 0xE01EF)) return "invisible";
    if (cp === 0x00A0 || cp === 0x1680 || (cp >= 0x2000 && cp <= 0x200A) || cp === 0x202F || cp === 0x205F || cp === 0x3000 ||
        cp === 0x2028 || cp === 0x2029 || cp === 0x0085) return "space";
    if ((cp < 0x20 && cp !== 9 && cp !== 10 && cp !== 13) || (cp >= 0x7F && cp < 0xA0)) return "control";
    if (/\p{Cf}/u.test(String.fromCodePoint(cp))) return "format";
    return null;
  }
  const name = cp => NAMES[cp] || (cp >= 0xE0000 && cp <= 0xE007F ? `Tag ${cp >= 0xE0020 && cp <= 0xE007E ? `"${String.fromCodePoint(cp - 0xE0000)}"` : "control"}`
    : cp >= 0xE0100 && cp <= 0xE01EF ? "Variation selector supplement" : cp >= 0x2000 && cp <= 0x200A ? "Typographic space"
    : cp < 0x20 || (cp >= 0x7F && cp < 0xA0) ? "Control character" : "Format character");

  // Embeddings and overrides are closed by PDF (U+202C), isolates by PDI (U+2069). One left open at
  // the end of a line reorders everything after it: the Trojan Source attack.
  const OPENS = { 0x202A: "e", 0x202B: "e", 0x202D: "e", 0x202E: "e", 0x2066: "i", 0x2067: "i", 0x2068: "i" };
  const CLOSES = { 0x202C: "e", 0x2069: "i" };
  const SCRIPTS = ["Latin", "Cyrillic", "Greek", "Armenian", "Cherokee"].map(s => [s, new RegExp(`\\p{Script=${s}}`, "u")]);

  // → { found: [{ kind, cp, code, name, line, col }], open: [line numbers], tags: [hidden text], mixed: [{ word, line, scripts }], length }
  function scan(text) {
    const s = String(text);
    if (s.length > LIMIT) throw new Error(`Keep the text under ${LIMIT.toLocaleString("en")} characters.`);
    const found = [], open = [], tags = [], mixed = [];
    let line = 1, col = 0, stack = [], tagRun = "", prev = 0;
    const endLine = () => { if (stack.length) open.push(line); stack = []; };
    const endTags = () => { if (tagRun) tags.push(tagRun); tagRun = ""; };
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      if (cp === 10 || cp === 13) {
        if (!(cp === 10 && prev === 13)) { endLine(); line++; col = 0; }
        prev = cp; endTags(); continue;
      }
      prev = cp; col++;
      const k = kind(cp);
      if (k === "tag") { if (cp >= 0xE0020 && cp <= 0xE007E) tagRun += String.fromCodePoint(cp - 0xE0000); }
      else endTags();
      if (!k) continue;
      found.push({ kind: k, cp, code: hex(cp), name: name(cp), line, col });
      if (OPENS[cp]) stack.push(OPENS[cp]);
      else if (CLOSES[cp]) { const at = stack.lastIndexOf(CLOSES[cp]); if (at >= 0) stack.splice(at); }
    }
    endLine(); endTags();

    let lineNo = 1, last = 0;
    for (const m of s.matchAll(/[\p{L}\p{M}\p{N}_]+/gu)) {
      for (let i = last; i < m.index; i++) if (s[i] === "\n" || (s[i] === "\r" && s[i + 1] !== "\n")) lineNo++;
      last = m.index;
      const scripts = SCRIPTS.filter(([, re]) => re.test(m[0])).map(([n]) => n);
      if (scripts.length > 1 && scripts.includes("Latin")) mixed.push({ word: m[0], line: lineNo, scripts });
    }
    return { found, open, tags, mixed, length: s.length };
  }

  // The text with every flagged character shown as [U+202E], so it can be read or pasted into a review.
  function reveal(text) {
    let out = "";
    for (const ch of String(text)) { const cp = ch.codePointAt(0); out += kind(cp) ? `[${hex(cp)}]` : ch; }
    return out;
  }

  return { scan, reveal, kind, KINDS, LIMIT };
})();
