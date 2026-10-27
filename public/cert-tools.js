// Reads X.509 certificates (PEM, or one Base64 DER blob) in the browser: names, validity, SANs,
// key, signature algorithm, extensions and thumbprints, plus the checks someone renewing a
// Front Door, App Gateway, APIM or Key Vault certificate needs. It decodes; it does not verify.
// A signature check against the issuer, revocation (CRL/OCSP) and trust-store lookup all need
// more than the pasted text, and two of them need the network, so they are out of scope.
//
// Private keys are refused outright: pasting one into any web page is the mistake to stop.
window.CertTools = (() => {
  const LIMIT = 200000;
  const DAY = 864e5;

  const OID = {
    "2.5.4.3": "CN", "2.5.4.6": "C", "2.5.4.7": "L", "2.5.4.8": "ST", "2.5.4.10": "O", "2.5.4.11": "OU",
    "2.5.4.5": "serialNumber", "1.2.840.113549.1.9.1": "emailAddress", "0.9.2342.19200300.100.1.25": "DC",
    "1.2.840.113549.1.1.1": "RSA", "1.2.840.10045.2.1": "EC", "1.3.101.112": "Ed25519", "1.3.101.113": "Ed448",
    "1.2.840.10045.3.1.7": "P-256", "1.3.132.0.34": "P-384", "1.3.132.0.35": "P-521",
    "1.2.840.113549.1.1.4": "md5WithRSAEncryption", "1.2.840.113549.1.1.5": "sha1WithRSAEncryption",
    "1.2.840.113549.1.1.11": "sha256WithRSAEncryption", "1.2.840.113549.1.1.12": "sha384WithRSAEncryption",
    "1.2.840.113549.1.1.13": "sha512WithRSAEncryption", "1.2.840.113549.1.1.10": "RSASSA-PSS",
    "1.2.840.10045.4.1": "ecdsa-with-SHA1", "1.2.840.10045.4.3.2": "ecdsa-with-SHA256",
    "1.2.840.10045.4.3.3": "ecdsa-with-SHA384", "1.2.840.10045.4.3.4": "ecdsa-with-SHA512",
    "1.3.6.1.5.5.7.3.1": "Server authentication", "1.3.6.1.5.5.7.3.2": "Client authentication",
    "1.3.6.1.5.5.7.3.3": "Code signing", "1.3.6.1.5.5.7.3.4": "Email protection",
    "1.3.6.1.5.5.7.3.8": "Time stamping", "1.3.6.1.5.5.7.3.9": "OCSP signing"
  };
  const WEAK_SIG = new Set(["1.2.840.113549.1.1.4", "1.2.840.113549.1.1.5", "1.2.840.10045.4.1"]);
  const KEY_USAGE = ["Digital signature", "Non-repudiation", "Key encipherment", "Data encipherment",
    "Key agreement", "Certificate signing", "CRL signing", "Encipher only", "Decipher only"];
  // CA/Browser Forum Baseline Requirements 6.3.2 (ballot SC-081v3): the longest Validity Period a
  // publicly trusted CA may issue, by issuance date. Private CAs are not bound by it.
  const PUBLIC_MAX = [["2029-03-15", 47], ["2027-03-15", 100], ["2026-03-15", 200], ["0000-01-01", 398]];
  const maxDaysAt = iso => PUBLIC_MAX.find(([from]) => iso >= from)[1];

  // --- DER --------------------------------------------------------------------------------
  // One TLV at `pos`. Only definite lengths: DER forbids the indefinite form.
  function tlv(bytes, pos, end = bytes.length) {
    if (pos + 2 > end) throw new Error("The certificate is truncated.");
    const tag = bytes[pos];
    let len = bytes[pos + 1], at = pos + 2;
    if (len & 0x80) {
      const n = len & 0x7f;
      if (n === 0 || n > 4) throw new Error("The certificate uses a length form DER does not allow.");
      len = 0;
      for (let i = 0; i < n; i++) len = len * 256 + bytes[at++];
    }
    if (at + len > end) throw new Error("The certificate is truncated.");
    return { tag, start: pos, body: at, end: at + len, bytes };
  }
  function children(node) {
    const out = [];
    for (let p = node.body; p < node.end; ) { const c = tlv(node.bytes, p, node.end); out.push(c); p = c.end; }
    return out;
  }
  const raw = n => n.bytes.subarray(n.body, n.end);
  const expect = (n, tag, what) => { if (n?.tag !== tag) throw new Error(`Not an X.509 certificate: expected ${what}.`); return n; };

  function oid(n) {
    const b = raw(n);
    const parts = [];
    let v = 0;
    for (let i = 0; i < b.length; i++) {
      v = v * 128 + (b[i] & 0x7f);
      if (!(b[i] & 0x80)) {
        if (!parts.length) parts.push(v < 80 ? Math.floor(v / 40) : 2, v < 80 ? v % 40 : v - 80);
        else parts.push(v);
        v = 0;
      }
    }
    return parts.join(".");
  }
  const hex = (b, sep = "") => [...b].map(x => x.toString(16).padStart(2, "0").toUpperCase()).join(sep);

  function text(n) {
    const b = raw(n);
    if (n.tag === 0x1e) { let s = ""; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b[i] << 8 | b[i + 1]); return s; }
    if (n.tag === 0x0c) return new TextDecoder("utf-8", { fatal: false }).decode(b);
    return String.fromCharCode(...b);       // Printable, IA5, T61 (read as Latin-1), Visible
  }

  // UTCTime YYMMDDHHMMSSZ (YY >= 50 is 19YY, RFC 5280 4.1.2.5.1) or GeneralizedTime YYYYMMDDHHMMSSZ.
  function time(n) {
    const s = text(n);
    const m = n.tag === 0x17 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s)
      : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(s);
    if (!m) throw new Error(`Unreadable certificate date "${s}".`);
    const year = n.tag === 0x17 ? (Number(m[1]) >= 50 ? 1900 : 2000) + Number(m[1]) : Number(m[1]);
    return Date.UTC(year, m[2] - 1, m[3], m[4], m[5], m[6]);
  }

  // Name → "CN=x, O=y" in certificate (DER) order, the order openssl prints.
  function name(n) {
    const out = [];
    for (const set of children(n)) for (const atv of children(set)) {
      const [type, value] = children(atv);
      const key = OID[oid(type)] || oid(type);
      out.push(`${key}=${text(value)}`);
    }
    return out.join(", ");
  }

  // RFC 5952 text form: lowercase, the longest run of two or more zero words becomes "::".
  function ipv6(b) {
    const w = []; for (let i = 0; i < 16; i += 2) w.push(b[i] << 8 | b[i + 1]);
    let best = -1, bestLen = 1;
    for (let i = 0; i < 8; i++) {
      let j = i; while (j < 8 && w[j] === 0) j++;
      if (j - i > bestLen) { best = i; bestLen = j - i; }
      i = Math.max(i, j - 1);
    }
    const h = a => a.map(x => x.toString(16)).join(":");
    return best < 0 ? h(w) : `${h(w.slice(0, best))}::${h(w.slice(best + bestLen))}`;
  }

  function generalNames(seq) {
    const out = [];
    for (const g of children(seq)) {
      const b = raw(g);
      if (g.tag === 0x82) out.push(`DNS:${text(g)}`);
      else if (g.tag === 0x81) out.push(`email:${text(g)}`);
      else if (g.tag === 0x86) out.push(`URI:${text(g)}`);
      else if (g.tag === 0x87 && b.length === 4) out.push(`IP:${[...b].join(".")}`);
      else if (g.tag === 0x87 && b.length === 16) out.push(`IP:${ipv6(b)}`);
      else out.push(`other name (tag ${g.tag & 0x1f})`);
    }
    return out;
  }

  function publicKey(spki) {
    const [alg, bits] = children(spki);
    const [algOid, params] = children(alg);
    const id = oid(algOid);
    if (id === "1.2.840.113549.1.1.1") {
      const key = tlv(bits.bytes, bits.body + 1, bits.end);           // BIT STRING: skip the unused-bits byte
      const mod = raw(children(key)[0]);
      const size = (mod[0] === 0 ? mod.length - 1 : mod.length) * 8;      // INTEGER: drop the sign byte
      return { type: "RSA", size, label: `RSA ${size}-bit` };
    }
    if (id === "1.2.840.10045.2.1") {
      const curve = params?.tag === 0x06 ? (OID[oid(params)] || oid(params)) : "explicit parameters";
      return { type: "EC", curve, label: `EC ${curve}` };
    }
    return { type: OID[id] || id, label: OID[id] || id };
  }

  function extensions(node) {
    const out = { names: [], eku: [], keyUsage: [], ca: null, other: [] };
    for (const ext of children(expect(children(node)[0], 0x30, "an extension list"))) {
      const parts = children(ext);
      const id = oid(parts[0]);
      const value = parts[parts.length - 1];                             // OCTET STRING, after the optional critical flag
      const inner = tlv(value.bytes, value.body, value.end);
      if (id === "2.5.29.17") out.names = generalNames(inner);
      else if (id === "2.5.29.37") out.eku = children(inner).map(o => OID[oid(o)] || oid(o));
      else if (id === "2.5.29.19") out.ca = children(inner).some(c => c.tag === 0x01 && raw(c)[0] !== 0);
      else if (id === "2.5.29.15") {
        const b = raw(inner);
        for (let bit = 0; bit < KEY_USAGE.length; bit++)
          if (b[1 + (bit >> 3)] & (0x80 >> (bit & 7))) out.keyUsage.push(KEY_USAGE[bit]);
      } else out.other.push(id);
    }
    return out;
  }

  function certificate(der) {
    const top = expect(tlv(der, 0), 0x30, "a SEQUENCE");
    if (top.end !== der.length) throw new Error("There are extra bytes after the certificate.");
    const [tbs, sigAlg] = children(top);
    const f = children(expect(tbs, 0x30, "the certificate body"));
    let i = 0;
    const version = f[0].tag === 0xa0 ? raw(children(f[i++])[0])[0] + 1 : 1;
    const serialBytes = raw(expect(f[i++], 0x02, "a serial number"));
    // DER prefixes a 00 byte when the top bit is set, to keep the number positive; openssl,
    // Windows and Azure show the serial without it.
    const serial = hex(serialBytes.length > 1 && serialBytes[0] === 0 ? serialBytes.subarray(1) : serialBytes);
    i++;                                                                 // inner signature algorithm, repeated outside
    const issuer = name(expect(f[i++], 0x30, "an issuer"));
    const [nb, na] = children(expect(f[i++], 0x30, "validity dates"));
    const subject = name(expect(f[i++], 0x30, "a subject"));
    const key = publicKey(expect(f[i++], 0x30, "a public key"));
    const extNode = f.slice(i).find(n => n.tag === 0xa3);
    const ext = extNode ? extensions(extNode) : { names: [], eku: [], keyUsage: [], ca: null, other: [] };
    const sigOid = oid(children(sigAlg)[0]);
    return { der, version, serial, issuer, subject, notBefore: time(nb), notAfter: time(na), key,
      signature: { oid: sigOid, name: OID[sigOid] || sigOid, weak: WEAK_SIG.has(sigOid) }, ...ext };
  }

  // --- input ------------------------------------------------------------------------------
  function base64(s) {
    const clean = s.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length % 4) throw new Error("The certificate text is not valid Base64.");
    const bin = atob(clean);
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  }

  function read(input) {
    const value = String(input ?? "");
    if (!value.trim()) throw new Error("Paste a certificate: the -----BEGIN CERTIFICATE----- block, or several for a chain.");
    if (value.length > LIMIT) throw new Error(`That is over ${LIMIT.toLocaleString("en-US")} characters, the limit for this tool.`);
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(value))
      throw new Error("That contains a PRIVATE KEY. Nothing was read. Never paste a private key into a web page, this one included; if it was shared anywhere, treat it as compromised and reissue the certificate.");
    const blocks = [...value.matchAll(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g)].map(m => m[1]);
    if (!blocks.length && /-----BEGIN /.test(value))
      throw new Error("That PEM block is not a certificate. This tool reads -----BEGIN CERTIFICATE----- blocks only.");
    return (blocks.length ? blocks : [value]).map(b => certificate(base64(b)));
  }

  // --- findings ---------------------------------------------------------------------------
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const label = c => /CN=([^,]+)/.exec(c.subject)?.[1] || c.subject || "certificate";

  function check(certs, now = Date.now()) {
    const out = [];
    certs.forEach((c, i) => {
      const who = certs.length > 1 ? `#${i + 1} ${label(c)}` : label(c);
      const add = (level, text) => out.push({ level, cert: i, text: `${who}: ${text}` });
      const days = Math.floor((c.notAfter - now) / DAY);
      const selfSigned = c.subject === c.issuer;
      const leaf = c.ca !== true;
      if (c.notBefore > now) add("high", `not valid until ${iso(c.notBefore)}. Check the clock of whatever issued it.`);
      if (c.notAfter < now) add("high", `expired on ${iso(c.notAfter)}.`);
      else if (days <= 30) add("warn", `expires on ${iso(c.notAfter)}, in ${plural(days, "day")}. Renew it now.`);
      else add("ok", `valid until ${iso(c.notAfter)} (${plural(days, "day")}).`);
      if (c.signature.weak && !(selfSigned && !leaf))
        add("high", `signed with ${c.signature.name}. Browsers reject SHA-1 and MD5 certificate signatures, and public CAs have not been allowed to issue them for years; reissue with SHA-256.`);
      if (c.key.type === "RSA" && c.key.size < 2048) add("high", `${c.key.label} key. 2048 bits is the minimum a public CA may issue (Baseline Requirements 6.1.5).`);
      if (leaf && !c.names.length)
        add("warn", "no Subject Alternative Name. Browsers match the host name against the SAN, not the CN, so they will reject it for any site.");
      if (leaf) {
        const validity = Math.round((c.notAfter - c.notBefore) / DAY);
        const max = maxDaysAt(iso(c.notBefore));
        if (validity > max)
          add("info", `valid for ${validity} days; a public CA may not issue longer than ${max} days on that date (CA/Browser Forum Baseline Requirements 6.3.2). Normal for a private or self-signed CA.`);
        const next = maxDaysAt(iso(now));
        add("info", `a renewal from a public CA today is valid for at most ${next} days, falling to 100 from 15 March 2027 and 47 from 15 March 2029. Automate renewal (Key Vault, App Service managed certificates or ACME).`);
      }
      if (selfSigned) add("info", leaf ? "self-signed: only clients that trust it explicitly will accept it." : "self-signed CA certificate: a root, trusted only where it is installed.");
      const next = certs[i + 1];
      if (next && c.issuer !== next.subject)
        add("warn", `issued by "${c.issuer}", but the next certificate is "${next.subject}". A chain runs leaf first, then each issuer in turn.`);
    });
    return out;
  }

  // SHA-1 is the "thumbprint" Azure shows (Key Vault, App Service, APIM); SHA-256 is the modern one.
  async function thumbprints(der) {
    const digest = async alg => hex(new Uint8Array(await crypto.subtle.digest(alg, der)));
    return { sha1: await digest("SHA-1"), sha256: await digest("SHA-256") };
  }

  return { read, check, thumbprints, maxDaysAt };
})();
