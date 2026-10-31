import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({window:{}});
vm.runInContext(readFileSync(new URL('../public/hardening-backup.js',import.meta.url),'utf8'),context);
const backup=context.window.HardeningBackup;
const catalog=[{id:'first',area:'A',title:'First',why:'Why',url:'https://example.com',source:'Source'},
  {id:'second',area:'A',title:'<Second>',why:'Why',url:'https://example.com',source:'Source'},
  {id:'third',area:'B',title:'Third',why:'Why',url:'https://example.com',source:'Source'}];
const encode=ids=>JSON.stringify({type:'morning-brief-hardening',version:1,done:ids});
const stamp='2026-10-27T20:00:00Z';
const snapshot=backup.snapshot(new Set(['second','obsolete']),catalog,stamp);
assert.deepEqual(JSON.parse(JSON.stringify(snapshot)),{type:'morning-brief-hardening',version:1,exportedAt:stamp,done:['second']});
const parsed=backup.read(encode(['second','second','old-id']),catalog);
assert.deepEqual(Array.from(parsed.ids),['second']);assert.equal(parsed.ignored,1);
const merged=backup.merge(new Set(['first']),parsed,catalog);
assert.deepEqual(Array.from(merged.next),['first','second']);assert.equal(merged.added,1);
assert.equal(backup.merge(merged.next,parsed,catalog).added,0,'reimport is idempotent');
assert.equal(backup.read(encode([]),catalog).ids.length,0);
for(const bad of ['{', 'null','[]', '{}', encode(['first',3]), encode(['<script>']), encode(['a'.repeat(101)]),
  encode(Array(1001).fill('first')),encode(['first']).replace('"version":1','"version":2')])assert.throws(()=>backup.read(bad,catalog));
assert.throws(()=>backup.read(' '.repeat(backup.LIMIT+1),catalog),/128 KiB/);

const html=readFileSync(new URL('../public/hardening.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const makeNode=()=>({children:[],dataset:{},value:'',hidden:false,disabled:true,checked:false,textContent:'',
  classList:{toggle(){}},append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=nodes;},
  focus(){this.focused=true;},select(){this.selected=true;},click(){this.clicked=true;},remove(){this.removed=true;}});
async function page({online=true}={}){
  const ids=['stamp','status','checklist','clear','backupexport','backupfile','backuppreview','backupsummary','backupitems','backupapply','backupcancel','copyopen','copyall','copystatus','copyfallback','copynote'];
  const elements=Object.fromEntries(ids.map(id=>[id,makeNode()]));
  elements.backuppreview.hidden=true;
  const stored=new Map([['hardening-done',JSON.stringify(['first','obsolete'])]]);
  const state={blocked:false,blob:null,copied:null,denyClipboard:false};
  const briefCopy={};
  new Function('window',readFileSync(new URL('../public/brief-copy.js',import.meta.url),'utf8'))(briefCopy);
  const env=vm.createContext({HardeningBackup:backup,BriefCopy:briefCopy.BriefCopy,Blob,
    location:{origin:'https://mb.taveslabs.com',pathname:'/hardening'},
    navigator:{clipboard:{writeText:async text=>{if(state.denyClipboard)throw Error('denied');state.copied=text;}}},URL:{createObjectURL(blob){state.blob=blob;return 'blob:test';},revokeObjectURL(){}},
    setTimeout:fn=>fn(),confirm:()=>true,
    document:{getElementById:id=>elements[id],createElement:()=>makeNode(),body:makeNode()},
    localStorage:{getItem:key=>stored.get(key),setItem(key,value){if(state.blocked)throw Error('full');stored.set(key,value);}},
    fetch:async()=>({ok:online,json:async()=>({items:catalog})})});
  env.window=env;
  vm.runInContext(readFileSync(new URL('../public/item-links.js',import.meta.url),'utf8'),env);
  vm.runInContext(script,env);await new Promise(resolve=>setImmediate(resolve));
  return {elements,stored,state,env};
}
const {elements:e,stored,state}=await page();
assert.equal(e.stamp.textContent,'1 of 3 done');
// Copy as a task list: what's left leaves the ticked item out; all keeps it as [x]; a denied clipboard shows the list.
assert.equal(e.copyopen.disabled,false);
await e.copyopen.onclick();
assert.match(state.copied,/^# Hardening checklist: 1 of 3 done\nFrom https:\/\/mb\.taveslabs\.com\/hardening, copied \d{4}-\d{2}-\d{2}\n/);
assert.equal((state.copied.match(/^- \[ \] /gm)||[]).length,2);
assert.ok(!/^- \[x\] /m.test(state.copied));
assert.equal(e.copystatus.textContent,'Copied 2 open items.');
await e.copyall.onclick();
assert.equal((state.copied.match(/^- \[x\] /gm)||[]).length,1);
state.denyClipboard=true;await e.copyall.onclick();
assert.equal(e.copyfallback.hidden,false);assert.equal(e.copynote.value,state.copied);state.denyClipboard=false;
assert.equal(e.backupexport.disabled,false);
e.backupexport.onclick();
assert.deepEqual(JSON.parse(await state.blob.text()).done,['first'],'only active ticks enter the downloaded file');
async function preview(text){e.backupfile.files=[{size:text.length,text:async()=>text}];await e.backupfile.onchange();}
const original=stored.get('hardening-done');
await preview(encode(['second','old-id']));
assert.equal(stored.get('hardening-done'),original,'preview must not write');
assert.equal(e.backuppreview.hidden,false);
assert.equal(e.backupitems.children[0].textContent,'<Second>');
assert.equal(e.backupitems.children[0].children.length,0,'backup preview uses catalog text, never HTML');
e.backupcancel.onclick();assert.equal(e.backuppreview.hidden,true);assert.equal(stored.get('hardening-done'),original);
await preview(encode(['second','old-id']));
state.blocked=true;e.backupapply.onclick();
assert.equal(stored.get('hardening-done'),original);
assert.equal(e.stamp.textContent,'1 of 3 done');
assert.equal(e.status.dataset.error,'true');assert.equal(e.backuppreview.hidden,false,'failed apply can be retried');
state.blocked=false;
// Tick a different item after preview: Apply must merge with the latest page state.
const thirdBox=e.checklist.children[3].children[0].children[0].children[0];
thirdBox.checked=true;thirdBox.onchange();
e.backupapply.onclick();
assert.equal(e.stamp.textContent,'3 of 3 done');
assert.match(e.status.textContent,/1 new tick imported/);
assert.match(e.status.textContent,/1 unknown or retired/);
assert.ok(JSON.parse(stored.get('hardening-done')).includes('third'));
const applied=stored.get('hardening-done');
await preview(encode(['first',null]));
assert.equal(stored.get('hardening-done'),applied,'invalid backup cannot partly apply');
assert.equal(e.backuppreview.hidden,true);
await preview(encode(['old-id']));assert.equal(e.backupapply.disabled,true);
e.backupcancel.onclick();
let finish;
e.backupfile.files=[{size:10,text:()=>new Promise(resolve=>{finish=resolve;})}];
const pending=e.backupfile.onchange();
await preview(encode(['third']));finish(encode(['second']));await pending;
assert.equal(e.backupitems.children[0].textContent,'Third','an older file read cannot replace the newest preview');
e.backupfile.files=[{size:backup.LIMIT+1,text:async()=>{throw Error('must not read oversized file');}}];
await e.backupfile.onchange();assert.match(e.status.textContent,/128 KiB/);
e.backupfile.files=[{size:10,text:async()=>{throw Error('Cannot read file');}}];
await e.backupfile.onchange();assert.match(e.status.textContent,/Cannot read file/);
const unavailable=(await page({online:false})).elements;
assert.equal(unavailable.backupexport.disabled,true);assert.equal(unavailable.backupfile.disabled,true);

// A delayed copy must not advertise old ticks or restore a stale manual-copy list.
const race=await page(), r=race.elements;
let settleCopy;
race.env.navigator.clipboard.writeText=()=>new Promise((resolve,reject)=>{settleCopy={resolve,reject};});
const oldFailure=r.copyall.onclick();
r.clear.onclick();
settleCopy.reject(Error('denied'));await oldFailure;
assert.equal(r.copyfallback.hidden,true);
assert.equal(r.copynote.value,'');
assert.equal(r.copystatus.textContent,'');
const oldSuccess=r.copyopen.onclick();
const checkbox=r.checklist.children[1].children[0].children[0].children[0];
checkbox.checked=true;checkbox.onchange();
settleCopy.resolve();await oldSuccess;
assert.equal(r.copystatus.textContent,'','old success cannot claim current ticks were copied');
const earlier=r.copyopen.onclick(), earlierSettlement=settleCopy;
const latest=r.copyall.onclick();
settleCopy.reject(Error('denied'));await latest;
const latestNote=r.copynote.value;
earlierSettlement.reject(Error('denied'));await earlier;
assert.equal(r.copynote.value,latestNote,'an earlier copy cannot replace a newer fallback');
race.state.blocked=true;checkbox.checked=false;checkbox.onchange();
assert.equal(r.copynote.value,latestNote,'failed storage writes leave the still-current note intact');
race.state.blocked=false;checkbox.checked=false;checkbox.onchange();
assert.equal(r.copyfallback.hidden,true);assert.equal(r.copynote.value,'');
console.log('Hardening backup OK — round trip, schema rejection, preview/cancel, atomic writes, current-state merge, obsolete IDs, stale reads and loading failures.');
