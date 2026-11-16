// Writes public/models.json: the Azure OpenAI table of Microsoft Learn's model retirement schedule (model, version, lifecycle,
// retirement date, replacement, and the footnote that qualifies the date), which aoai-tools.html checks deployments against.
// The page cannot fetch Learn itself (the CSP allows only this site), so the morning run copies the table.
//
//   node scripts/models.mjs                 fetch the Learn page and rewrite public/models.json (the morning run does this)
//   node scripts/models.mjs --html <file>   use a saved copy of the page instead
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const PAGE = "https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/model-retirement-schedule";
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };
const text = html => html.replace(/<sup>[^<]*<\/sup>/g, "").replace(/<[^>]+>/g, " ")
  .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) => ENTITIES[e] ?? (e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : m))
  .replace(/\s+/g, " ").trim();

// → the models.json object. Throws when the page no longer has the table this expects, so a changed page is noticed, not
// silently emptied.
export function build(html, updated) {
  const start = html.indexOf('id="azure-openai"');
  if (start < 0) throw new Error("The retirement schedule has no Azure OpenAI section (id=\"azure-openai\"); models.json left as it was.");
  const section = html.slice(start).split(/<h[1-6]\b/i, 1)[0];
  const open = section.indexOf("<table"), close = section.indexOf("</table>", open);
  if (open < 0 || close < 0) throw new Error("Missing Azure OpenAI table; models.json left as it was.");
  const rows = [...section.slice(open, close).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(r => [...r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(c => c[1]));
  const head = (rows.shift() || []).map(text);
  if (head.join("|") !== "Model|Version|Lifecycle|Retirement date|Replacement") throw new Error(`Unexpected columns: ${head.join(", ")}; models.json left as it was.`);
  // Footnotes after the table: "2 All active customer-facing … 3 April 14, 2027 applies to …", keyed by number.
  const notes = {};
  for (const m of section.slice(close).matchAll(/<sup>(\d+)<\/sup>([\s\S]*?)(?=<sup>\d+<\/sup>|$)/g)) notes[m[1]] = text(m[2]);
  const models = rows.map(cells => {
    const [model, version, lifecycle, retires, replacement] = cells.map(text);
    const sup = /<sup>(\d+)<\/sup>/.exec(cells[3] || "");
    const date = /\d{4}-\d{2}-\d{2}/.exec(retires);
    if (cells.length !== 5 || !model || !version || !date || (sup && !notes[sup[1]]))
      throw new Error(`Incomplete Azure OpenAI schedule row for ${model || "(missing model)"}; models.json left as it was.`);
    return { model, version, lifecycle, retires: date[0], replacement: /^[—–-]?$/.test(replacement) ? "" : replacement, note: sup ? notes[sup[1]] : "" };
  });
  if (models.length < 20) throw new Error(`Only ${models.length} Azure OpenAI rows found; models.json left as it was.`);
  const pageUpdated = (/<meta name="updated_at" content="([^"]+)"/.exec(html) || [])[1] || "";
  return { updated, source: PAGE, pageUpdated, models };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf("--html");
  let html;
  if (at > 0) html = readFileSync(process.argv[at + 1], "utf8");
  else {
    const r = await fetch(PAGE, { headers: { "user-agent": "morning-brief models.mjs" } });
    if (!r.ok) throw new Error(`Learn returned ${r.status} for the retirement schedule; models.json left as it was.`);
    html = await r.text();
  }
  const out = build(html, new Date().toISOString().replace(/\.\d+Z$/, "Z"));
  writeFileSync(new URL("../public/models.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
  console.log(`models.json: ${out.models.length} Azure OpenAI model versions from Learn's retirement schedule (page updated ${out.pageUpdated || "?"}).`);
}
