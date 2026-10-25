import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const context = {URL};
vm.runInNewContext(readFileSync('public/url-tools.js', 'utf8'), context);
const inspect = context.UrlTools.inspect;
const plain = value => JSON.parse(JSON.stringify(value));

const basic = inspect('https://example.com/a?x=1#part');
assert.equal(basic.href, 'https://example.com/a?x=1#part');
assert.equal(basic.protocol, 'https:');
assert.equal(basic.hostname, 'example.com');
assert.equal(basic.origin, 'https://example.com');
assert.equal(basic.port, '');
assert.equal(basic.normalized, false);
assert.equal(basic.hash, '#part');
assert.deepEqual(plain(basic.path), {value: '/a', ok: true});
assert.deepEqual(plain(basic.fragment), {value: 'part', ok: true});
assert.equal(inspect('  https://example.com/a?x=1#part  ').normalized, false);

const normalized = inspect('HTTPS://EXAMPLE.COM:443/a/../b');
assert.equal(normalized.href, 'https://example.com/b');
assert.equal(normalized.port, '');
assert.equal(normalized.normalized, true);
assert.equal(inspect('http://localhost:80/').port, '');
assert.equal(inspect('http://localhost:8080/').origin, 'http://localhost:8080');
assert.equal(inspect('http://localhost:8080/').port, '8080');
assert.equal(inspect('https://bücher.example/').hostname, 'xn--bcher-kva.example');
assert.equal(inspect('http://[::1]:3000/api').hostname, '[::1]');

const credentials = inspect('https://name%40team:p%3Ass@example.com/path');
assert.equal(credentials.username, 'name%40team');
assert.equal(credentials.password, 'p%3Ass');
assert.equal(credentials.hostname, 'example.com');
assert.equal(credentials.origin, 'https://example.com');

const params = inspect('https://example.com/?q=first&q=second&flag&empty=&=blank&&x=a=b&').query;
assert.deepEqual(plain(params.map(p => [p.rawName, p.rawValue, p.hasEquals])), [
  ['q', 'first', true], ['q', 'second', true], ['flag', '', false],
  ['empty', '', true], ['', 'blank', true], ['x', 'a=b', true]
]);
assert.deepEqual(plain(params.map(p => [p.name.value, p.value.value])), [
  ['q', 'first'], ['q', 'second'], ['flag', ''], ['empty', ''], ['', 'blank'], ['x', 'a=b']
]);
for (const suffix of ['', '?', '?&&', '#', '?&#']) {
  const result = inspect('https://example.com/' + suffix);
  assert.equal(result.query.length, 0);
  assert.deepEqual(plain(result.fragment), {value: '', ok: true});
}

const encoded = inspect('https://example.com/a%2Fb+c?q=a+b&q=a%2Bb&%26%3D=%26%3D&once=%2526#part+%2B%20');
assert.equal(encoded.pathname, '/a%2Fb+c');
assert.deepEqual(plain(encoded.path), {value: '/a/b+c', ok: true});
assert.deepEqual(plain(encoded.fragment), {value: 'part++ ', ok: true});
assert.deepEqual(plain(encoded.query.map(p => [p.name.value, p.value.value])), [
  ['q', 'a b'], ['q', 'a+b'], ['&=', '&='], ['once', '%26']
]);
assert.equal(encoded.query[2].rawName, '%26%3D');
assert.equal(encoded.query[2].rawValue, '%26%3D');

const malformed = inspect('https://example.com/%C3%28?%ZZ=bad+%C3%28&ok=%E2%98%95#bad%');
assert.deepEqual(plain(malformed.path), {value: '/%C3%28', ok: false});
assert.deepEqual(plain(malformed.fragment), {value: 'bad%', ok: false});
assert.deepEqual(plain(malformed.query[0].name), {value: '%ZZ', ok: false});
assert.deepEqual(plain(malformed.query[0].value), {value: 'bad+%C3%28', ok: false});
assert.deepEqual(plain(malformed.query[1].value), {value: '☕', ok: true});
assert.equal(inspect('https://example.com/?x=%5C').query[0].value.value, '\\');
assert.equal(inspect('https://example.com/?x=%00').query[0].value.value, '\x00');
const injection = '<img src=x onerror=alert(1)>';
assert.equal(inspect('https://example.com/?x=' + encodeURIComponent(injection)).query[0].value.value, injection);

const prefix = 'https://example.com/?x=';
assert.equal(inspect(prefix + 'a'.repeat(20000 - prefix.length)).href.length, 20000);
assert.throws(() => inspect(prefix + 'a'.repeat(20001 - prefix.length)), /20,000/);
for (const bad of [null, undefined, 42, {}, ['https://example.com/']])
  assert.throws(() => inspect(bad), /text/);
for (const bad of ['', '   ']) assert.throws(() => inspect(bad), /first/);
for (const bad of ['example.com', '/path', '//example.com', 'https:example.com', 'https:/example.com',
  'https:///example.com', 'https://?q=example.com', 'https://#example.com', 'https://',
  'ftp://example.com/', 'javascript:alert(1)', 'data:text/plain,hello'])
  assert.throws(() => inspect(bad), /absolute/);
for (const bad of ['https://exa mple.com/', 'https://example.com:65536/', 'https://[::1/', 'https://@/'])
  assert.throws(() => inspect(bad), /invalid/);
for (const code of [...Array(32).keys(), 127]) {
  const control = String.fromCharCode(code);
  assert.throws(() => inspect(control + 'https://example.com/'), /control/);
  assert.throws(() => inspect('https://example.com/?x=a' + control + 'b'), /control/);
  assert.throws(() => inspect('https://example.com/' + control), /control/);
}
for (const bad of ['https:\\example.com', 'https://example.com\\@other.example/', 'https://example.com/?x=\\'])
  assert.throws(() => inspect(bad), /backslashes/);

console.log('URL tools OK — normalization, ordered duplicates, exact encoding boundaries, malformed escapes and input limits.');
