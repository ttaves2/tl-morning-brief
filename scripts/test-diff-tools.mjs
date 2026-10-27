import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const context=vm.createContext({window:{}});
const source=readFileSync(new URL('../public/diff-tools.js',import.meta.url),'utf8');
vm.runInContext(source,context);
const {compare}=context.window.DiffTools;
assert.equal(compare('','').identical,true);
assert.equal(compare('a\r\nb\r','a\nb\n').identical,true);
assert.equal(compare('café 👋','café 👋').identical,true);
assert.equal(compare('a','A').identical,false);
assert.equal(compare('a ','a').identical,false);
assert.equal(compare('\tx','    x').identical,false);
const ending=compare('a','a\n');
assert.equal(ending.added,0);
assert.equal(ending.removed,0);
assert.equal(ending.identical,false);
assert.equal(ending.afterNewline,true);
assert.equal(compare('','\n').added,1,'one blank line differs from no text');
assert.equal(compare('a\n\n','a\n').removed,1,'trailing blank lines are retained');
assert.equal(compare('a\nb\na','a\na').removed,1,'duplicate lines are aligned');
assert.throws(()=>compare('x'.repeat(100001),''),/100,000/);
assert.throws(()=>compare('',Array(2001).fill('x').join('\n')),/2,000/);
assert.equal(compare('x'.repeat(100000),'').removed,1);
const large=Array.from({length:2000},(_,i)=>String(i)).join('\n');
assert.equal(compare(large,large).rows.length,2000);
assert.equal(compare(Array(2000).fill('x').join('\n'),Array(2000).fill('y').join('\n')).rows.length,4000);

// Independently brute-force the optimal common-subsequence length on small sequences.
// Reconstruct both inputs from every result; a plausible-looking diff must not lose lines.
function lcs(a,b){
  if(!a.length||!b.length)return 0;
  return a[0]===b[0]?1+lcs(a.slice(1),b.slice(1)):Math.max(lcs(a.slice(1),b),lcs(a,b.slice(1)));
}
const cases=[[]];
for(let size=1;size<=3;size++){
  for(const prefix of cases.filter(x=>x.length===size-1))for(const value of ['a','b',''])cases.push([...prefix,value]);
}
for(const a of cases)for(const b of cases){
  const result=compare(a.length?a.join('\n')+'\n':'',b.length?b.join('\n')+'\n':'');
  assert.deepEqual(Array.from(result.rows.filter(r=>r.kind!=='added'),r=>r.text),a);
  assert.deepEqual(Array.from(result.rows.filter(r=>r.kind!=='removed'),r=>r.text),b);
  assert.equal(result.added+result.removed,a.length+b.length-2*lcs(a,b));
  assert.deepEqual(Array.from(result.rows.filter(r=>r.before!==null),r=>r.before),a.map((_,i)=>i+1));
  assert.deepEqual(Array.from(result.rows.filter(r=>r.after!==null),r=>r.after),b.map((_,i)=>i+1));
}

// Exercise the actual page: edits must remove stale results, and pasted markup is text.
function node(){return {value:'',textContent:'',hidden:false,dataset:{},children:[],
  addEventListener(name,fn){this[name]=fn;},append(child){this.children.push(child);},
  replaceChildren(...items){this.children=items;},focus(){this.focused=true;}};}
const ids=['diffbefore','diffafter','diffstatus','diffending','diffresult','diffrows','diffcompare','diffswap','diffexample','diffclear'];
const elements=Object.fromEntries(ids.map(id=>[id,node()]));
const page=vm.createContext({DiffTools:context.window.DiffTools,document:{
  getElementById:id=>elements[id],createElement:()=>node()
}});
const html=readFileSync(new URL('../public/diff-tools.html',import.meta.url),'utf8');
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],page);
elements.diffexample.onclick();
assert.match(elements.diffstatus.textContent,/2 added · 1 removed · 2 unchanged/);
elements.diffswap.onclick();
assert.match(elements.diffstatus.textContent,/1 added · 2 removed/);
elements.diffbefore.value='a';elements.diffafter.value='a\n';elements.diffcompare.onclick();
assert.match(elements.diffstatus.textContent,/Final newline added/);
elements.diffafter.value='<img src=x onerror=alert(1)>';
elements.diffafter.input();
assert.equal(elements.diffresult.hidden,true);
assert.equal(elements.diffrows.children.length,0);
elements.diffcompare.onclick();
const addedRow=elements.diffrows.children.find(r=>r.dataset.kind==='added');
assert.equal(addedRow.children[3].textContent,'<img src=x onerror=alert(1)>');
assert.equal(addedRow.children[3].children.length,0);
elements.diffafter.value='x'.repeat(100001);elements.diffcompare.onclick();
assert.equal(elements.diffstatus.dataset.error,'true');
assert.equal(elements.diffafter.value.length,100001,'oversized text remains intact');
assert.equal(elements.diffresult.hidden,true);
elements.diffclear.onclick();
assert.equal(elements.diffbefore.value,'');assert.equal(elements.diffafter.value,'');
assert.equal(elements.diffbefore.focused,true);
console.log('Text compare OK — exhaustive small diffs, duplicate/blank lines, bounds, final newline, page invalidation and inert markup.');
