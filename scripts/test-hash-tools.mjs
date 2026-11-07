import {readFileSync} from 'node:fs';
import {webcrypto, createHash} from 'node:crypto';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context = {crypto:webcrypto,TextEncoder,Uint8Array};
vm.runInNewContext(readFileSync('public/hash-tools.js','utf8'), context);
const H = context.HashTools;
const abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
assert.equal((await H.text('abc')).hex, abc);
assert.equal((await H.text('')).hex, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
assert.equal((await H.text('abc')).bytes, 3);
assert.notEqual((await H.text('abc\n')).hex, abc, 'Newlines must count');
assert.notEqual((await H.text('abc ')).hex, abc, 'Spaces must count');
const unicode = '☕😀';
assert.equal((await H.text(unicode)).bytes, 7);
assert.equal((await H.text(unicode)).hex, createHash('sha256').update(unicode,'utf8').digest('hex'));
const binary = Uint8Array.from([0xef,0xbb,0xbf,0x61,0x0d,0x0a,0xff,0]);
const fileResult = await H.file({size:binary.length,arrayBuffer:async()=>binary.buffer});
assert.equal(fileResult.hex, createHash('sha256').update(binary).digest('hex'));
assert.equal(fileResult.bytes, binary.length);
assert.equal((await H.file({size:0,arrayBuffer:async()=>new ArrayBuffer(0)})).hex, (await H.text('')).hex);
await assert.rejects(H.file(null), /Choose a file/);
await assert.rejects(H.file({size:H.LIMIT+1,arrayBuffer:()=>{throw Error('Must not read');}}), /50 MiB/);
await assert.rejects(H.file({size:10,arrayBuffer:async()=>new ArrayBuffer(1)}), /changed/);
await assert.rejects(H.file({size:1,arrayBuffer:async()=>{throw Error('Read denied');}}), /Read denied/);
await assert.rejects(H.text('x'.repeat(H.LIMIT+1)), /50 MiB/);
await assert.rejects(H.text('☕'.repeat(Math.floor(H.LIMIT/3)+1)), /50 MiB/, 'UTF-8 byte limit applies after encoding');
context.crypto = {};
await assert.rejects(H.text('abc'), /unavailable/);
context.crypto = webcrypto;
assert.equal(H.compare(abc, ' \n'+abc.toUpperCase()+' ').state, 'match');
assert.equal(H.compare(abc, '0'.repeat(64)).state, 'different');
assert.equal(H.compare(abc, '').state, 'empty');
for (const invalid of [abc+'a',abc.slice(1),'g'.repeat(64),abc.slice(0,32)+' '+abc.slice(32)])
  assert.equal(H.compare(abc,invalid).state,'invalid');
const jobs = H.jobs(), old = jobs.next();
assert.equal(jobs.current(old), true);
jobs.next();
assert.equal(jobs.current(old), false, 'Input edit/clear prevents a late result from restoring stale output');
const latest = jobs.next();
assert.equal(jobs.current(latest), true);
const localFile=(name,content)=>{const bytes=new TextEncoder().encode(content);return {name,size:bytes.length,arrayBuffer:async()=>bytes.buffer};};
const list=`${abc}  abc.txt\n${'0'.repeat(64)} *wrong.txt\n${abc}  missing.txt`;
const parsed=H.manifest(`\uFEFF${abc.toUpperCase()} *file with spaces.txt\r\n\n`);
assert.equal(parsed.get('file with spaces.txt'),abc);
let batch=await H.verifyManifest(list,[localFile('abc.txt','abc'),localFile('wrong.txt','abc'),
  {name:'extra.txt',size:1,arrayBuffer:()=>{throw Error('An unlisted file must not be read');}}]);
assert.deepEqual({...batch.counts},{match:1,different:1,missing:1,unlisted:1,error:0});
assert.equal(batch.rows.find(r=>r.name==='abc.txt').actual,abc);
batch=await H.verifyManifest(`${abc}  ABC.txt`,[localFile('abc.txt','abc')]);
assert.equal(batch.counts.missing,1);assert.equal(batch.counts.unlisted,1,'case is not silently normalized');
batch=await H.verifyManifest(`${abc}  bad.txt\n${abc}  good.txt`,[
  {name:'bad.txt',size:1,arrayBuffer:async()=>{throw Error('Read denied');}},localFile('good.txt','abc')]);
assert.equal(batch.counts.error,1);assert.equal(batch.counts.match,1,'one unreadable file does not hide the other results');
for(const invalid of ['', `${abc} a.txt`, `${abc}  dir/a.txt`, `${abc}  ./a.txt`, `${abc}  ../a.txt`,
  `\\${abc}  a.txt`, `SHA256 (a.txt) = ${abc}`,`${abc}  a.txt\n${abc} *a.txt`,`${abc}  bad\u0000.txt`,
  Array.from({length:101},(_,i)=>`${abc}  ${i}.txt`).join('\n'),'x'.repeat(H.MANIFEST_LIMIT+1)])assert.throws(()=>H.manifest(invalid));
await assert.rejects(H.verifyManifest(list,[]),/Choose local files/);
await assert.rejects(H.verifyManifest(list,[localFile('a','x'),localFile('a','y')]),/duplicate filenames/);
await assert.rejects(H.verifyManifest(list,Array.from({length:101},(_,i)=>localFile(String(i),''))),/100 files/);
await assert.rejects(H.verifyManifest(list,[{name:'huge',size:H.LIMIT+1,arrayBuffer(){throw Error('Must not read');}}]),/50 MiB/);
await assert.rejects(H.verifyManifest(list,Array.from({length:3},(_,i)=>({name:String(i),size:H.LIMIT,arrayBuffer(){throw Error('Must not read');}}))),/100 MiB/);
let release, active=true;
const late=H.verifyManifest(`${abc}  late.txt\n${abc}  next.txt`,[
  {name:'late.txt',size:3,arrayBuffer:()=>new Promise(r=>{release=r;})},
  {name:'next.txt',size:3,arrayBuffer(){throw Error('Cancellation must prevent the next read');}}],()=>active);
active=false;release(new TextEncoder().encode('abc').buffer);assert.equal(await late,null);
console.log('SHA-256 tools OK — known vectors, exact file bytes, Unicode, size limits, comparison and stale jobs.');
