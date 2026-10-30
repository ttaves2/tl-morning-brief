import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync('public/tips.js', 'utf8'), context);
const { select } = context.window.Tips;
const tips = [
  { date: '2026-10-26', category: 'dotnet', title: 'Clock', body: 'Inject time', code: 'Assert.True(a[0]);', source: 'Microsoft Learn' },
  { date: '2026-10-28', category: 'azure', title: 'Headers', body: 'Forwarded address', source: 'Microsoft Learn' },
  { date: '2026-10-27', category: 'angular', title: 'Cleanup', body: 'DestroyRef', source: 'Angular docs' }
];
const dates = options => Array.from(select(tips, options), t => t.date);
assert.deepEqual(dates(), ['2026-10-28', '2026-10-27', '2026-10-26']);
assert.deepEqual(dates({ query: '  ASSERT.TRUE(A[0])  ' }), ['2026-10-26']);
assert.deepEqual(dates({ query: 'learn', category: 'azure' }), ['2026-10-28']);
assert.deepEqual(dates({ query: 'DestroyRef', category: 'azure' }), []);
assert.deepEqual(dates({ query: '.NET' }), ['2026-10-26']);
assert.deepEqual(dates({ query: '.*' }), []);
assert.deepEqual(dates({ query: '<img src=x>' }), []);
assert.deepEqual(dates({ query: 'headers' }), ['2026-10-28']);
assert.deepEqual(dates({ category: 'security' }), []);
assert.equal(tips[0].date, '2026-10-26', 'source order unchanged');
assert.equal(select([]).length, 0);
console.log('Tips OK — newest first, code/title/body/source/category search, literal queries and category intersection.');
