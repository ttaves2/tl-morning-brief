import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context = vm.createContext({window:{}, localStorage:{getItem:()=>null, setItem(){}, removeItem(){}},
  fetch:async()=>({json:async()=>({items:[{id:'net',label:'.NET',match:['.NET']} ]})})});
for (const file of ['stack', 'deadlines', 'release-filters']) {
  vm.runInContext(readFileSync(`public/${file}.js`, 'utf8'), context);
  Object.assign(context, context.window);
}
await context.Stack.load();
context.Stack.toggle('net', true);
const now = Date.parse('2026-10-25T12:00:00Z');
const rows = [
  {name:'.NET',version:'8',eol:'2026-10-24'},
  {name:'.NET',version:'9',eol:'2026-10-25'},
  {name:'.NET',version:'10',eol:'2026-12-24'},
  {name:'Node.js',version:'24',eol:'2026-12-25'},
  {name:'.NETish',version:'1',eol:'2026-10-25'}
];
const names = options => Array.from(context.ReleaseFilters.select(rows, {now,...options}), r=>r.name+' '+r.version);
assert.deepEqual(names({status:'soon'}), ['.NET 9','.NET 10','.NETish 1']);
assert.deepEqual(names({status:'ended'}), ['.NET 8']);
assert.deepEqual(names({mineOnly:true}), ['.NET 8','.NET 9','.NET 10']);
assert.deepEqual(names({mineOnly:true,status:'soon'}), ['.NET 9','.NET 10']);
assert.equal(names({}).length, 5, 'Reset restores all rows');
assert.deepEqual(Array.from(context.ReleaseFilters.matches(rows[0])), ['.NET']);
context.Stack.clear();
assert.deepEqual(names({mineOnly:true}), [], 'Unconfigured Mine must be empty');
assert.equal(rows.length, 5, 'Filtering never removes data');
console.log('Release filters: today/60-day boundaries, ended, stack intersections, reset and explainable matches passed.');
