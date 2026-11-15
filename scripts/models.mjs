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
  const open = html.indexOf("<table", start), close = html.indexOf("</table>", open), next = html.indexOf("<h3", close);
  const rows = [...html.slice(open, close).matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(c => c[1]));
  const head = (rows.shift() || []).map(text);
  if (head.join("|") !== "Model|Version|Lifecycle|Retirement date|Replacement") throw new Error(`Unexpected columns: ${head.join(", ")}; models.json left as it was.`);
  // Footnotes after the table: "2 All active customer-facing … 3 April 14, 2027 applies to …", keyed by number.
  const after = text(html.slice(close, next < 0 ? close + 6000 : next).split(/<h4|Fine-tuned models/)[0].replace(/<sup>(\d)<\/sup>/g, " $1 "));
  const notes = {};
  for (const m of after.matchAll(/(?:^|\s)(\d) ([A-Z][\s\S]*?)(?=\s\d [A-Z]|$)/g)) notes[m[1]] = m[2].trim();
  const models = rows.map(cells => {
    const [model, version, lifecycle, retires, replacement] = cells.map(text);
    const sup = /<sup>(\d)<\/sup>/.exec(cells[3] || "");
    const date = /\d{4}-\d{2}-\d{2}/.exec(retires);
    return { model, version, lifecycle, retires: date ? date[0] : "", replacement: /^[—–-]?$/.test(replacement) ? "" : replacement, note: sup ? notes[sup[1]] || "" : "" };
  }).filter(m => m.model && m.version);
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
