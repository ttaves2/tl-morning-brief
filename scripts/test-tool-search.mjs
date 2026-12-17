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
// Groups: each <section> and the cards inside it, so the page can hide a group whose cards all fail the search.
const sections=[...html.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)].map(([,body])=>{
  const hrefs=[...body.matchAll(/<article\b[\s\S]*?href="([^"]*)"/g)].map(m=>m[1]);
  return {hidden:false,heading:/<h2[^>]*>([^<]*)<\/h2>/.exec(body)?.[1],querySelectorAll:()=>cards.filter(c=>hrefs.includes(c.href))};
});
vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{document:{getElementById:id=>elements[id],
  querySelectorAll:sel=>sel==='#toolcards section'?sections:cards}});
const search=q=>{elements.toolquery.value=q;elements.toolquery.input();return cards.filter(c=>!c.hidden).map(c=>c.href);};
assert.equal(cards.length,63);
// Every card is in exactly one group, and a search hides groups left empty.
assert.deepEqual(sections.map(g=>g.heading),['Review for security','Azure and .NET','Everyday formats']);
assert.equal(sections.reduce((n,g)=>n+g.querySelectorAll().length,0),cards.length);
assert.equal(new Set(sections.flatMap(g=>g.querySelectorAll())).size,cards.length);
assert.equal(elements.toolsearch.hidden,false);
assert.equal(elements.toolreset.disabled,true);
assert.deepEqual(search('  PeM  '),['cert-tools.html']);
assert.deepEqual(search('sha256'),['pip-tools.html','hash-tools.html']);
assert.deepEqual(search('csproj'),['restore-tools.html','isolated-tools.html','project-tools.html']);
assert.deepEqual(search('retirement'),['aoai-tools.html','project-tools.html']);
assert.deepEqual(sections.map(g=>g.hidden),[true,false,true],'only the Azure and .NET group has a match');
assert.deepEqual(search('azure pem'),['cert-tools.html'],'all search words must match the same card');
assert.deepEqual(search('azure certificate'),['cert-tools.html','sql-tools.html']);
assert.deepEqual(search('global.json'),['sdk-tools.html','project-tools.html']);
assert.deepEqual(search('security'),['ngssr-tools.html','dependabot-tools.html','node-tools.html','angular-tools.html','hardening.html','header-tools.html','funcsec-tools.html','openapi-tools.html','storage-tools.html']);
assert.deepEqual(search('<img>.*'),[],'query text is literal, never interpreted as regex or markup');
assert.equal(elements.toolnone.hidden,false);
assert.equal(elements.toolcount.textContent,'0 of 63 tools');
elements.toolreset.onclick();
assert.deepEqual(sections.map(g=>g.hidden),[false,false,false]);
assert.equal(cards.filter(c=>!c.hidden).length,63);
assert.equal(elements.toolnone.hidden,true);
assert.equal(elements.toolquery.focused,true);
assert.equal(search(' \t ').length,63);
assert.deepEqual(search('typescript dto'),['type-tools.html']);
assert.deepEqual(search('guid'),['uuid-tools.html']);
assert.deepEqual(search('semver caret'),['version-tools.html']);
assert.deepEqual(search('connection string'),['webconfig-tools.html','redact-tools.html','sql-tools.html']);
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
assert.deepEqual(search('dockerfile'),['node-tools.html','docker-tools.html']);
assert.deepEqual(search('bypasssecuritytrust'),['angular-tools.html']);
assert.deepEqual(search('rollforward'),['sdk-tools.html']);
assert.deepEqual(search('functiontimeout'),['hostjson-tools.html']);
assert.deepEqual(search('nu1903'),['restore-tools.html','audit-tools.html']);
assert.deepEqual(search('tool poisoning'),['tooldefs-tools.html']);
assert.deepEqual(search('angular.json'),['ngssr-tools.html','ngjson-tools.html']);
assert.deepEqual(search('dead-letter'),['servicebus-tools.html']);
assert.deepEqual(search('bypasspermissions'),['agent-tools.html']);
assert.deepEqual(search('list-runtimes'),['runtime-tools.html']);
assert.deepEqual(search('eresolve'),['ngversion-tools.html']);
assert.deepEqual(search('dependabot.yml'),['dependabot-tools.html']);
assert.deepEqual(search('dependency confusion'),['pip-tools.html','nuget-tools.html']);
assert.deepEqual(search('swagger'),['aspnet-tools.html','openapi-tools.html']);
assert.deepEqual(search('downleveliteration'),['tsconfig-tools.html']);
assert.deepEqual(search('passwordauthentication'),['sshd-tools.html']);
assert.deepEqual(search('allowscripts'),['lockfile-tools.html']);
assert.deepEqual(search('nugetauditmode'),['restore-tools.html']);
assert.deepEqual(search('iasynccollector'),['isolated-tools.html']);
assert.deepEqual(search('resource_metadata'),['mcpauth-tools.html']);
assert.deepEqual(search('trustproxyheaders'),['ngssr-tools.html']);
assert.deepEqual(search('useforwardedheaders'),['aspnet-tools.html']);
assert.deepEqual(search('ftpsstate'),['funcsec-tools.html']);
assert.deepEqual(search('nvmrc'),['node-tools.html']);
assert.deepEqual(search('redirect uri'),['entra-tools.html']);
assert.deepEqual(search('machinekey'),['webconfig-tools.html']);
assert.deepEqual(search('vmimage'),['pipelines-tools.html']);
assert.deepEqual(search('samlresponse'),['saml-tools.html']);
assert.deepEqual(search('saml'),['saml-tools.html']);
assert.deepEqual(search('structured outputs'),['schema-tools.html']);
assert.deepEqual(search('additionalproperties'),['schema-tools.html']);
assert.deepEqual(search('ngif'),['ngdep-tools.html']);
assert.deepEqual(search('getcurrentnavigation'),['ngdep-tools.html']);
assert.deepEqual(search('requirements.txt'),['pip-tools.html']);
assert.deepEqual(search('extra-index-url'),['pip-tools.html']);
assert.deepEqual(search('allowsharedkeyaccess'),['storage-tools.html']);
assert.deepEqual(search('allowblobpublicaccess'),['storage-tools.html']);
assert.deepEqual(search('azure devops'),['pipelines-tools.html']);
assert.deepEqual(search('customerrors'),['webconfig-tools.html']);
assert.deepEqual(search('graph permission'),['entra-tools.html']);
assert.deepEqual(search('versionupgradeoption'),['aoai-tools.html']);
assert.deepEqual(search('environment variables'),['appsettings-tools.html']);
assert.deepEqual(search('github actions'),['actions-tools.html','hardening.html']);
assert.deepEqual(search('apim cors'),['apim-tools.html']);
assert.deepEqual(search('validate-jwt'),['apim-tools.html']);
assert.deepEqual(search('withcredentials'),['cors-tools.html']);
assert.deepEqual(search('redos'),['regex-tools.html']);
console.log('Tool search OK — actual hub cards, aliases, multiword intersection, literal input, empty state and reset.');

assert.deepEqual(search("rfc6901"),["pointer-tools.html"]);

assert.deepEqual(search("backoff jitter"),["retry-tools.html"]);
