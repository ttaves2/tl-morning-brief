import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context = vm.createContext({window:{}});
for (const name of ['deadlines','release-groups']) {
  vm.runInContext(readFileSync(`public/${name}.js`,'utf8'),context);
  Object.assign(context,context.window);
}
const group = context.ReleaseGroups.sections;
const now = Date.parse('2026-12-30T12:00:00Z');
const rows = [
  {name:'Next year',stack:'azure',eol:'2027-01-02'},
  {name:'Last day',stack:'dotnet',eol:'2026-12-31'},
  {name:'Old',stack:'node',eol:'2026-11-01'},
  {name:'Today',stack:'angular',eol:'2026-12-30'},
  {name:'Same deadline',stack:'ai',eol:'2026-12-31'},
  {name:'Leap day',stack:'dotnet',eol:'2028-02-29'},
  {name:'Database',stack:'sql',eol:'2030-01-08'}
];
const before = JSON.stringify(rows);
const deadline = group(rows,{mode:'deadline',now,locale:'en-US'});
assert.deepEqual(Array.from(deadline,g=>g.key),['ended','today','2026-12','2027-01','2028-02','2030-01']);
assert.deepEqual(Array.from(deadline,g=>g.label),['Support ended','Ends today','December 2026','January 2027','February 2028','January 2030']);
assert.deepEqual(Array.from(deadline[2].rows,r=>r.name),['Last day','Same deadline'], 'Tied dates keep feed order across stacks');
assert.equal(deadline.flatMap(g=>g.rows).length,rows.length, 'No rows disappear or duplicate');
const byTechnology = group(rows,{now});
assert.deepEqual(Array.from(byTechnology,g=>g.key),['dotnet','azure','ai','angular','node','sql']);
assert.deepEqual(Array.from(byTechnology[0].rows,r=>r.name),['Last day','Leap day']);
assert.equal(JSON.stringify(rows),before, 'Grouping never mutates the feed');
assert.equal(group([],{mode:'deadline',now}).length,0);
const filtered = rows.filter(r=>r.eol==='2026-12-31');
assert.equal(group(filtered,{mode:'deadline',now}).length,1);
assert.equal(group(filtered,{mode:'deadline',now})[0].rows.length,2, 'Grouping retains filter intersections');
for (const clock of ['2026-12-30T00:00:01Z','2026-12-30T23:59:59Z']) {
  assert.equal(group([rows[3]],{mode:'deadline',now:Date.parse(clock)})[0].key,'today');
}
assert.equal(group([rows[3]],{mode:'deadline',now:Date.parse('2026-12-31T00:00:01Z')})[0].key,'ended');
console.log('Release grouping OK — chronology, today/ended, UTC months, year/leap boundaries and filter intersections.');
