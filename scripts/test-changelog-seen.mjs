// Checks "new since your last visit" on the changelog. Run: node scripts/test-changelog-seen.mjs
import { readFileSync } from "node:fs";
import vm from 'node:vm';
import assert from 'node:assert/strict';

globalThis.window = {};
new Function(readFileSync(new URL("../public/changelog-seen.js", import.meta.url), "utf8"))();
const { mark } = globalThis.window.ChangelogSeen;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
const e = at => ({ at, title: at });
const sorted = s => [...s].sort();

const night1 = [e("2026-10-24T19:33:34Z"), e("2026-10-24T19:33:34Z"), e("2026-10-25T08:00:00Z")];
const night2 = [...night1, e("2026-10-25T21:00:00Z"), e("2026-10-25T21:30:00Z")];

let store = mem(), session = mem();
is(sorted(mark(night1, store, session)), [], "a first visit calls nothing new");
is(store.m.get("changelog-seen"), "2026-10-25T08:00:00Z", "and records the newest entry");

session = mem();                                    // a new visit, after two more runs
is(sorted(mark(night2, store, session)), ["2026-10-25T21:00:00Z", "2026-10-25T21:30:00Z"], "the overnight entries are new");
is(sorted(mark(night2, store, session)), ["2026-10-25T21:00:00Z", "2026-10-25T21:30:00Z"],
   "reloading in the same visit keeps the badges");
is(sorted(mark(night2, store, mem())), [], "the next visit with nothing added shows nothing new");

// Entries that share a timestamp (the backfilled ones do) are never new once their stamp is seen.
store = mem(); store.setItem("changelog-seen", "2026-10-24T19:33:34Z");
is(sorted(mark(night1, store, mem())), ["2026-10-25T08:00:00Z"], "a shared stamp already seen is not new");

// Damaged or hostile storage: say nothing rather than call everything new.
store = mem(); store.setItem("changelog-seen", "<script>");
is(sorted(mark(night2, store, mem())), [], "an unreadable seen value is treated as no visit");
session = mem(); session.setItem("changelog-new", "{broken");
is(sorted(mark(night2, mem(), session)), [], "a damaged session value is ignored");
const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } };
is(sorted(mark(night2, blocked, blocked)), [], "blocked storage marks nothing and does not throw");
is(sorted(mark([], mem(), mem())), [], "no entries");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("changelog new-since-visit OK — first visit, overnight entries, reload, shared stamps, bad storage");

// Drive the actual page script: search/model/new intersections, counts and reset.
const script=readFileSync(new URL('../public/changelog.html',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const entries=[
  {at:'2026-10-25T01:00:00Z',title:'Older timer',summary:'NCRONTAB schedules',model:'GPT-X',agent:'Codex'},
  {at:'2026-10-26T01:00:00Z',title:'Unicode codec',summary:'Preserves emoji',model:'gpt-x',agent:'Codex'},
  {at:'2026-10-26T02:00:00Z',title:'New filters',summary:'Search history',model:'Model Y',agent:'Other'}
];
async function page(newStamps){
  const ids=['stamp','models','log','logquery','lognew','logreset','logcount','logempty'];
  const elements=Object.fromEntries(ids.map(id=>[id,{value:'',innerHTML:'',textContent:'',attrs:{},
    setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this[k]=fn;},querySelector(){return {focus(){}};},focus(){this.focused=true;}}]));
  const context=vm.createContext({...elements,fetch:async()=>({json:async()=>({entries})}),CSS:{escape:s=>s},
    ChangelogSeen:{mark:()=>new Set(newStamps)}});
  context.window=context;
  vm.runInContext(script,context);
  await new Promise(resolve=>setImmediate(resolve));
  return elements;
}
const p=await page(entries.slice(1).map(e=>e.at));
assert.match(p.logcount.textContent,/Showing 3 of 3/);
assert.ok(p.log.innerHTML.indexOf('New filters') < p.log.innerHTML.indexOf('Older timer'),'newest remains first');
p.logquery.value='  CODEX  ';p.logquery.oninput();
assert.match(p.logcount.textContent,/Showing 2 of 3/);
p.lognew.onclick();assert.match(p.logcount.textContent,/Showing 1 of 3/);
assert.match(p.log.innerHTML,/Unicode codec/);assert.doesNotMatch(p.log.innerHTML,/Older timer/);
p.models.click({target:{closest:()=>({dataset:{model:'model-y'}})}});
assert.equal(p.log.innerHTML,'');assert.equal(p.logempty.hidden,false);
assert.equal(p.lognew.attrs['aria-pressed'],'true');
p.logreset.onclick();assert.match(p.logcount.textContent,/Showing 3 of 3/);
assert.equal(p.lognew.attrs['aria-pressed'],'false');assert.equal(p.logquery.value,'');assert.equal(p.logreset.disabled,true);
p.logquery.value='emoji';p.logquery.oninput();assert.match(p.logcount.textContent,/Showing 1 of 3/);
p.logquery.value='<img onerror=x>';p.logquery.oninput();assert.equal(p.log.innerHTML,'');
const firstVisit=await page([]);firstVisit.lognew.onclick();
assert.match(firstVisit.logempty.textContent,/first visit has no new markers/);
assert.match(firstVisit.logcount.textContent,/Showing 0 of 3/);
firstVisit.logreset.onclick();assert.equal(firstVisit.logempty.hidden,true);
console.log('Changelog filters OK — actual page search/model/new intersections, newest-first order, counts and reset.');
