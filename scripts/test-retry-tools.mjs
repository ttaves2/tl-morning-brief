import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const env=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync('public/retry-tools.js','utf8'),env);
const {plan}=env.window.RetryTools;
const sample={retries:3,base:500,cap:8000,timeout:2000,budget:10000,strategy:'exponential',jitter:'full'};
const p=plan(sample);
assert.deepEqual(Array.from(p.rows,r=>r.delayMax),[0,500,1000,2000]);
assert.equal(p.waitMin,0);assert.equal(p.waitMax,3500);assert.equal(p.finishMin,8000);assert.equal(p.finishMax,11500);assert.equal(p.fitCount,3);
assert.equal(plan({...sample,jitter:'none'}).finishMin,11500);
assert.equal(plan({...sample,budget:11500}).fitCount,4,'equal to deadline fits');
assert.equal(plan({...sample,budget:1999}).fitCount,0);
assert.equal(plan({...sample,retries:0}).finishMax,2000);
assert.equal(plan({...sample,strategy:'fixed'}).finishMax,9500);
assert.deepEqual(Array.from(plan({...sample,cap:750}).rows,r=>r.delayMax),[0,500,750,750]);
assert.deepEqual(Array.from(plan({...sample,cap:100}).rows,r=>r.delayMax),[0,100,100,100]);
for(let retries=0;retries<=20;retries++){
  const x=plan({...sample,retries,base:1,cap:86400000,jitter:'none'});
  assert.equal(x.waitMax,2**retries-1,'uncapped geometric sum');
  assert.equal(x.finishMax,x.waitMax+(retries+1)*sample.timeout);
}
for(const [key,value] of [['retries',21],['retries',-1],['base',0],['cap',86400001],['timeout',''],['budget','1e3'],['budget',604800001],['base',1.5],['retries',true],['timeout',Infinity],['jitter','equal'],['strategy','linear']])
  assert.throws(()=>plan({...sample,[key]:value}),undefined,`${key}: ${value}`);
const max=plan({...sample,retries:20,base:86400000,cap:86400000,timeout:86400000});
assert.equal(max.finishMax,41*86400000);assert.ok(Number.isSafeInteger(max.finishMax));
console.log('Retry budget OK — first attempt, geometric sums, caps, fixed delay, jitter bounds, budget edges and invalid inputs.');
