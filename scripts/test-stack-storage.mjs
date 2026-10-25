import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source = readFileSync('public/stack.js', 'utf8');
const items = [{id:'net8', label:'.NET 8', match:['.NET 8']}, {id:'func', label:'Functions', match:['Azure Functions']}];
async function setup(raw = null, failures = {}) {
  let stored = raw;
  const context = {window:{}, localStorage:{
    getItem() { if (failures.read) throw Error('blocked'); return stored; },
    setItem(key, value) { if (failures.write) throw Error('quota'); stored = value; },
    removeItem() { if (failures.remove) throw Error('blocked'); stored = null; }
  }, fetch:async()=>({ok:true,json:async()=>({items})})};
  vm.runInNewContext(source, context);
  const stack = context.window.Stack;
  await stack.load();
  return {stack, stored:()=>stored, context};
}
const blocked = await setup('["net8"]', {write:true,remove:true});
blocked.stack.toggle('func', true);
assert.equal(blocked.stack.chosen.has('func'), false, 'Failed save must not change the selected stack');
assert.match(blocked.stack.error, /could not be saved/i);
blocked.stack.toggle('net8', false);
assert.equal(blocked.stack.chosen.has('net8'), true, 'Failed deselection keeps the previous selection');
assert.equal(blocked.stack.clear(), false);
assert.equal(blocked.stack.chosen.has('net8'), true, 'Failed clear keeps persisted and displayed choices together');
assert.equal(blocked.stored(), '["net8"]');

const flags = {write:true};
const recovered = await setup(null, flags);
assert.equal(recovered.stack.toggle('net8', true), false);
flags.write = false;
assert.equal(recovered.stack.toggle('net8', true), true);
assert.equal(recovered.stack.error, '');
assert.deepEqual(JSON.parse(recovered.stored()), ['net8']);
assert.deepEqual(Array.from(recovered.stack.hits('.NET 8 is retiring')), ['.NET 8']);
assert.equal(recovered.stack.toggle('missing', true), false);
assert.deepEqual(JSON.parse(recovered.stored()), ['net8']);
assert.equal(recovered.stack.clear(), true);
assert.equal(recovered.stack.active, false);
assert.equal(recovered.stored(), null);

for (const raw of ['"net8"', '{}', 'null', '["net8",123]', '["net8",null]', 'not-json', JSON.stringify(['x'.repeat(101)]), JSON.stringify(Array(501).fill('net8'))]) {
  const {stack, stored} = await setup(raw);
  assert.equal(stack.active, false, `Damaged selection must not activate Mine: ${raw.slice(0,50)}`);
  assert.match(stack.error, /could not be read/i);
  assert.equal(stored(), raw, 'Reading does not overwrite damaged storage');
}
const stale = await setup('["removed","net8","net8"]');
assert.deepEqual(Array.from(stale.stack.chosen), ['net8']);
assert.match(stale.stack.error, /no longer in the catalog/i);
assert.equal((await setup('["removed"]')).stack.active, false);
const deniedRead = await setup('["net8"]', {read:true});
assert.equal(deniedRead.stack.active, false);
assert.match(deniedRead.stack.error, /could not be read/i);
const empty = await setup();
assert.equal(empty.stack.error, '');
empty.context.fetch = async()=>({ok:false,json:async()=>({items})});
await assert.rejects(empty.stack.load(), /catalog/);
empty.context.fetch = async()=>({ok:true,json:async()=>({error:'missing'})});
await assert.rejects(empty.stack.load(), /catalog/);
console.log('Stack storage OK — failed writes/clear, recovery, damaged selections and retired catalog IDs.');
