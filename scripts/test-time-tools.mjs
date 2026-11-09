import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context = {window:{}};
vm.runInNewContext(readFileSync('public/time-tools.js', 'utf8'), context);
const convert = context.window.TimeTools.convert;
assert.equal(convert('0', 'seconds').iso, '1970-01-01T00:00:00.000Z');
assert.equal(convert('1735689600', 'seconds').iso, '2025-01-01T00:00:00.000Z');
assert.equal(convert('1735689600000', 'milliseconds').iso, '2025-01-01T00:00:00.000Z');
assert.equal(convert('-0.001', 'seconds').milliseconds, '-1');
assert.equal(convert('2025-01-01T05:30:00+05:30', 'iso').seconds, '1735689600');
assert.equal(convert('2024-12-31T19:00:00-05:00', 'iso').iso, '2025-01-01T00:00:00.000Z');
assert.equal(convert('2024-02-29T12:00:00.1Z', 'iso').iso, '2024-02-29T12:00:00.100Z');
assert.equal(convert('0001-01-01T00:00:00Z', 'iso').milliseconds, '-62135596800000');
assert.equal(convert('9999-12-31T23:59:59.999Z', 'iso').seconds, '253402300799.999');
for (const ms of ['-62135596800000', '-1001', '-999', '0', '1', '1001', '1735689600123', '253402300799999']) {
  const value = convert(ms, 'milliseconds');
  assert.equal(convert(value.seconds, 'seconds').milliseconds, ms);
  assert.equal(convert(value.iso, 'iso').milliseconds, ms);
}
for (const bad of ['2025-02-29T00:00:00Z', '2024-02-30T00:00:00Z', '2025-01-01T24:00:00Z',
  '2025-01-01T00:00:60Z', '2025-01-01T00:00:00', '2025-01-01', '2025-01-01T00:00:00+24:00',
  '2025-01-01T00:00:00+01:60', '0000-01-01T00:00:00Z']) assert.throws(() => convert(bad, 'iso'));
for (const bad of ['', '1e3', 'Infinity', '1.0001', '253402300800']) assert.throws(() => convert(bad, 'seconds'));
for (const bad of ['1.5', '253402300800000', '-62135596800001']) assert.throws(() => convert(bad, 'milliseconds'));
const difference=context.window.TimeTools.difference;
assert.equal(difference('1.001','seconds','2000','milliseconds').milliseconds,'999');
assert.equal(difference('1.001','seconds','2000','milliseconds').seconds,'0.999');
assert.equal(difference('1000','milliseconds','-0.001','seconds').seconds,'-1.001');
assert.equal(difference('1000','milliseconds','-0.001','seconds').duration,'-(0d 0h 0m 1.001s)');
assert.equal(difference('0','seconds','0','milliseconds').order,'same');
assert.equal(difference('2026-11-01T01:30:00-05:00','iso','2026-11-01T01:30:00-06:00','iso').milliseconds,'3600000');
assert.equal(difference('2026-03-08T01:30:00-06:00','iso','2026-03-08T03:30:00-05:00','iso').milliseconds,'3600000');
assert.equal(difference('2026-01-01T00:00:00Z','iso','2025-12-31T19:00:00-05:00','iso').order,'same');
const widest=difference('0001-01-01T00:00:00Z','iso','9999-12-31T23:59:59.999Z','iso');
assert.equal(widest.milliseconds,String(253402300799999n+62135596800000n));
assert.equal(widest.duration,'3652058d 23h 59m 59.999s');
for(const start of ['-62135596800000','-1001','0','1001','253402300799999'])for(const end of ['-1','0','1','86400001']){
  const r=difference(start,'milliseconds',end,'milliseconds'),expected=BigInt(end)-BigInt(start);
  assert.equal(r.milliseconds,String(expected));
  assert.equal(r.order,expected===0n?'same':expected<0n?'earlier':'later');
  assert.equal(difference(end,'milliseconds',start,'milliseconds').milliseconds,String(-expected));
}
assert.throws(()=>difference('2026-02-30T00:00:00Z','iso','0','seconds'));
console.log('Time tools OK — units, offsets, exact milliseconds, leap days, range and invalid dates.');
