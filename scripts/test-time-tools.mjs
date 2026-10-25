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
console.log('Time tools OK — units, offsets, exact milliseconds, leap days, range and invalid dates.');
