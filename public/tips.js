// "One thing today": a single short tip per day from public/tips.json, which the morning run
// appends to. The home page shows the newest; tips.html lists them all. Built with DOM methods
// and textContent like the tool pages, so nothing in the file becomes markup, and the code
// sample keeps its exact spacing inside <pre>.
window.Tips = (() => {
  const LABEL = { security: "Security", dotnet: ".NET", angular: "Angular", azure: "Azure", ai: "AI" };
  const day = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

  function el(tag, props, text) {
    const n = Object.assign(document.createElement(tag), props);
    if (text != null) n.textContent = text;
    return n;
  }

  // → an <article> for one tip. `level` is the heading tag, so the card fits under either page's h2/h1.
  function card(tip, level = "h3") {
    const a = el("article", { className: "tip" });
    const row = el("div", { className: "tagrow" });
    row.append(el("span", { className: `tag ${tip.category}` }, LABEL[tip.category] || tip.category),
               el("time", { className: "tip-date", dateTime: tip.date }, day.format(new Date(tip.date))));
    a.append(row, el(level, {}, tip.title), el("p", { className: "sum" }, tip.body));
    if (tip.code) {
      const pre = el("pre", { tabIndex: 0 });           // focusable, so a long line can be scrolled by keyboard
      pre.append(el("code", {}, tip.code));
      a.append(pre);
    }
    const meta = el("div", { className: "meta" });
    meta.append(el("a", { href: tip.url, target: "_blank", rel: "noopener noreferrer" }, `Read more: ${tip.source}`));
    if (tip.code) meta.append(copyButton(tip.code, a.querySelector("code")));
    a.append(meta);
    return a;
  }

  // The code sample is the part people paste into their own code. Without clipboard access
  // (an insecure context, or permission refused) select it instead, so Ctrl+C still works.
  function copyButton(text, code) {
    const button = el("button", { type: "button" }, "Copy code");
    button.onclick = async () => {
      try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; }
      catch {
        const range = document.createRange(); range.selectNodeContents(code);
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
        button.textContent = "Selected: press Ctrl+C";
      }
      setTimeout(() => { button.textContent = "Copy code"; }, 2500);
    };
    return button;
  }

  // Literal, case-insensitive search includes code, but never treats a query as markup or a regex.
  function select(tips, { category = "all", query = "" } = {}) {
    const q = query.trim().toLowerCase();
    return tips.filter(t => (category === "all" || t.category === category) &&
      (!q || [t.title, t.body, t.code, t.source, LABEL[t.category]].some(v =>
        String(v || "").toLowerCase().includes(q)))).slice().sort((a, b) => b.date.localeCompare(a.date));
  }

  return { card, select };
})();
