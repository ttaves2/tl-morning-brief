import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source = readFileSync('public/stack.js','utf8');
const html = readFileSync('public/releases.html','utf8');
let stored = '["net8"]', blocked = false;
const context = {window:{}, localStorage:{getItem:()=>stored,
  setItem:(key,value)=>{if(blocked)throw Error('quota');stored=value;}},
  fetch:async()=>({ok:true,json:async()=>({items:[
    {id:'net8',label:'.NET 8',match:['.NET 8']},
    {id:'func',label:'Functions',match:['Functions']}
  ]})})};
vm.createContext(context);
vm.runInContext(source,context);
const stack = context.window.Stack;
assert.throws(()=>stack.backup(),/catalog/);
await stack.load();
const data = JSON.parse(stack.backup());
assert.deepEqual(data,{type:'morning-brief-stack',version:1,selected:['net8']});
const backup = selected => JSON.stringify({type:'morning-brief-stack',version:1,selected});
const preview = stack.previewBackup(backup(['func','gone','func','net8']));
assert.deepEqual(Array.from(preview.ids),['func','net8']);
assert.equal(preview.ignored,1);
assert.equal(stored,'["net8"]','preview never writes');
for(const bad of ['{}','null','[]','not JSON',JSON.stringify({...data,version:2}),
  backup([null]),backup(['x'.repeat(101)]),backup(Array(501).fill('net8')),' '.repeat(131073)]) {
  assert.throws(()=>stack.previewBackup(bad));
  assert.equal(stored,'["net8"]');
}
blocked=true;
assert.equal(stack.mergeBackup(preview.ids),false);
assert.deepEqual(Array.from(stack.chosen),['net8']);
assert.equal(stored,'["net8"]');
blocked=false;
assert.equal(stack.mergeBackup(['gone']),false);
assert.equal(stack.mergeBackup(preview.ids),true);
assert.deepEqual(JSON.parse(stored),['net8','func']);
assert.equal(stack.mergeBackup(preview.ids),true);
assert.equal(stack.chosen.size,2,'repeat import is idempotent');

// The real page handlers must preview/cancel, reject stale reads and preserve failed writes.
const nodes = Object.fromEntries(['stackexport','stackimport','stackfile','stackpreview',
  'stackapply','stackcancel','pickstatus','stackpreviewitems','stackpreviewtext'].map(id=>[id,{
    hidden:false,disabled:false,value:'',dataset:{},textContent:'',focus(){},click(){},
    replaceChildren(...children){this.children=children;}
  }]));
context.Stack=stack;
context.document={getElementById:id=>nodes[id],createElement:()=>({})};
vm.runInContext(html.slice(html.indexOf('let stackImportRevision'),html.indexOf('function drawPicker()'))+
  '\nfunction drawPicker(){cancelStackImport();pickStatus.textContent=Stack.error;} function draw(){}',context);
const upload = text => {nodes.stackfile.files=[{size:text.length,text:async()=>text}];return nodes.stackfile.onchange();};
await upload(backup(['func','gone']));
assert.equal(nodes.stackpreview.hidden,false);
assert.match(nodes.stackpreviewtext.textContent,/1 recognized, 0 new selections; 1 unknown/);
assert.equal(nodes.stackapply.disabled,true);
nodes.stackcancel.onclick();
assert.equal(nodes.stackpreview.hidden,true);
assert.equal(stack.chosen.size,2);

// Simulate a different browser with only net8 selected by changing through the public API.
stack.toggle('func',false);
await upload(backup(['func']));
assert.equal(nodes.stackapply.disabled,false);
assert.equal(stack.chosen.has('func'),false);
blocked=true;nodes.stackapply.onclick();
assert.equal(stack.chosen.has('func'),false);
assert.match(nodes.pickstatus.textContent,/could not be saved/);
blocked=false;
await upload(backup(['func']));nodes.stackapply.onclick();
assert.equal(stack.chosen.has('func'),true);
assert.match(nodes.pickstatus.textContent,/added and saved/);
let finish;
nodes.stackfile.files=[{size:20,text:()=>new Promise(r=>{finish=r;})}];
const pending=nodes.stackfile.onchange();
nodes.stackcancel.onclick();
finish(backup(['func']));await pending;
assert.equal(nodes.stackpreview.hidden,true,'cancelled read cannot resurrect preview');
await upload('invalid');
assert.match(nodes.pickstatus.textContent,/not valid JSON/);
assert.equal(nodes.stackpreview.hidden,true);
console.log('Stack backup OK — round trip, strict schema, catalog filtering, preview/cancel, atomic merge, blocked writes and stale reads.');
