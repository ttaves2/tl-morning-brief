// Checks the CVSS vector reader. Run: node scripts/test-cvss-tools.mjs
//
// Scores below are published ones (NVD, MSRC) or agree with an independent transcription of the
// FIRST specification's formulas using exact decimal arithmetic for 3.1. The page was compared
// with that transcription on 100,000 generated vectors, valid and invalid, with no differences.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/cvss-tools.js", import.meta.url), "utf8"))();
const { score, explain, severity, CvssError } = window.Cvss;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const scores = s => { const r = score(s); return [r.base, r.temporal, r.environmental]; };
const refused = s => { try { score(s); return null; } catch (e) { if (!(e instanceof CvssError)) throw e; return e.message; } };

for (const [vector, want] of [
  ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", [9.8, 9.8, 9.8]],          // unauthenticated RCE
  ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H", [10, 10, 10]],
  ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:N/A:N", [7.5, 7.5, 7.5]],          // Heartbleed
  ["CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N", [6.1, 6.1, 6.1]],          // reflected XSS
  ["CVSS:3.1/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H", [7.8, 7.8, 7.8]],          // local elevation of privilege
  ["CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H/E:U/RL:O/RC:C", [8.8, 7.7, 7.7]],   // MSRC's usual form
  ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N", [0, 0, 0]],
  ["CVSS:3.1/A:H/I:H/C:H/S:U/UI:N/PR:N/AC:L/AV:N", [9.8, 9.8, 9.8]],          // any order, as FIRST's calculator
  ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/MAV:L/MPR:L/E:X", [9.8, 9.8, 7.8]],
  ["CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/MS:C/CR:H/IR:H/AR:H", [9.8, 9.8, 10]],
  // 3.0 rounds with ceil on a double, so 5.0 × 0.92 = 4.6000000000000005 becomes 4.7. 3.1 fixed that.
  ["CVSS:3.0/AV:L/AC:H/PR:L/UI:R/S:U/C:H/I:L/A:N/RC:U", [5, 4.7, 4.7]],
  ["CVSS:3.1/AV:L/AC:H/PR:L/UI:R/S:U/C:H/I:L/A:N/RC:U", [5, 4.6, 4.6]],
  // and 3.1 changed the changed-scope environmental impact.
  ["CVSS:3.0/AV:A/AC:L/PR:L/UI:N/S:U/C:L/I:H/A:N/E:H/RC:C/IR:H/AR:L/MS:C/MC:H", [6.3, 6.3, 9]],
  ["CVSS:3.1/AV:A/AC:L/PR:L/UI:N/S:U/C:L/I:H/A:N/E:H/RC:C/IR:H/AR:L/MS:C/MC:H", [6.3, 6.3, 9.1]],
  // Each of these broke a deliberate mistake in the formulas that the cases above let through:
  ["CVSS:3.1/AV:N/AC:L/PR:H/UI:N/S:U/C:H/I:H/A:H/RC:R/MAV:L/MUI:R/MC:H", [7.2, 7, 6.3]],   // Roundup's integer step
  ["CVSS:3.1/AV:A/AC:H/PR:L/UI:R/S:C/C:N/I:L/A:L/MAV:A/MS:U", [4, 4, 3.4]],                // PR weighs more when scope changes
  ["CVSS:3.1/AV:P/AC:H/PR:L/UI:R/S:U/C:H/I:N/A:H/RL:U/CR:H/AR:L/MPR:N/MUI:R/MI:H", [5.5, 5.5, 6.3]],   // the 0.915 cap
  ["CVSS:3.1/AV:N/AC:H/PR:H/UI:N/S:U/C:H/I:N/A:N/E:U/RL:T/CR:L/IR:M/MAV:N", [4.4, 3.9, 2.3]],          // requirements weight impact
]) is(scores(vector), want, vector);

for (const vector of [
  "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H",           // a base metric missing
  "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/A:L",   // twice
  "CVSS:3.1/AV:N/AC:L/PR:U/UI:N/S:U/C:H/I:H/A:H",       // FIRST's pattern lets PR:U through; its weights do not
  "CVSS:3.1/AV:X/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",       // X is not a base value
  "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/",
  "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/E:Z",
  "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/XX:N",
  "cvss:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
  "CVSS:3.1/av:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H",
]) is(refused(vector) !== null, true, `refuses ${vector}`);

// Other versions are named, not mistaken for garbage.
is(/4\.0/.test(refused("CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N")), true, "4.0 named");
is(/2\.0/.test(refused("AV:N/AC:L/Au:N/C:P/I:P/A:P")), true, "2.0 named");
is(/CVSS:3\.1\//.test(refused("AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H")), true, "missing prefix explained");
is(refused("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/A:L"), "Availability (A) is given twice.", "duplicate named");
is(refused("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H"), "Every base metric is needed; missing I, A.", "missing named");

// Severity bands from the specification, at their edges.
is([0, 0.1, 3.9, 4, 6.9, 7, 8.9, 9, 10].map(severity),
   ["None", "Low", "Low", "Medium", "Medium", "High", "High", "Critical", "Critical"], "severity bands");

// What the page shows.
const msrc = explain("CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H/E:U/RL:O/RC:C");
is(msrc.scores, [{ name: "Base", score: "8.8", severity: "High" }, { name: "Temporal", score: "7.7", severity: "High" }], "MSRC scores");
is(msrc.rows.length, 11, "one row per metric written");
is(msrc.rows[8].name, "Exploit code maturity", "temporal row named");
is(msrc.reach, "Exploitable over the network, with an ordinary account, and nobody has to click anything.", "reach sentence");
is(explain("CVSS:3.1/AV:N/AC:H/PR:N/UI:R/S:U/C:H/I:N/A:N").reach,
   "Exploitable over the network, with no account, but a user has to do something, under conditions the attacker does not control.", "reach with conditions");
const env = explain("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/MAV:A/CR:X");
is(env.scores.map(s => s.name), ["Base", "Environmental"], "environmental shown only when set");
is(env.rows.find(r => r.key === "CR").meaning, "Not defined: no adjustment (weight 1)", "undefined requirement is neutral, not inherited");
const defaults = explain("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/E:X/RL:X/RC:X/CR:X/IR:X/AR:X/MAV:X/MAC:X/MPR:X/MUI:X/MS:X/MC:X/MI:X/MA:X");
for (const row of defaults.rows.filter(r => r.value === "X"))
  is(row.meaning, row.key.startsWith("M") ? "Not defined: the base metric is used" : "Not defined: no adjustment (weight 1)", `undefined ${row.key} matches its scoring rule`);
is(defaults.scores, [{ name: "Base", score: "9.8", severity: "Critical" }], "explicit defaults leave the base score unchanged");
is(env.rows.find(r => r.key === "MAV").meaning.startsWith("In your environment: Adjacent"), true, "modified metric explained");
is(explain("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H/E:X").scores.length, 1, "an all-X temporal group is not shown");

if (failed) { console.error(`${failed} CVSS check(s) failed`); process.exit(1); }
console.log("CVSS OK — 3.0 and 3.1 base, temporal and environmental scores, refusals, severity bands and explanations.");
