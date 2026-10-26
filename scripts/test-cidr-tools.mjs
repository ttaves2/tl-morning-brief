import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context={};vm.runInNewContext(readFileSync('public/cidr-tools.js','utf8'),context);
const calculate=context.CidrTools.calculate;
const example=calculate('10.20.30.40/24','10.20.30.255');
assert.equal(example.cidr,'10.20.30.0/24');assert.equal(example.mask,'255.255.255.0');
assert.equal(example.wildcard,'0.0.0.255');assert.equal(example.total,256);assert.equal(example.contains,true);
assert.equal(calculate('10.20.30.40/24','10.20.31.0').contains,false);
assert.equal(calculate('10.20.30.40/24','10.20.29.255').contains,false);
assert.equal(calculate('192.0.2.3/31').cidr,'192.0.2.2/31');
assert.equal(calculate('255.255.255.255/32').last,'255.255.255.255');
assert.equal(calculate('255.255.255.255/0').total,4294967296);
assert.equal(calculate('1.2.3.4/0').mask,'0.0.0.0');
const integer=ip=>ip.split('.').reduce((a,p)=>a*256n+BigInt(p),0n);
for(let bits=0;bits<=32;bits++)for(const ip of ['0.0.0.0','1.2.3.4','127.255.255.255','192.168.17.99','255.255.255.255']){
  const r=calculate(ip+'/'+bits,ip),mask=(0xffffffffn << BigInt(32-bits)) & 0xffffffffn;
  const first=integer(ip)&mask,last=first|(~mask&0xffffffffn);
  assert.equal(integer(r.first),first);assert.equal(integer(r.last),last);
  assert.equal(integer(r.mask),mask);assert.equal(BigInt(r.total),last-first+1n);
  assert.equal(r.contains,true);assert.equal(calculate(r.cidr).normalized,false);
}
for(const input of ['','10.0.0.1','10.0.0.1/33','10.0.0.1/-1','10.0.0.1/01','10.0.0.1/1.5','10.0.0.1/24/1','::1/32','010.0.0.1/8','256.0.0.1/24','10.0.1/24','0x10.0.0.1/8','10.0.0.1 /24'])assert.throws(()=>calculate(input));
assert.throws(()=>calculate('10.0.0.1/24','10.0.0.999'),/Address to check/);
assert.equal(calculate(' 192.0.2.0/24 ',' ').contains,null);
console.log('CIDR tools OK — all 33 prefixes against a BigInt oracle, unsigned boundaries, membership and strict input.');
