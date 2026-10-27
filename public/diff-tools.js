// Bounded longest-common-subsequence comparison. Textarea inputs use LF, so this is
// a line comparison, not a file-byte comparison. Nothing is parsed or executed.
window.DiffTools = (() => {
  const MAX_CHARS = 100000, MAX_LINES = 2000;
  function read(value) {
    if (typeof value !== "string") throw Error("Paste text into both inputs.");
    if (value.length > MAX_CHARS) throw Error("Each input is limited to 100,000 characters. Shorten the text and compare again.");
    const text = value.replace(/\r\n?/g, "\n");
    const finalNewline = text.endsWith("\n");
    const lines = text ? text.split("\n") : [];
    if (finalNewline) lines.pop();
    if (lines.length > MAX_LINES) throw Error("Each input is limited to 2,000 lines. Shorten the text and compare again.");
    return {lines, finalNewline};
  }
  function compare(before, after) {
    const a = read(before), b = read(after);
    const n = a.lines.length, m = b.lines.length, stride = m + 1;
    const lengths = new Uint16Array((n + 1) * stride);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lengths[i * stride + j] = a.lines[i] === b.lines[j]
          ? 1 + lengths[(i + 1) * stride + j + 1]
          : Math.max(lengths[(i + 1) * stride + j], lengths[i * stride + j + 1]);
      }
    }
    const rows = [];
    let i = 0, j = 0, added = 0, removed = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a.lines[i] === b.lines[j]) {
        rows.push({kind: "same", before: i + 1, after: j + 1, text: a.lines[i]});
        i++; j++;
      } else if (i < n && (j === m || lengths[(i + 1) * stride + j] >= lengths[i * stride + j + 1])) {
        rows.push({kind: "removed", before: i + 1, after: null, text: a.lines[i++]});
        removed++;
      } else {
        rows.push({kind: "added", before: null, after: j + 1, text: b.lines[j++]});
        added++;
      }
    }
    return {rows, added, removed, beforeNewline: a.finalNewline, afterNewline: b.finalNewline,
      identical: !added && !removed && a.finalNewline === b.finalNewline};
  }
  return {compare};
})();
