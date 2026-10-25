import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';

const context = {window: {}, atob, TextDecoder};
vm.runInNewContext(readFileSync('public/jwt-tools.js', 'utf8'), context);
const {decode, relative, times, warnings, meaning} = context.window.JwtTools;

const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const sign = (header, payload, secret = 's3cret') => {
  const body = `${b64(header)}.${b64(payload)}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
};
// Values cross the vm realm, so compare by JSON rather than deepStrictEqual.
const same = (a, b, msg) => assert.equal(JSON.stringify(a), JSON.stringify(b), msg);
const NOW = 1_800_000_000; // a fixed instant, so the boundary cases below never drift

// --- decoding -------------------------------------------------------------------
const header = {alg: 'HS256', typ: 'JWT', kid: 'k1'};
const payload = {iss: 'https://login.microsoftonline.com/t/v2.0', sub: 'abc', aud: 'api://orders',
  exp: NOW + 3600, nbf: NOW - 10, iat: NOW - 10, name: 'Zoë ✓ 日本', roles: ['Orders.Read']};
const token = sign(header, payload);
const d = decode(token);
same(d.header, header);
same(d.payload, payload, 'UTF-8 in the payload must survive base64url');
assert.equal(d.signatureBytes, 32, 'HS256 signatures are 32 bytes');
assert.equal(d.alg, 'HS256');
assert.equal(d.payloadText, JSON.stringify(payload), 'the exact payload text is kept for formatting');

for (const wrapped of [`Bearer ${token}`, `bearer ${token}`, `Authorization: Bearer ${token}`,
  `"${token}"`, `'${token}',`, `\n  ${token}  \n`])
  same(decode(wrapped).payload, payload, `must accept ${JSON.stringify(wrapped.slice(0, 24))}…`);

// Every base64url padding case: payload lengths that leave 0, 2 and 3 characters over.
for (const text of ['{"a":1}', '{"ab":1}', '{"abc":1}', '{"abcd":1}'])
  assert.equal(decode(`${b64(header)}.${b64(text)}.sig`).payloadText, text);

// An unsigned token has an empty third part and must still decode.
assert.equal(decode(`${b64({alg: 'none'})}.${b64({sub: 'x'})}.`).signatureBytes, 0);

// --- rejections, each with a reason the reader can act on ----------------------------
const rejects = (input, pattern) => assert.throws(() => decode(input), {message: pattern}, `expected ${pattern} for ${JSON.stringify(input).slice(0, 40)}`);
rejects('', /Paste a token/);
rejects('a.b', /three dot-separated parts; this has 2/);
rejects('a.b.c.d.e', /encrypted token \(JWE\)/);
rejects(`${b64(header)}.${b64(payload)}.sig here`, /no spaces or line breaks/);
rejects(`${b64(header)}.${b64(payload)}.si+g`, /signature contains characters/);
rejects(`not+base64.${b64(payload)}.sig`, /header contains characters/);
rejects(`${b64(header)}.${b64('[1,2]')}.sig`, /payload must be a JSON object/);
rejects(`${b64(header)}.${b64('hello')}.sig`, /payload decodes, but it is not JSON/);
rejects(`${b64(header)}.${Buffer.from([0xff, 0xfe]).toString('base64url')}.sig`, /payload is not valid UTF-8/);
rejects(`${b64(header)}.A.sig`, /impossible base64url length/);

// --- time claims -------------------------------------------------------------------
assert.equal(relative(30), 'in 30 s');
assert.equal(relative(-90), '2 min ago');
assert.equal(relative(7200), 'in 2 h');
assert.equal(relative(-172800), '2 d ago');
assert.equal(relative(5400), 'in 1.5 h');
assert.equal(relative(-45 * 86400), '45 d ago', 'past a month, whole days');
assert.equal(relative(-2233 * 86400), '6.1 y ago');

let t = times(payload, NOW);
assert.equal(t.status, 'active');
same(t.rows.map(r => r.claim), ['exp', 'nbf', 'iat'], 'rows follow the fixed claim order and skip absent claims');
assert.equal(t.rows[0].iso, new Date((NOW + 3600) * 1000).toISOString());
assert.equal(t.rows[0].relative, 'in 1 h');
assert.equal(times({exp: NOW}, NOW).status, 'expired', 'exp equal to now is already expired (RFC 7519: must be before exp)');
assert.equal(times({exp: NOW + 1}, NOW).status, 'active');
assert.equal(times({exp: NOW + 100, nbf: NOW + 1}, NOW).status, 'not-yet-valid', 'nbf wins over an unexpired exp');
assert.equal(times({exp: NOW + 100, nbf: NOW}, NOW).status, 'active', 'nbf equal to now is valid');
assert.equal(times({sub: 'x'}, NOW).status, 'no-expiry');
same(times({exp: '1800003600'}, NOW).rows[0], {claim: 'exp', label: 'Expires', invalid: true}, 'a string exp is shown as invalid, not silently coerced');
assert.equal(times({exp: '1800003600'}, NOW).status, 'invalid-time');
for (const claim of ['exp', 'nbf', 'iat', 'auth_time']) {
  for (const value of [1e100, -1e100, Infinity, null, '1800003600']) {
    const invalid = times({exp: NOW + 60, [claim]: value}, NOW);
    assert.equal(invalid.status, 'invalid-time');
    assert.ok(invalid.rows.find(row => row.claim === claim).invalid);
  }
}

// --- warnings ------------------------------------------------------------------------
const w = (h, p, sig = 'sig') => warnings(decode(`${b64(h)}.${b64(p)}.${sig}`), NOW);
same(w({alg: 'RS256'}, {exp: NOW + 60}), [], 'a signed, unexpired token has nothing to warn about');
assert.match(w({alg: 'none'}, {exp: NOW + 60}, '')[0], /unsigned/);
assert.match(w({alg: 'NONE'}, {exp: NOW + 60}, '')[0], /unsigned/, 'alg comparison is case-insensitive');
assert.match(w({alg: 'HS256'}, {exp: NOW + 60})[0], /shared secret/);
assert.match(w({typ: 'JWT'}, {exp: NOW + 60})[0], /no alg claim/);
assert.match(w({alg: 'RS256'}, {exp: NOW + 60}, '')[0], /signature part is empty/);
assert.match(w({alg: 'RS256'}, {exp: NOW - 1})[0], /Expired/);
assert.match(w({alg: 'RS256'}, {exp: NOW + 60, nbf: NOW + 30})[0], /Not yet valid/);
assert.match(w({alg: 'RS256'}, {sub: 'x'})[0], /never expires/);
assert.match(w({alg: 'RS256'}, {exp: 1e100})[0], /validity window is unknown/);
assert.ok(!w({alg: 'RS256'}, {exp: 'bad'}).some(text => /never expires/.test(text)));

// --- meanings ------------------------------------------------------------------------
assert.match(meaning('aud'), /Audience/);
assert.match(meaning('oid'), /object id/);
assert.equal(meaning('made_up_claim'), '');

console.log('JWT decoder OK — base64url padding, UTF-8, Authorization prefixes, JWE and malformed rejections, time claims, warnings');
