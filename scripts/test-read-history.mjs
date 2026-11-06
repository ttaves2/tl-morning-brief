import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

let exported;
class BrowserURL extends URL {
  static createObjectURL(blob) { exported = blob; return 'blob:test'; }
  static revokeObjectURL() {}
}
const env = {window:{}, URL:BrowserURL, Blob, setTimeout:fn=>fn()};
vm.runInNewContext(readFileSync('public/read-history.js','utf8'),env);
const history=env.window.ReadHistory;
const url=n=>`https://example.com/story/${n}`;
const encode=urls=>JSON.stringify({format:'morning-brief-read',version:1,urls});
assert.deepEqual([...history.parse(encode([url(1),url(1),url(2)]))],[url(1),url(2)]);
assert.deepEqual(JSON.parse(history.exportJSON(new Set([url(1)]))),JSON.parse(encode([url(1)])));
for (const bad of ['null','{}','[]','{', encode([null]),encode([123]),encode(['javascript:alert(1)']),
  encode(['http://example.com']),encode(['https://']),encode(['https://name:password@example.com']),
  encode(['https://example.com/a\nb']),encode(['https://example.com/'+ 'a'.repeat(2048)]),
  encode(Array(501).fill(url(1))),encode([]).replace('"version":1','"version":2'),
  ' '.repeat(history.LIMIT+1)]) assert.throws(()=>history.parse(bad));
assert.throws(()=>history.exportJSON(new Set(['bad'])));
const current=new Set(Array.from({length:499},(_,i)=>url(i)));
const plan=history.merge(current,[url(1),url(600),url(601)]);
assert.equal(plan.added,1); assert.equal(plan.already,1); assert.equal(plan.skipped,1);
assert.equal(plan.next.size,500); assert.ok(plan.next.has(url(601))); assert.ok(!plan.next.has(url(600)));
assert.equal(current.size,499,'preview does not mutate existing marks');
assert.equal(history.merge(plan.next,[url(700)]).added,0);

const node=()=>({hidden:true,disabled:false,value:'',textContent:'',focus(){this.focused=true;},click(){this.clicked=true;}});
function setup() {
  const nodes=Object.fromEntries(['readfile','readpreview','readsummary','readstatus','readapply','readurls','readmore',
    'readexport','readimport','readcancel'].map(id=>[id,node()]));
  const marks=new Set([url(1)]), state={blocked:false,stored:null,renders:0};
  history.mount({document:{getElementById:id=>nodes[id],createElement:()=>node()}, current:marks,
    storage:{setItem(key,value){assert.equal(key,'read');if(state.blocked)throw Error('quota');state.stored=value;}},
    onChange(){state.renders++;}});
  const choose=async urls=>{
    nodes.readfile.files=[{size:encode(urls).length,text:async()=>encode(urls)}];
    await nodes.readfile.onchange();
  };
  return {nodes,marks,state,choose};
}
const {nodes:n,marks,state,choose}=setup();
await choose([url(1),url(2),url(2)]);
assert.match(n.readsummary.textContent,/2 unique read marks: 1 to add, 1 already here/);
assert.equal(state.stored,null,'preview must not persist');
assert.equal(marks.size,1);assert.equal(n.readpreview.hidden,false);
state.blocked=true;n.readapply.onclick();
assert.equal(marks.size,1);assert.equal(state.renders,0);assert.match(n.readstatus.textContent,/nothing changed/);
state.blocked=false;n.readapply.onclick();
assert.deepEqual(JSON.parse(state.stored),[url(1),url(2)]);assert.equal(marks.size,2);
assert.equal(state.renders,1);assert.equal(n.readpreview.hidden,true);
n.readexport.onclick();
assert.deepEqual(JSON.parse(await exported.text()).urls,[url(1),url(2)]);
await choose([url(3)]);marks.add(url(4));n.readapply.onclick();
assert.ok(!marks.has(url(3)),'changed marks require an updated preview and another click');
assert.match(n.readstatus.textContent,/changed while this preview/);
n.readapply.onclick();assert.ok(marks.has(url(3)));assert.ok(marks.has(url(4)));
await choose([url(5)]);n.readcancel.onclick();n.readapply.onclick();assert.ok(!marks.has(url(5)));
await choose([url(6)]);
n.readfile.files=[{size:1,text:async()=>'{'}];await n.readfile.onchange();n.readapply.onclick();
assert.ok(!marks.has(url(6)),'a rejected file invalidates the old preview');
n.readfile.files=[{size:history.LIMIT+1,text:()=>{throw Error('must not read');}}];
await n.readfile.onchange();assert.match(n.readstatus.textContent,/2 MiB/);
let resolve;
n.readfile.files=[{size:10,text:()=>new Promise(r=>{resolve=r;})}];
const pending=n.readfile.onchange();n.readcancel.onclick();resolve(encode([url(7)]));await pending;
assert.equal(n.readpreview.hidden,true,'cancel discards late file reads');assert.ok(!marks.has(url(7)));
const empty=setup();await empty.choose([]);assert.equal(empty.nodes.readapply.disabled,true);
await empty.choose(['https://example.com/<img>']);
assert.equal(empty.nodes.readurls.textContent,'https://example.com/<img>','URLs are rendered as text, never HTML');
console.log('Read history OK — bounded validated backups, merge preview, capacity, failed writes, retry, changed marks and cancelled async reads.');
