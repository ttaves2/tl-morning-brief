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
