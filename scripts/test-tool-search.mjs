import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../public/tools.html',import.meta.url),'utf8');
const cards=[...html.matchAll(/<article\b([^>]*)>([\s\S]*?)<\/article>/g)].map(([,attrs,body])=>({
  textContent:body.replace(/<[^>]*>/g,' '),dataset:{keywords:/data-keywords="([^"]*)"/.exec(attrs)?.[1]},hidden:false,
  href:/href="([^"]*)"/.exec(body)?.[1]
}));
const elements=Object.fromEntries(['toolquery','toolreset','toolcount','toolnone','toolsearch'].map(id=>[id,{
  value:'',textContent:'',hidden:true,disabled:false,addEventListener(event,handler){this[event]=handler;},focus(){this.focused=true;}
}]));
vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{document:{getElementById:id=>elements[id],querySelectorAll:()=>cards}});
const search=q=>{elements.toolquery.value=q;elements.toolquery.input();return cards.filter(c=>!c.hidden).map(c=>c.href);};
assert.equal(cards.length,29);
assert.equal(elements.toolsearch.hidden,false);
assert.equal(elements.toolreset.disabled,true);
assert.deepEqual(search('  PeM  '),['cert-tools.html']);
assert.deepEqual(search('sha256'),['hash-tools.html']);
assert.deepEqual(search('csproj'),['project-tools.html']);
assert.deepEqual(search('azure pem'),['cert-tools.html'],'all search words must match the same card');
assert.deepEqual(search('azure certificate'),['sql-tools.html','cert-tools.html']);
assert.deepEqual(search('global.json'),['project-tools.html']);
assert.deepEqual(search('security'),['hardening.html','header-tools.html']);
assert.deepEqual(search('<img>.*'),[],'query text is literal, never interpreted as regex or markup');
assert.equal(elements.toolnone.hidden,false);
assert.equal(elements.toolcount.textContent,'0 of 29 tools');
elements.toolreset.onclick();
assert.equal(cards.filter(c=>!c.hidden).length,29);
assert.equal(elements.toolnone.hidden,true);
assert.equal(elements.toolquery.focused,true);
assert.equal(search(' \t ').length,29);
assert.deepEqual(search('typescript dto'),['type-tools.html']);
assert.deepEqual(search('guid'),['uuid-tools.html']);
assert.deepEqual(search('semver caret'),['version-tools.html']);
assert.deepEqual(search('connection string'),['redact-tools.html','sql-tools.html']);
assert.deepEqual(search('scrub api key'),['redact-tools.html']);
assert.deepEqual(search('appsettings encrypt'),['sql-tools.html']);
assert.deepEqual(search('nvd severity'),['cvss-tools.html']);
assert.deepEqual(search('CVSS'),['cvss-tools.html']);
assert.deepEqual(search('trojan source'),['hidden-tools.html']);
assert.deepEqual(search('zero-width'),['hidden-tools.html']);
assert.deepEqual(search('front door waf'),['waf-tools.html']);
assert.deepEqual(search('socketaddr'),['waf-tools.html']);
assert.deepEqual(search('pull_request_target'),['actions-tools.html']);
assert.deepEqual(search('appsettings.json'),['appsettings-tools.html']);
assert.deepEqual(search('claude_desktop_config'),['mcp-tools.html']);
assert.deepEqual(search('dockerfile'),['docker-tools.html']);
assert.deepEqual(search('environment variables'),['appsettings-tools.html']);
assert.deepEqual(search('github actions'),['actions-tools.html','hardening.html']);
assert.deepEqual(search('apim cors'),['apim-tools.html']);
assert.deepEqual(search('validate-jwt'),['apim-tools.html']);
console.log('Tool search OK — actual hub cards, aliases, multiword intersection, literal input, empty state and reset.');

assert.deepEqual(search("rfc6901"),["pointer-tools.html"]);

assert.deepEqual(search("backoff jitter"),["retry-tools.html"]);
