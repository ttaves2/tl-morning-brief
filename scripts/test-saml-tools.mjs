// Checks the SAML decoder. Run: node scripts/test-saml-tools.mjs
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import assert from "node:assert/strict";

globalThis.window = globalThis;
for (const f of ["apim-tools.js", "cert-tools.js", "saml-tools.js"])
  new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, decode, links } = SamlTools;
const fixture = f => readFileSync(new URL(`./fixtures/saml/${f}`, import.meta.url), "utf8");
const NOW = Date.parse("2026-11-20T12:00:00Z");
const has = (r, level, re) => r.findings.some(f => f.level === level && re.test(f.text));
const fact = (r, k) => (r.facts.find(f => f[0] === k) || [])[1];
const b64 = s => Buffer.from(s, "utf8").toString("base64");

// python3-saml's signature-wrapping test, stored upstream as base64: the signature covers a different assertion.
const xsw = await analyze(fixture("python3-saml.signature-wrapping.base64"), NOW);
assert.equal(fact(xsw, "Encoding"), "base64 (HTTP-POST binding)");
assert.equal(fact(xsw, "Status"), "Success");
assert.equal(fact(xsw, "Subject (NameID)"), "ANOTHER_ID · transient");
assert.deepEqual(xsw.findings.map(f => `${f.level} ${f.where}`), ["high Assertion Signature", "warn Assertion Signature", "warn Assertion certificate", "warn Assertion certificate", "info Conditions", "info KeyInfo"]);
assert.ok(has(xsw, "high", /^The signature covers #id-Aa9IWfDxJVIX6GQye, not the assertion it sits in \(ID id-SPOOFED_ASSERTION\)/));
assert.ok(has(xsw, "warn", /^Signed with rsa-sha1 and a sha1 digest/));
assert.ok(has(xsw, "warn", /RSA 1024-bit signing key/));
assert.ok(has(xsw, "info", /^Expired at 2019-12-20 12:20:16Z, 2,527 days ago/));
assert.equal(xsw.certificates.length, 1);

// A Microsoft Entra ID IdP-initiated response (saml2aws's fixture): claims, no InResponseTo, the tenant named.
const entra = await analyze(fixture("saml2aws.entra-idp-initiated.xml"), NOW);
assert.match(fact(entra, "Issuer"), /^https:\/\/sts\.windows\.net\/[0-9a-f-]{36}\/ \(Microsoft Entra ID tenant\)$/);
assert.equal(fact(entra, "In response to"), "none (sent without a request)");
assert.ok(has(entra, "info", /^Sent without a request \(IdP-initiated sign-in\)/));
assert.equal(entra.claims.length, 13);
assert.ok(entra.claims.some(c => c.short === "objectidentifier" && /^http:\/\/schemas\.microsoft\.com\/identity\/claims\/objectidentifier$/.test(c.name)));
assert.ok(entra.claims.some(c => c.short === "Role" && c.values.length >= 1));
assert.equal(fact(entra, "Audience"), "https://signin.aws.amazon.com/saml");

// Microsoft Learn's sample error response.
const err = await analyze(fixture("learn.entra-error-response.xml"), NOW);
assert.equal(fact(err, "Status"), "Requester / RequestUnsupported");
assert.ok(has(err, "warn", /did not sign the user in: Requester \/ RequestUnsupported \(AADSTS75006: /));
assert.equal(err.findings.length, 1, "an error response has no assertion, so nothing else to judge");

// Encodings: form body, URL-encoded, Redirect binding (raw DEFLATE), whitespace, refusals.
const xml = fixture("learn.entra-error-response.xml");
assert.equal((await decode(`SAMLResponse=${encodeURIComponent(b64(xml))}&RelayState=%2Fhome`)).xml, xml);
const redirect = `https://login.microsoftonline.com/tenant/saml2?SAMLRequest=${encodeURIComponent(deflateRawSync(Buffer.from(xml)).toString("base64"))}&SigAlg=x`;
assert.equal((await decode(redirect)).encoding, "base64 of DEFLATE (HTTP-Redirect binding)");
assert.equal((await decode(b64(xml).replace(/(.{76})/g, "$1\n"))).xml, xml, "line-wrapped base64");
assert.equal((await decode(String.fromCharCode(0xFEFF) + xml)).encoding, "XML");
await assert.rejects(analyze(""), /Paste a SAMLResponse/);
await assert.rejects(analyze("not saml at all!"), /neither XML nor base64/);
await assert.rejects(analyze(b64("just text")), /not to SAML XML/);
await assert.rejects(analyze("<samlp:Response><Unclosed></samlp:Response>"), /does not parse: Line 1/);
await assert.rejects(analyze("<samlp:Response>" + "<a/>".repeat(60000) + "</samlp:Response>"), /Keep the decoded message under 200,000 characters/, "review 2026-11-23: no talk of a policy");

// Assertions: built from parts, so every rule can be flipped on its own.
const ASSERT = (o = {}) => `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${o.id || "_a1"}">
  <saml:Issuer>https://idp.example.com</saml:Issuer>${o.sig || ""}
  <saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">ada@example.com</saml:NameID>
    <saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData ${o.irt === false ? "" : 'InResponseTo="_req1"'} NotOnOrAfter="2026-11-20T12:05:00Z" Recipient="${o.recipient || "https://sp.example.com/acs"}"/></saml:SubjectConfirmation>
  </saml:Subject>
  <saml:Conditions NotBefore="${o.from || "2026-11-20T11:55:00Z"}" NotOnOrAfter="${o.until || "2026-11-20T13:00:00Z"}">${o.audience === false ? "" : "<saml:AudienceRestriction><saml:Audience>https://sp.example.com</saml:Audience></saml:AudienceRestriction>"}</saml:Conditions>
  <saml:AuthnStatement AuthnInstant="2026-11-20T11:59:00Z"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement>
  <saml:AttributeStatement><saml:Attribute Name="http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress"><saml:AttributeValue>ada@example.com</saml:AttributeValue></saml:Attribute>
    <saml:Attribute Name="groups"><saml:AttributeValue>a</saml:AttributeValue><saml:AttributeValue>b</saml:AttributeValue></saml:Attribute></saml:AttributeStatement>
</saml:Assertion>`;
const SIG = (uri, alg = "rsa-sha256", digest = "sha256") => `<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#"><ds:SignedInfo>
  <ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#${alg}"/><ds:Reference URI="${uri}"><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#${digest}"/></ds:Reference></ds:SignedInfo></ds:Signature>`;
const RESPONSE = (o = {}) => `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_r1" ${o.irt === false ? "" : 'InResponseTo="_req1"'} Destination="https://sp.example.com/acs">
  <saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">https://idp.example.com</saml:Issuer>${o.rsig || ""}
  <samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${o.body ?? ASSERT({ sig: SIG("#_a1"), ...o })}
</samlp:Response>`;
const run = (x, now = NOW) => analyze(x, now);

const good = await run(RESPONSE());
assert.deepEqual(good.findings, [], "a signed, current, addressed response has nothing to report");
assert.deepEqual(good.claims.map(c => [c.short, c.values.join(",")]), [["emailaddress", "ada@example.com"], ["groups", "a,b"]]);
assert.equal(fact(good, "Assertion signature"), "rsa-sha256, digest sha256");
assert.equal(fact(good, "Sign-in method"), "PasswordProtectedTransport");
assert.ok(has(await run(RESPONSE({ sig: "" })), "high", /^Neither the response nor its assertion is signed/));
assert.deepEqual((await run(RESPONSE({ sig: "", rsig: SIG("#_r1") }))).findings, [], "a signed response covers its assertion");
assert.ok(has(await run(RESPONSE({ sig: SIG("#_a1", "rsa-sha1", "sha1") })), "warn", /rsa-sha1 and a sha1 digest/));
assert.ok(has(await run(RESPONSE({ sig: SIG("#_a1", "rsa-md5", "md5") })), "high", /rsa-md5/));
assert.ok(has(await run(RESPONSE({ sig: SIG("#_other") })), "high", /covers #_other, not the assertion/));
assert.deepEqual((await run(RESPONSE({ sig: SIG("#xpointer(id('_a1'))") }))).findings, [], "the xpointer form names the same element");
assert.deepEqual((await run(RESPONSE({ sig: SIG("") }))).findings, [], "an empty URI is the whole document");
assert.ok(has(await run(RESPONSE({ recipient: "https://evil.example/acs" })), "warn", /is for https:\/\/evil\.example\/acs, but the response is addressed to https:\/\/sp\.example\.com\/acs/));
assert.ok(has(await run(RESPONSE({ audience: false })), "warn", /No audience restriction/));
assert.ok(has(await run(RESPONSE({ irt: false })), "info", /IdP-initiated/));
assert.ok(has(await run(RESPONSE(), Date.parse("2026-11-20T13:00:00Z")), "info", /^Expired at 2026-11-20 13:00:00Z, 1 minutes ago/), "expired at the instant NotOnOrAfter");
assert.ok(has(await run(RESPONSE({ from: "2026-11-21T00:00:00Z", until: "2026-11-22T00:00:00Z" })), "info", /Not valid until/));
assert.ok(has(await run(RESPONSE({ until: "2026-11-27T00:00:00Z" })), "info", /Valid for 6\.5 days/));
const two = await run(RESPONSE({ body: ASSERT({ sig: SIG("#_a1") }) + ASSERT({ id: "_a2" }) }));
assert.ok(has(two, "warn", /2 assertions in one response/));
assert.ok(has(await run(RESPONSE({ body: '<saml:EncryptedAssertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"><xenc:EncryptedData xmlns:xenc="http://www.w3.org/2001/04/xmlenc#"/></saml:EncryptedAssertion>' })), "info", /encrypted for the service provider/));
const xxe = await run(`<?xml version="1.0"?>\n<!DOCTYPE r [\n  <!ENTITY xxe SYSTEM "file:///etc/passwd">\n]>\n${RESPONSE()}`);
assert.ok(has(xxe, "high", /DOCTYPE declaring entities/));
assert.equal(xxe.findings.find(f => /DOCTYPE/.test(f.text)).line, 2);
// A bare assertion, as copied out of a decoded response.
const bare = await run(ASSERT({ sig: SIG("#_a1") }));
assert.equal(bare.kind, "Assertion");
assert.deepEqual(bare.findings, []);
assert.ok(has(await run(ASSERT()), "high", /^The assertion is not signed/));
// An AuthnRequest is described, not judged.
const req = await run('<samlp:AuthnRequest xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_q" IssueInstant="2026-11-20T12:00:00Z" AssertionConsumerServiceURL="https://sp.example.com/acs"><saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">https://sp.example.com</saml:Issuer><samlp:NameIDPolicy Format="urn:oasis:names:tc:SAML:2.0:nameid-format:persistent"/></samlp:AuthnRequest>');
assert.deepEqual([req.kind, fact(req, "Reply to (ACS URL)"), fact(req, "NameID format asked for"), req.findings.length], ["AuthnRequest", "https://sp.example.com/acs", "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent", 0]);

// The page's examples are the fixtures, and the page, hub and redirect are wired.
const page = readFileSync(new URL("../public/saml-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
for (const f of ["apim-tools.js", "cert-tools.js", "saml-tools.js"]) assert.match(page, new RegExp(`${f.replace(".", "\\.")}\\?v=`));
assert.ok(links().every(u => /^https:\/\/(learn\.microsoft\.com|cheatsheetseries\.owasp\.org)\//.test(u)));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="saml-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/saml +\/saml-tools +302$/m);

console.log("SAML OK — POST and Redirect encodings, signatures and wrapping, algorithms, certificates, recipient, audience, validity, IdP-initiated, encrypted, DOCTYPE, bare assertions, requests and refusals.");
