// Validates public/news.json. Run: node scripts/check.mjs
import { readFileSync } from "node:fs";

const CATS = ["security", "dotnet", "angular"];
const d = JSON.parse(readFileSync(new URL("../public/news.json", import.meta.url)));
const errs = [], seen = new Set();

if (!Date.parse(d.updated)) errs.push("updated: not a parseable date");
if (!Array.isArray(d.stories) || d.stories.length < 6) errs.push("stories: need at least 6");

for (const [i, s] of (d.stories ?? []).entries()) {
  const at = `stories[${i}] ${s.title?.slice(0, 40) ?? "?"}`;
  for (const f of ["category", "title", "url", "source", "summary", "published"])
    if (!s[f]?.trim?.()) errs.push(`${at}: missing ${f}`);
  if (!CATS.includes(s.category)) errs.push(`${at}: bad category "${s.category}"`);
  if (!/^https:\/\/\S+$/.test(s.url ?? "")) errs.push(`${at}: url must be https`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.published ?? "")) errs.push(`${at}: published must be YYYY-MM-DD`);
  if (seen.has(s.url)) errs.push(`${at}: duplicate url`);
  seen.add(s.url);
}
for (const c of CATS)
  if (!d.stories?.some(s => s.category === c)) errs.push(`no stories in category "${c}"`);

if (errs.length) { console.error("news.json FAILED:\n  " + errs.join("\n  ")); process.exit(1); }
console.log(`news.json OK — ${d.stories.length} stories, updated ${d.updated}`);
