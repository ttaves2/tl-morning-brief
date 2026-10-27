import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({window:{},TextEncoder,TextDecoder,atob,btoa});
vm.runInContext(readFileSync('public/base64-tools.js','utf8'),context);
const {encode,decode}=context.window.Base64Tools;
// RFC 4648 test vectors plus independent Node Buffer oracle for Unicode text.
for(const [plain,base64] of [['',''],['f','Zg=='],['fo','Zm8='],['foo','Zm9v'],['foob','Zm9vYg=='],['fooba','Zm9vYmE='],['foobar','Zm9vYmFy']]){
  assert.equal(encode(plain).text,base64);assert.equal(decode(base64).text,plain);
}
for(const text of ['Hello, developer 👋','你好','é e\u0301','\ufeffstart','  x\n\t','\0','🧪'.repeat(5000)]){
  for(const alphabet of ['standard','url']){
    const expected=Buffer.from(text).toString(alphabet==='url'?'base64url':'base64');
    assert.equal(encode(text,alphabet).text,expected);
    assert.equal(decode(expected,alphabet).text,text);
    assert.equal(encode(text,alphabet).bytes,Buffer.byteLength(text));
  }
}
assert.equal(decode('Zg','url').text,'f');assert.equal(decode('Zg==','url').text,'f');
assert.equal(decode(' Z\tg\r\n== ','standard',true).text,'f');
assert.equal(decode(' Z\tg\r\n== ','standard',true).ignored,5);
for(const bad of ['Z','Zg','Zg=','Zg===','Z=g=','Zh==','Zm9=','Z g==','Zg==\u00a0','-w==','data:text/plain;base64,Zg=='])
  assert.throws(()=>decode(bad),undefined,bad);
for(const bad of ['+w==','_x','Zg=','A','AA==='])assert.throws(()=>decode(bad,'url'));
for(const invalidUtf8 of ['/w==','wK8=','7aCA'])assert.throws(()=>decode(invalidUtf8),/UTF-8/);
for(const surrogate of ['\ud800','\udc00','x\ud800y'])assert.throws(()=>encode(surrogate),/surrogate/);
assert.throws(()=>encode('a'.repeat(100001)),/100,000/);
assert.throws(()=>decode(' '.repeat(100001),'standard',true),/100,000/);
assert.throws(()=>encode('x','other'),/Choose/);
console.log('Base64 text OK — RFC vectors, Unicode/BOM, alphabet/padding, literal whitespace, invalid UTF-8 and limits.');

// Real page script with textarea normalization: pure codec tests cannot catch this.
const elements=Object.fromEntries(['b64input','b64output','alphabet','ignorews','b64status','b64copy','encode','decode','b64example','b64clear'].map(id=>
  [id,{value:'',dataset:{},addEventListener(){},focus(){},select(){}}]));
elements.alphabet.value='standard';
let preview='',copied=null;
Object.defineProperty(elements.b64output,'value',{get:()=>preview,set:v=>{preview=v.replace(/\r\n?/g,'\n');}});
context.document={getElementById:id=>elements[id]};
context.Base64Tools=context.window.Base64Tools;
context.navigator={clipboard:{writeText:async value=>{copied=value;}}};
vm.runInContext(readFileSync('public/base64-tools.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1],context);
elements.b64input.value='YQ0KYg1j';elements.decode.onclick();
assert.equal(preview,'a\nb\nc');
await elements.b64copy.onclick();assert.equal(copied,'a\r\nb\rc','copy preserves original decoded line endings');
context.navigator.clipboard.writeText=async()=>{throw Error('denied');};
await elements.b64copy.onclick();assert.match(elements.b64status.textContent,/Manual copying changes CR\/CRLF/);
elements.b64clear.onclick();copied=null;
context.navigator.clipboard.writeText=async value=>{copied=value;};
await elements.b64copy.onclick();assert.equal(copied,null,'invalidated result cannot be copied');
console.log('Base64 page OK — original line endings on copy, truthful fallback and stale-copy prevention.');
