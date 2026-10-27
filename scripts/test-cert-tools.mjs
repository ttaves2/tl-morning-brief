// Checks the certificate decoder. Run: node scripts/test-cert-tools.mjs
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/cert-tools.js", import.meta.url), "utf8"))();
const { read, check, thumbprints, maxDaysAt } = globalThis.window.CertTools;

// Certificates generated with OpenSSL 3.2 for this test only; the keys were discarded.
// Public parts only: a private key never belongs in this repo, and the tool refuses one anyway.
const LEAF = `-----BEGIN CERTIFICATE-----
MIIC+DCCAeCgAwIBAgIUDh98QU4dOtPmRQU8Rt/nccrHsFowDQYJKoZIhvcNAQEL
BQAwQDELMAkGA1UEBhMCVVMxFTATBgNVBAoMDENvbnRvc28gVGVzdDEaMBgGA1UE
AwwRQ29udG9zbyBUZXN0IFJvb3QwHhcNMjYxMDI3MTQwMTM2WhcNMjcxMDI3MTQw
MTM2WjAyMRkwFwYDVQQDDBBhcGkuY29udG9zby50ZXN0MRUwEwYDVQQKDAxDb250
b3NvIFRlc3QwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASRYw1QqrFmJ42vIjsq
oHxDq4btH1VTmN2ShNVewDx+s3bO0PNnHIOd4axZ75xiY+Zw7Y8FwVW2Ql6nj72N
20gCo4HCMIG/MEMGA1UdEQQ8MDqCEGFwaS5jb250b3NvLnRlc3SCDiouY29udG9z
by50ZXN0hwQKAAAEhxAgAQ24AAAAAAAAAAAAAAABMB0GA1UdJQQWMBQGCCsGAQUF
BwMBBggrBgEFBQcDAjAJBgNVHRMEAjAAMA4GA1UdDwEB/wQEAwIHgDAdBgNVHQ4E
FgQUaQV88LjRl8pzYDxj0B+96E/3lkEwHwYDVR0jBBgwFoAUtS9Jz9Ys8kGYuC7B
/KYIIo5dFHMwDQYJKoZIhvcNAQELBQADggEBACnYGFC9dBtO/zwzfAry8bY58a1c
dO2ByWfuYMtlKaCUEFLxnJhquMpmgYy9qyrTck/eTNs6I2nNV0rAeptQJz14T+X9
Ajc+vNwBbZsGB4nAbDC9j3opNJpmHzPwNQC34cqwnB0a54D9jm/TwiTZYYOv+tE4
FN0IVW8ipNoHRM5D6YDSPHf8aUt81Fdfqf51MI5RVNp9qJuxdjZg4yYre2+h3zrl
pwn5SybWwcL/GIfQRF8F5oL/Zpvv1nlbF+x969jZaM6I6MbbdGw5iPV0/RhPpF2G
RZI8ahShS2u3xzCTOG8K3lDzImofK6fCYynRYDksYcDlCsXPnA3C0bqoAzw=
-----END CERTIFICATE-----`;
const ROOT = `-----BEGIN CERTIFICATE-----
MIIDcTCCAlmgAwIBAgIUB32r6VoXFIxTod8Ef3qfK0kzYQAwDQYJKoZIhvcNAQEL
BQAwQDELMAkGA1UEBhMCVVMxFTATBgNVBAoMDENvbnRvc28gVGVzdDEaMBgGA1UE
AwwRQ29udG9zbyBUZXN0IFJvb3QwHhcNMjYxMDI3MTQwMTM2WhcNMzYxMDI0MTQw
MTM2WjBAMQswCQYDVQQGEwJVUzEVMBMGA1UECgwMQ29udG9zbyBUZXN0MRowGAYD
VQQDDBFDb250b3NvIFRlc3QgUm9vdDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCC
AQoCggEBAKsTWK2/1hIiVs74jGt+G844BUGsirClqWCpR46mD38yVQX4mmK/5wFf
IrRZ1bo6AtZNoXdnwhdYllO45lCWZLBNIhBfrkV3hWDwIleQiF7BiuB/R6uCa0c6
HwUO4uLJgycE0BZlItWjzAAcnA4PFxyKiY1Sfo00BWBRGS41k0vJschzB48N6t00
LUxOQ7QkNlsDZmxOq39qA6Iz/W698LwDqF+j+93qA78GXoLI2eUg32sExNu6iJRd
eaXsgWzSn4NyWRdEfet2iLXtNuYggzZT+4w1UX6W32WEPdZJwXy9U1teNF9l55gR
6PY2rsIweAMM1DBt3APwUCMZImnjjmsCAwEAAaNjMGEwHQYDVR0OBBYEFLUvSc/W
LPJBmLguwfymCCKOXRRzMB8GA1UdIwQYMBaAFLUvSc/WLPJBmLguwfymCCKOXRRz
MA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMA0GCSqGSIb3DQEBCwUA
A4IBAQCOJrEfuwSjjyIjuAu67RLmVTog6PZnpIKf4ecHbP2m1M8qIiwOvRnQmE/X
TlNQ2zUOhHwsegCTAmCzNwZZBRO/oG2u8H6hmboEaxNE6Kuy6/dEw0/bWasWJ61p
Is3aJEtPUMb8UOoeEcKxcTxNd8ZnWxfY1FT6y8nugaWum6JJuIfJC+ulT28dFSuh
m2qCNvOydG2J++b3onIlG4b30B4qgvBDjTsF/K/Xb94yLblT9iDg5Pct21tnNrH+
YRo9lumrW1gMTNuzl3ssE/H6Q6gdXxAQF8fE6MrhenQ2puwcixXFGicvqiTDUhzY
+t1m1RVSCvZ7k7bvME3XWPFNJdY7
-----END CERTIFICATE-----`;
const WEAK_LEAF = `-----BEGIN CERTIFICATE-----
MIICpTCCAY2gAwIBAgIHAI8BAgMEBTANBgkqhkiG9w0BAQUFADBAMQswCQYDVQQG
EwJVUzEVMBMGA1UECgwMQ29udG9zbyBUZXN0MRowGAYDVQQDDBFDb250b3NvIFRl
c3QgUm9vdDAeFw0yNjEwMjcxNDAzMjRaFw0yNjExMTYxNDAzMjRaMBsxGTAXBgNV
BAMMEG9sZC5jb250b3NvLnRlc3QwgZ8wDQYJKoZIhvcNAQEBBQADgY0AMIGJAoGB
ANnynJWzZ5J0kNQ8NRRK0q+b51VQFvtAMFVmZ/Cljk/uU80JG5JmbRrqYP0c2m7l
/BRkgVi2GDbQgN60AdakIQM06ir5pY6cjWU026/xBIdU+eR2g1tVA/BoUUf8KipB
FViimvDjcH7AQyT0vMDNZBS5PYfKX7Bc2c4Mf/mCzzxdAgMBAAGjTTBLMAkGA1Ud
EwQCMAAwHQYDVR0OBBYEFITVpYBUG6MibHFNedm5cC1QLYRoMB8GA1UdIwQYMBaA
FLUvSc/WLPJBmLguwfymCCKOXRRzMA0GCSqGSIb3DQEBBQUAA4IBAQCEo8h4iN3V
+2n181bwLN5ND2+wEsN7bj+h3yq0wdzJO+J+iCjlj+tZQvpiToEUAjfj83FACJ2u
nuBBPPThnYegcAgT2MdndxY8HSXSx17LW4x8wEKr9AzrKjnoS+rlwcvvtKeFDmMT
vCBHQh/LIkW/ayp7jCIpRmB8ZL+Sr6ZiikwnwAem62xA3A7Px7xsUPGsiUr/Fv8L
Fg51AOZ08ywTVfL2YJ5ui6BkbJdOxeoHIHXlYbkRqwdyI+9s+rAzRcPl96tdla9D
K/j+RAGf6DyEtPHLm4trfryqXrFYwtksCZMq/oeMYoUjdFoiSDRZSSWbD0xKexGP
ORa11mScCnYe
-----END CERTIFICATE-----`;
const SHA1_ROOT = `-----BEGIN CERTIFICATE-----
MIICGDCCAYGgAwIBAgIUeURJocO6Co2zv3DT1EjQZDFgzt0wDQYJKoZIhvcNAQEF
BQAwHjEcMBoGA1UEAwwTbGVnYWN5LmNvbnRvc28udGVzdDAeFw0yNjEwMjcxNDAx
MzZaFw0yNjExMjYxNDAxMzZaMB4xHDAaBgNVBAMME2xlZ2FjeS5jb250b3NvLnRl
c3QwgZ8wDQYJKoZIhvcNAQEBBQADgY0AMIGJAoGBAOlLzSsYWoqz8L68FaGqJUWO
71xkfdCheC64qFOxQ9UvvXkZZeQXHpNx2bBybHyk3oZohj9/fArFqPRJz5tYfvPG
h838ZahkcfU9LsIpN8ggba5Ti0MeYpaFialkOcz3WPYqeU3O6vObLr4kryK7mQDr
uKtF6yOJUzXT3LmQJnShAgMBAAGjUzBRMB0GA1UdDgQWBBQ8BXlgnHmaNaPLnLie
XrORaof8BjAfBgNVHSMEGDAWgBQ8BXlgnHmaNaPLnLieXrORaof8BjAPBgNVHRMB
Af8EBTADAQH/MA0GCSqGSIb3DQEBBQUAA4GBAK2HF+mDNYMx7wilQSy0TfEmlMa+
DCtF6DzVy7Bi7W+YJJNALbNE+3Z/LpcrNbUcbBvYZKNz5V2OwINFRXrp11A9ZtPs
W7F40nxHbr43frMDY6wYwv0/Qts7dE00CPIrAdGBCbKZvHccM4Cl8xGOFX1F8jH6
aDNoCgTPTL404CKs
-----END CERTIFICATE-----`;

let failed = 0;
const ok = (cond, label, got) => { if (!cond) { failed++; console.error(`FAIL ${label}${got === undefined ? "" : ": " + JSON.stringify(got)}`); } };
const rejects = (input, re, label) => {
  try { read(input); failed++; console.error(`FAIL ${label}: accepted`); }
  catch (e) { if (!re.test(e.message)) { failed++; console.error(`FAIL ${label}: "${e.message}"`); } }
};
const has = (findings, level, re) => findings.some(f => f.level === level && re.test(f.text));
const now = Date.parse("2026-10-27T15:00:00Z");

// Every expected value below is what `openssl x509 -noout -text / -serial / -fingerprint` printed.
const [leaf, root] = read(`${LEAF}\n${ROOT}`);
ok(leaf.subject === "CN=api.contoso.test, O=Contoso Test", "subject in DER order", leaf.subject);
ok(leaf.issuer === "C=US, O=Contoso Test, CN=Contoso Test Root", "issuer", leaf.issuer);
ok(leaf.serial === "0E1F7C414E1D3AD3E645053C46DFE771CAC7B05A", "serial", leaf.serial);
ok(leaf.version === 3, "version");
ok(new Date(leaf.notBefore).toISOString() === "2026-10-27T14:01:36.000Z", "notBefore (UTCTime)", new Date(leaf.notBefore));
ok(new Date(leaf.notAfter).toISOString() === "2027-10-27T14:01:36.000Z", "notAfter", new Date(leaf.notAfter));
ok(JSON.stringify(leaf.names) === JSON.stringify(["DNS:api.contoso.test", "DNS:*.contoso.test", "IP:10.0.0.4", "IP:2001:db8::1"]), "SANs incl. IPv6", leaf.names);
ok(leaf.key.label === "EC P-256", "EC key", leaf.key);
ok(leaf.signature.name === "sha256WithRSAEncryption" && !leaf.signature.weak, "signature algorithm");
ok(leaf.eku.join() === "Server authentication,Client authentication", "EKU", leaf.eku);
ok(leaf.keyUsage.join() === "Digital signature" && leaf.ca === false, "key usage, not a CA");
ok(root.key.label === "RSA 2048-bit" && root.ca === true, "RSA size, CA flag", root.key);
ok(root.keyUsage.join() === "Certificate signing,CRL signing", "CA key usage", root.keyUsage);

const { sha1, sha256 } = await thumbprints(leaf.der);
ok(sha1 === "F00F5CBF8955872FF12E89DB78A4DE6E6A67FB26", "SHA-1 thumbprint (what Azure shows)", sha1);
ok(sha256 === "EC9CA4F4B4101516CD7DA90FA9134DEDCBF851443D3C2E06AB3E2AB47C2B027C", "SHA-256 thumbprint", sha256);

let f = check([leaf, root], now);
ok(has(f, "ok", /api\.contoso\.test: valid until 2027-10-27/), "valid leaf is OK");
ok(has(f, "info", /valid for 365 days; a public CA may not issue longer than 200 days/), "longer than the public maximum on its issue date");
ok(has(f, "info", /Contoso Test Root: self-signed CA/), "root recognised");
ok(!f.some(x => x.level === "warn" && /next certificate/.test(x.text)), "leaf then issuer is in order");
f = check([root, leaf], now);
ok(has(f, "warn", /leaf first/), "reversed chain flagged");
ok(has(check([leaf], Date.parse("2027-10-10T00:00:00Z")), "warn", /in 17 days/), "expiring within 30 days");
ok(has(check([leaf], Date.parse("2027-11-01T00:00:00Z")), "high", /expired on 2027-10-27/), "expired");
ok(has(check([leaf], Date.parse("2026-10-01T00:00:00Z")), "high", /not valid until 2026-10-27/), "not yet valid");

// SHA-1 signed, RSA-1024, no SAN, and a serial whose top bit is set (DER stores 00 8F…).
const [weak] = read(WEAK_LEAF);
ok(weak.serial === "8F0102030405", "leading 00 stripped from serial", weak.serial);
f = check([weak], now);
ok(has(f, "high", /sha1WithRSAEncryption/), "SHA-1 signature is high");
ok(has(f, "high", /RSA 1024-bit key/), "1024-bit RSA is high");
ok(has(f, "warn", /no Subject Alternative Name/), "missing SAN");
ok(!check([root], now).some(x => /Subject Alternative Name/.test(x.text)), "a CA needs no SAN");

// Byte-patched copies of the leaf (signatures are not verified, so the edits still parse):
// a 1999 UTCTime, which RFC 5280 reads as 19YY for YY >= 50, and an IPv6 SAN with two
// equal zero runs, where RFC 5952 compresses the first.
const der = Uint8Array.from(atob(LEAF.replace(/-----[A-Z ]+-----|\s/g, "")), c => c.charCodeAt(0));
const patch = (from, to) => {
  const d = der.slice(), at = Buffer.from(d).indexOf(Buffer.from(from));
  if (at < 0) throw new Error("fixture bytes not found");
  d.set(to, at);
  return Buffer.from(d).toString("base64");
};
const y1999 = read(patch([...Buffer.from("261027140136Z")], [...Buffer.from("991027140136Z")]))[0];
ok(new Date(y1999.notBefore).toISOString().startsWith("1999-10-27"), "UTCTime 99 is 1999", new Date(y1999.notBefore));
const v6 = [0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
const tie = read(patch(v6, [0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]))[0];
ok(tie.names.includes("IP:2001:db8::1:0:0:1"), "IPv6 compresses the first of two equal zero runs", tie.names);
rejects(Buffer.concat([Buffer.from(der), Buffer.from([0, 0])]).toString("base64"), /extra bytes/, "trailing bytes after the certificate");

// A SHA-1 signature on a self-signed root is not a finding: nothing checks a root's own signature.
const [sha1Root] = read(SHA1_ROOT);
ok(sha1Root.signature.weak && sha1Root.ca === true, "fixture is a SHA-1 self-signed CA");
ok(!has(check([sha1Root], now), "high", /sha1WithRSA/), "SHA-1 root not flagged");

// The public maximum by issue date, from Baseline Requirements 6.3.2.
ok(maxDaysAt("2026-03-14") === 398 && maxDaysAt("2026-03-15") === 200 && maxDaysAt("2027-03-15") === 100 && maxDaysAt("2029-03-15") === 47, "BR 6.3.2 schedule");

// Input handling.
const body = LEAF.replace(/-----[A-Z ]+-----/g, "");
ok(read(body)[0].serial === leaf.serial, "bare Base64 DER accepted");
ok(read(LEAF.replace(/\n/g, "\r\n"))[0].serial === leaf.serial, "CRLF line endings");
rejects(`-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----`, /PRIVATE KEY. Nothing was read/, "private key refused");
rejects(`${LEAF}\n-----BEGIN EC PRIVATE KEY-----\nMHc\n-----END EC PRIVATE KEY-----`, /PRIVATE KEY/, "key bundled with a cert refused");
rejects(`-----BEGIN CERTIFICATE REQUEST-----\nMIIB\n-----END CERTIFICATE REQUEST-----`, /not a certificate/, "CSR is not a certificate");
rejects("", /Paste a certificate/, "empty");
rejects("not base64 !!", /not valid Base64/, "garbage");
rejects(body.slice(0, 200).replace(/\s/g, "").slice(0, 200), /truncated|not an X\.509/i, "truncated DER");
rejects("MAMCAQE=", /Not an X\.509 certificate|truncated/, "a SEQUENCE that is not a certificate");
rejects("x".repeat(200001), /limit/, "oversized");

if (failed) { console.error(`${failed} certificate decoder test(s) failed`); process.exit(1); }
console.log("certificate decoder OK — matches OpenSSL on names, dates, SANs, keys, serials and thumbprints; checks and refusals");
