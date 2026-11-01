// JSON with comments and trailing commas (appsettings.json, VS Code's mcp.json) made strict, for JSON.parse.
// Comments become spaces and trailing commas are dropped, outside strings, so positions (and lines) hold.
window.Jsonc = (() => {
  function strict(text) {
    let out = "", lastComma = -1;
    for (let k = 0; k < text.length; k++) {
      const c = text[k];
      if (c === '"') {
        let j = k + 1;
        while (j < text.length && text[j] !== '"' && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
        out += text.slice(k, j + 1); k = j; lastComma = -1; continue;
      }
      if (c === "/" && text[k + 1] === "/") { let j = k; while (j < text.length && text[j] !== "\n") j++; out += " ".repeat(j - k); k = j - 1; continue; }
      if (c === "/" && text[k + 1] === "*") {
        const end = text.indexOf("*/", k + 2);
        if (end < 0) throw new Error("A /* comment is never closed.");
        out += text.slice(k, end + 2).replace(/[^\n]/g, " "); k = end + 1; continue;
      }
      if ((c === "}" || c === "]") && lastComma >= 0) out = out.slice(0, lastComma) + " " + out.slice(lastComma + 1);
      if (c === ",") lastComma = out.length; else if (!/\s/.test(c)) lastComma = -1;
      out += c;
    }
    return out;
  }
  return { strict };
})();
