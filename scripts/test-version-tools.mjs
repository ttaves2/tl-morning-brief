import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const context={};vm.runInNewContext(readFileSync('public/version-tools.js','utf8'),context);
const {check,LIMIT}=context.VersionTools;
const allowed=(kind,range,versions)=>[...check(kind,range,versions.join('\n')).rows].filter(r=>r.match).map(r=>r.input);

// Every expected value below was produced by node-semver 7.8.4 (npm's own copy).
const probe=['1.2.3-beta.4','1.2.4-beta.1','2.0.0-0','2.3.9','1.3.0','0.2.9','0.0.4'];
for(const [range,normal,ok] of [
  ['^1.2.3','>=1.2.3 <2.0.0-0',['1.3.0']],
  ['^0.2.3','>=0.2.3 <0.3.0-0',['0.2.9']],
  ['^0.0.3','>=0.0.3 <0.0.4-0',[]],
  ['~1.2','>=1.2.0 <1.3.0-0',[]],
  ['1.x || >=2.5.0','>=1.0.0 <2.0.0-0 || >=2.5.0',['1.3.0']],
  ['1.2.3 - 2.3','>=1.2.3 <2.4.0-0',['2.3.9','1.3.0']],
  ['>1.2','>=1.3.0',['2.3.9','1.3.0']],
  ['<=1.2','<1.3.0-0',['0.2.9','0.0.4']],
  ['^1.2.3-beta.2','>=1.2.3-beta.2 <2.0.0-0',['1.2.3-beta.4','1.3.0']],
  ['*','*',['2.3.9','1.3.0','0.2.9','0.0.4']],
  ['>*','<0.0.0-0',[]],
  ['1.2.3 ||','*',['2.3.9','1.3.0','0.2.9','0.0.4']],
  ['>=1.0.0 * <2','>=1.0.0 <2.0.0-0',['1.3.0']],
  ['>=1.0.0 <2.0.0 || 3.x','>=1.0.0 <2.0.0 || >=3.0.0 <4.0.0-0',['1.3.0']],
]){
  assert.equal(check('npm',range).normalized,normal,range);
  assert.deepEqual(allowed('npm',range,probe),ok,range);
}
for(const bad of ['latest','1.2.3.4','>=9007199254740992.0.0','^1.2.3 <'])assert.throws(()=>check('npm',bad),{name:'Error'},bad);
let r=check('npm','^1.2.3','1.5.0-beta.1\nv1.4.0\n1.2\nnot-a-version');
assert.equal(r.rows[0].note,'Inside the bounds, but npm skips prereleases the range does not name.');
assert.deepEqual([r.rows[1].match,r.rows[1].version],[true,'1.4.0']);
assert.equal(r.rows[2].valid,false,'npm needs all three numbers');
assert.equal(r.rows[3].note.startsWith('Not a version npm accepts'),true);
assert.equal(check('npm','^1.2.3').meaning[0],'1.2.3 or later and below 2.0.0, excluding its prereleases. Prereleases never match.');
assert.equal(check('npm','^1.2.3-beta.2').meaning[0].endsWith('Prereleases of 1.2.3 can match; other prereleases never do.'),true);
assert.equal(check('npm','* >=1.0.0').meaning[0],'1.0.0 or later. Prereleases never match.','a star beside a bound adds nothing');
assert.equal(check('npm','>*').meaning[0],'Nothing: no version can match. Prereleases never match.');
assert.equal(check('npm','1.x || 3.x').meaning.length,2);

// Every expected value below was produced by NuGet.Versioning in the .NET 10 SDK (10.0.202).
for(const [range,normal,versions,ok] of [
  ['1.0','[1.0.0, )',['0.9','1.0','2.0.0'],['1.0','2.0.0']],
  ['[1.0,2.0)','[1.0.0, 2.0.0)',['1.5','2.0.0-beta','2.0.0'],['1.5','2.0.0-beta']],
  ['(1.0,)','(1.0.0, )',['1.0.0','1.0.1'],['1.0.1']],
  ['(,1.0]','(, 1.0.0]',['0.9','1.0','1.0.1'],['0.9','1.0']],
  ['[1.0]','[1.0.0, 1.0.0]',['1.0.0.0','1.0.0.1'],['1.0.0.0']],
  ['[1.0-ALPHA]','[1.0.0-ALPHA, 1.0.0-ALPHA]',['1.0-alpha'],['1.0-alpha']],
  ['1.0.0-rc.10','[1.0.0-rc.10, )',['1.0.0-rc.9','1.0.0-rc.11'],['1.0.0-rc.11']],
  ['[1.0.0-1, 1.0.0-a]','[1.0.0-1, 1.0.0-a]',['1.0.0-10','1.0.0-b'],['1.0.0-10']],
  [' [1.0 , 2.0 ] ','[1.0.0, 2.0.0]',['01.2'],['01.2']],
  ['[ ,]','(, )',['0.0.1-a'],['0.0.1-a']],
  ['1.0.0+meta','[1.0.0, )',['1.0.0+x'],['1.0.0+x']],
]){
  assert.equal(check('nuget',range).normalized,normal,range);
  assert.deepEqual(allowed('nuget',range,versions),ok,range);
}
for(const bad of ['','(1.0)','[1.0,1.0)','[2.0,1.0]','[,]','(,)','[1.0,2.0','[1.0,2.0,3.0]','1.0.0-01','v1.0','>=1.0','2147483648','1.0-a_b','1 .0'])
  assert.throws(()=>check('nuget',bad),{name:'Error'},JSON.stringify(bad));
assert.throws(()=>check('nuget','1.*'),/Floating versions/);
r=check('nuget','[1.0,2.0)','2.0.0-beta\n1.2.3.4.5\n1.0.0.0');
assert.equal(r.rows[0].note,'In range, but restore skips it unless your graph asks for a prerelease.');
assert.equal(r.rows[1].valid,false);
assert.equal(r.rows[2].version,'1.0.0');
assert.equal(r.picks,'Restore picks the lowest version in range that your package sources have.');
assert.equal(check('nuget','[1.0,2.0-0)','1.5.0-beta').rows[0].note,'','a prerelease bound opts the range in');
assert.match(check('nuget','6.1').meaning[0],/^6\.1\.0 or later\. A bare version is a minimum, not a pin: use \[6\.1\.0\] to pin it\.$/);
assert.equal(check('nuget','[6.1.0]').picks,'Restore uses exactly this version.');

assert.throws(()=>check('npm','^1.0.0','1.0.0\n'.repeat(LIMIT)),/under 4000 characters/);
assert.throws(()=>check('maven','1.0'),/Choose npm or NuGet/);
console.log('Version ranges OK — npm (node-semver 7.8.4) and NuGet (.NET 10 SDK) ranges, prerelease rules, validity and limits.');
