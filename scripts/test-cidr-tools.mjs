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
const {split,covering}=context.CidrTools;
const children=split('10.20.0.80/24','26');
assert.equal(children.network,'10.20.0.0/24');assert.equal(children.count,4);assert.equal(children.remaining,0);
assert.deepEqual(Array.from(children.rows,r=>r.cidr),['10.20.0.0/26','10.20.0.64/26','10.20.0.128/26','10.20.0.192/26']);
for(let p=0;p<=32;p++)for(let child=p;child<=Math.min(p+7,32);child++){
  const r=split('255.255.255.255/'+p,child),base=calculate(r.network);
  assert.equal(r.count,2**(child-p));assert.equal(r.rows.length,r.count);
  assert.equal(r.rows[0].first,base.first);assert.equal(r.rows.at(-1).last,base.last);
  assert.equal(r.rows.reduce((a,row)=>a+row.total,0),base.total);
  for(let i=1;i<r.rows.length;i++)assert.equal(integer(r.rows[i].first),integer(r.rows[i-1].last)+1n,'subnets partition without gaps or overlaps');
}
const huge=split('0.0.0.0/0',32);assert.equal(huge.count,4294967296);assert.equal(huge.rows.length,256);
assert.equal(huge.remaining,4294967040);assert.equal(huge.rows.at(-1).cidr,'0.0.0.255/32');
assert.equal(split('255.255.255.255/32',32).rows[0].last,'255.255.255.255');
for(const p of ['',-1,33,'01','26.5','/26',23])assert.throws(()=>split('10.0.0.0/24',p));
const covered=covering('10.20.0.60','10.20.0.130');
assert.equal(covered.cidr,'10.20.0.0/24');assert.equal(covered.requested,71);assert.equal(covered.extra,185);
assert.deepEqual(Array.from(covered.exact), ['10.20.0.60/30', '10.20.0.64/26', '10.20.0.128/31', '10.20.0.130/32']);
// Independent oracle: bisect the whole address space and keep every fully included parent.
function checkExact(first, last) {
  const expected = [];
  const lo = integer(first), hi = integer(last);
  function visit(start, size, prefix) {
    const end = start + size - 1n;
    if (start > hi || end < lo) return;
    if (lo <= start && end <= hi) {
      expected.push([start, prefix]);
      return;
    }
    visit(start, size / 2n, prefix + 1);
    visit(start + size / 2n, size / 2n, prefix + 1);
  }
  visit(0n, 2n ** 32n, 0);
  const actual = covering(first, last).exact;
  assert.deepEqual(Array.from(actual, cidr => {
    const [ip, prefix] = cidr.split('/');
    return [integer(ip), Number(prefix)];
  }), expected);
}
for (let lo = 0; lo < 32; lo++) {
  for (let hi = lo; hi < 32; hi++) checkExact('192.0.2.' + lo, '192.0.2.' + hi);
}
for (const [lo, hi] of [
  ['0.0.0.0', '255.255.255.255'], ['0.0.0.1', '255.255.255.254'],
  ['127.255.255.255', '128.0.0.0'], ['255.255.255.255', '255.255.255.255']
]) checkExact(lo, hi);
assert.equal(covering('0.0.0.0','255.255.255.255').cidr,'0.0.0.0/0');
assert.equal(covering('255.255.255.255','255.255.255.255').cidr,'255.255.255.255/32');
for(const [a,b] of [['0.0.0.1','0.0.0.2'],['127.255.255.255','128.0.0.0'],['192.0.2.0','192.0.2.255'],['255.255.255.254','255.255.255.255']]){
  const r=covering(a,b),xor=integer(a)^integer(b),expected=xor===0n?32:32-xor.toString(2).length;
  assert.equal(r.prefix,expected);assert.ok(integer(r.first)<=integer(a));assert.ok(integer(r.last)>=integer(b));
}
assert.throws(()=>covering('10.0.0.2','10.0.0.1'),/first address/);
assert.throws(()=>covering('::1','10.0.0.1'));
console.log('CIDR tools OK — all 33 prefixes against a BigInt oracle, unsigned boundaries, membership and strict input.');
