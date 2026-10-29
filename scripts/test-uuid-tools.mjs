import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
const context={};vm.runInNewContext(readFileSync('public/uuid-tools.js','utf8'),context);
const {inspect,generate}=context.UuidTools;
// Independent RFC 9562 Appendix A vectors share the same instant.
for(const uuid of ['C232AB00-9414-11EC-B3C8-9F6BDECED846','1EC9414C-232A-6B00-B3C8-9F6BDECED846','017F22E2-79B0-7CC3-98C4-DC0C0C07398F'])assert.equal(inspect(uuid).timestamp,'2022-02-22T19:22:22.000Z');
const canonical='017f22e2-79b0-7cc3-98c4-dc0c0c07398f';
for(const uuid of [canonical.toUpperCase(),`{${canonical}}`,`urn:uuid:${canonical}`,canonical.replaceAll('-',''),`  ${canonical}\n`])assert.equal(inspect(uuid).canonical,canonical);
assert.equal(inspect('00000000-0000-0000-0000-000000000000').kind,'Nil UUID (all zero bits)');
assert.equal(inspect('ffffffff-ffff-ffff-ffff-ffffffffffff').kind,'Max UUID (all one bits)');
for(const [nibble,variant] of [['0','Legacy NCS'],['7','Legacy NCS'],['c','Legacy Microsoft'],['d','Legacy Microsoft'],['e','Reserved for future use'],['f','Reserved for future use']]){
  const r=inspect(`017f22e2-79b0-7cc3-${nibble}8c4-dc0c0c07398f`);assert.equal(r.variant,variant);assert.equal(r.timestamp,null);
}
for(let v=0;v<16;v++)for(const variant of ['8','9','a','b']){
  const r=inspect(`017f22e2-79b0-${v.toString(16)}cc3-${variant}8c4-dc0c0c07398f`);assert.equal(r.version,v);
  if(![1,6,7].includes(v))assert.equal(r.timestamp,null);
}
assert.equal(inspect('00000000-0000-1000-8000-000000000000').timestamp,'1582-10-15T00:00:00.000Z');
assert.equal(inspect('13813fff-1dd2-11b2-8000-000000000000').timestamp,'1969-12-31T23:59:59.999Z');
assert.equal(inspect('ffffffff-ffff-7fff-bfff-ffffffffffff').timestamp,'+010889-08-02T05:31:50.655Z');
for(const bad of ['',canonical+'x','{'+canonical,canonical+'}',canonical.replace('-',''),'{urn:uuid:'+canonical+'}',canonical.replace('017f','017g'),'<img src=x>', 'x'.repeat(100000)])assert.throws(()=>inspect(bad));
assert.throws(()=>generate({}),/unavailable/);
for(let i=0;i<40;i++){const r=inspect(generate(webcrypto));assert.equal(r.version,4);assert.equal(r.timestamp,null);assert.equal(r.canonical.length,36);}
console.log('UUID tools OK — RFC vectors, variants, special values, pre-epoch rounding, invalid input and native v4 generation.');
