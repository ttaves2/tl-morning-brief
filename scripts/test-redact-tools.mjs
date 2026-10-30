// Checks the secret redactor. Run: node scripts/test-redact-tools.mjs
// Every fake secret is assembled from pieces, so this file contains nothing a secret scanner would stop.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
new Function(readFileSync(new URL("../public/redact-tools.js", import.meta.url), "utf8"))();
const { redact, LIMIT } = window.Redact;
const j = (...parts) => parts.join("");
const r = text => redact(text).text;
const kinds = text => redact(text).found.map(f => f.kind);

// Formats that are a secret wherever they appear: the whole token goes.
const gh = j("gh", "p_", "a1B2".repeat(9));
const jwt = j("ey", "JhbGciOiJIUzI1NiJ9", ".", "ey", "JzdWIiOiIxMjM0In0", ".", "c2lnbmF0dXJl");
const key = j("A".repeat(43), "b".repeat(43), "==");
const entra = j("abc", "8Q", "~", "x".repeat(34));
assert.equal(r(`push failed: ${gh}`), "push failed: [REDACTED GitHub token #1]");
assert.equal(r(`token ${j("np", "m_", "z".repeat(36))} and ${j("AK", "IA", "ABCDEFGHIJKLMNOP")}`),
  "token [REDACTED npm token #1] and [REDACTED AWS access key ID #1]");
assert.equal(r(`k=${j("sk-", "ant-", "q".repeat(30))} o=${j("sk-", "proj-", "w".repeat(30))}`),
  "k=[REDACTED Anthropic API key #1] o=[REDACTED OpenAI API key #1]", "an Anthropic key is not also an OpenAI key");
assert.equal(r(`secret is ${entra}.`), "secret is [REDACTED Entra ID client secret #1].");
const pem = j("-----BEGIN ", "PRIVATE KEY-----\nMIIEv\nQIBAD\n-----END ", "PRIVATE KEY-----");
assert.equal(r(`a\n${pem}\nb`), "a\n[REDACTED Private key #1]\nb");
assert.equal(r("-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----"), "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----", "a certificate is public");

// Values a name or position marks as secret: only the value goes, so the rest stays readable.
const storage = `DefaultEndpointsProtocol=https;AccountName=orders;AccountKey=${key};EndpointSuffix=core.windows.net`;
assert.equal(r(storage), "DefaultEndpointsProtocol=https;AccountName=orders;AccountKey=[REDACTED Azure account key #1];EndpointSuffix=core.windows.net",
  "the specific format names the merged range");
assert.equal(r("Endpoint=sb://bus.servicebus.windows.net/;SharedAccessKeyName=Send;SharedAccessKey=abc123+/=;EntityPath=q"),
  "Endpoint=sb://bus.servicebus.windows.net/;SharedAccessKeyName=Send;SharedAccessKey=[REDACTED Secret value #1];EntityPath=q");
assert.equal(r("Server=tcp:db.database.windows.net;User ID=app;Password=Hunter2!;Encrypt=True"),
  "Server=tcp:db.database.windows.net;User ID=app;Password=[REDACTED Secret value #1];Encrypt=True");
assert.equal(r(`{ "ClientSecret": "s3cr3t value", "TenantId": "contoso", "max_tokens": 4096, "apiKey": "" }`),
  `{ "ClientSecret": "[REDACTED Secret value #1]", "TenantId": "contoso", "max_tokens": 4096, "apiKey": "" }`,
  "quoted values may hold spaces; numbers and empty strings are not secrets");
assert.equal(r("DB_PASSWORD=p@ss\nAPI_KEY: 'abc'\n<Password>pw</Password>"),
  "DB_PASSWORD=[REDACTED Secret value #1]\nAPI_KEY: '[REDACTED Secret value #2]'\n<Password>[REDACTED Secret value #3]</Password>");
assert.equal(r(`"ApiKey": "@Microsoft.KeyVault(SecretUri=https://kv.vault.azure.net/secrets/x)"`),
  `"ApiKey": "@Microsoft.KeyVault(SecretUri=https://kv.vault.azure.net/secrets/x)"`, "a Key Vault reference is where the secret lives, not the secret");
assert.equal(r(`<validate-jwt token-value="@(context.Request.Headers.GetValueOrDefault("X-Token", ""))" />`),
  `<validate-jwt token-value="@(context.Request.Headers.GetValueOrDefault("X-Token", ""))" />`, "an API Management expression computes a value; it is not one");
assert.equal(r(`Authorization: Bearer ${jwt}`), "Authorization: Bearer [REDACTED JWT #1]");
assert.equal(r("Authorization: Bearer opaque-token-123"), "Authorization: Bearer [REDACTED Bearer token #1]");
assert.equal(r(`curl -H "Authorization: Basic dXNlcjpwYXNz" -u bob:pw1 https://x`),
  `curl -H "Authorization: Basic [REDACTED Authorization header #1]" -u bob:[REDACTED Password in curl #1] https://x`);
assert.equal(r("Ocp-Apim-Subscription-Key: 0123abcd\nx-functions-key: zz99"),
  "Ocp-Apim-Subscription-Key: [REDACTED API key header #1]\nx-functions-key: [REDACTED API key header #2]");
assert.equal(r("Cookie: a=1; b=2\nSet-Cookie: session=xyz; Path=/; HttpOnly"),
  "Cookie: [REDACTED Cookie #1]\nSet-Cookie: session=[REDACTED Cookie #2]; Path=/; HttpOnly");
assert.equal(r("https://acct.blob.core.windows.net/c/b?sv=2022-11-02&se=2026-11-01&sp=r&sig=abc%2Bdef%3D"),
  "https://acct.blob.core.windows.net/c/b?sv=2022-11-02&se=2026-11-01&sp=r&sig=[REDACTED URL parameter #1]", "a SAS keeps its readable grants");
assert.equal(r("https://fn.azurewebsites.net/api/x?code=fnkey123&name=a"), "https://fn.azurewebsites.net/api/x?code=[REDACTED URL parameter #1]&name=a");
assert.equal(r("git clone https://user:pat123@dev.azure.com/org/p/_git/r"), "git clone https://user:[REDACTED Password in URL #1]@dev.azure.com/org/p/_git/r");

// The same secret twice keeps its number; a different one gets the next.
const twice = redact(`a ${gh} b ${gh} c ${j("gh", "s_", "Z9".repeat(18))}`);
assert.equal(twice.text, "a [REDACTED GitHub token #1] b [REDACTED GitHub token #1] c [REDACTED GitHub token #2]");
assert.equal(twice.distinct, 2);
assert.deepEqual(redact(`x\ny ${gh}`).found, [{ kind: "GitHub token", n: 1, line: 2, length: 40 }]);

// Ordinary logs are left alone, including words that sit near secret-looking names.
const clean = "GET /api/orders 200 in 35ms\nstatus code=404, retry\nUsing token endpoint https://login.microsoftonline.com/x/oauth2/v2.0/token\nBasic authentication is disabled";
assert.equal(r(clean), clean);
assert.deepEqual(kinds(""), []);
assert.throws(() => redact("x".repeat(LIMIT + 1)), /under 500,000/);

// The page: loads its script and has an alias; the hub lists it.
const html = readFileSync(new URL("../public/redact-tools.html", import.meta.url), "utf8");
assert.match(html, /redact-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="redact-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/redact +\/redact-tools +302$/m);

console.log("Redact OK — token formats, keys and JWTs, connection strings, JSON/env/XML names, headers, cookies, SAS and URL credentials, numbering, clean logs.");
