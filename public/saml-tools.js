// SAML decoder: a SAMLResponse (or AuthnRequest) from an HTTP-POST form, a Redirect-binding URL or raw XML, decoded in the
// browser into who said what about whom, for which service and for how long, plus what an SP must not accept. Sources, read
// 2026-11-20: Microsoft Learn's "Single sign-on SAML protocol" (updated 2026-08-20) and "Certificate signing options in a SAML
// token" (2026-02-19), and OWASP's SAML Security Cheat Sheet. It decodes; it does not verify a signature (that needs the IdP's
// certificate from the SP's own configuration, not the one inside the message). XML is read by ApimPolicy.parse
// (apim-tools.js); the signing certificate by CertTools.read (cert-tools.js).
window.SamlTools = (() => {
  const OWASP = "https://cheatsheetseries.owasp.org/cheatsheets/SAML_Security_Cheat_Sheet.html";
  const SRC = {
    integrity: `${OWASP}#validate-message-confidentiality-and-integrity`,
    usage: `${OWASP}#validate-protocol-usage`,
    signatures: `${OWASP}#validate-signatures`,
    countermeasures: `${OWASP}#validate-security-countermeasures`,
    unsolicited: `${OWASP}#unsolicited-response-ie-idp-initiated-sso-considerations-for-service-providers`,
    keys: `${OWASP}#keys`,
    xxe: "https://cheatsheetseries.owasp.org/cheatsheets/XML_External_Entity_Prevention_Cheat_Sheet.html",
    algorithms: "https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/certificate-signing-options#certificate-signing-algorithms",
    protocol: "https://learn.microsoft.com/en-us/entra/identity-platform/single-sign-on-saml-protocol"
  };
  const DAY = 864e5;
  const local = name => String(name).replace(/^.*:/, "");
  const kids = (n, name) => n ? n.children.filter(c => local(c.name) === name) : [];
  const kid = (n, name) => kids(n, name)[0] || null;
  const attr = (n, a) => n && n.attrs.has(a) ? n.attrs.get(a) : null;
  const text = n => n ? n.text.trim() : "";
  const iso = s => s && !isNaN(Date.parse(s)) ? Date.parse(s) : null;
  const fmt = ms => new Date(ms).toISOString().replace(".000Z", "Z").replace("T", " ");
  const ago = ms => ms < 2 * 3600e3 ? `${Math.max(1, Math.round(ms / 60000))} minutes ago` : ms < 2 * DAY ? `${Math.round(ms / 3600e3)} hours ago` : `${Math.round(ms / DAY).toLocaleString("en")} days ago`;
  // The last segment of a URI or URN: ".../xmldsig-more#rsa-sha256" → "rsa-sha256", "urn:…:status:Success" → "Success".
  const algName = uri => String(uri || "").replace(/^.*[#/:]/, "");

  // Text → XML string. HTTP-POST: base64. HTTP-Redirect: base64 of raw DEFLATE, usually URL-encoded in a query string.
  async function decode(input) {
    let s = String(input ?? "").trim().replace(/^\uFEFF/, "");
    if (!s) throw new Error("Paste a SAMLResponse: the base64 value from the browser's network tab, the whole form body or URL, or the XML.");
    if (s.length > 400000) throw new Error("That is over 400,000 characters, the limit for this tool.");
    if (s.startsWith("<")) return { xml: s, encoding: "XML" };
    const field = /(?:^|[?&\s])(SAMLResponse|SAMLRequest)=([^&\s]+)/.exec(s);
    if (field) s = field[2];
    if (/%[0-9A-Fa-f]{2}/.test(s)) { try { s = decodeURIComponent(s.replace(/\+/g, field ? "%20" : "+")); } catch { throw new Error("The URL encoding in that value is broken."); } }
    s = s.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/_-]+=*$/.test(s)) throw new Error("That is neither XML nor base64. Paste the SAMLResponse value, the form body (SAMLResponse=…) or the XML.");
    let bytes;
    try { bytes = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)); }
    catch { throw new Error("The base64 does not decode: part of the value is probably missing."); }
    const utf8 = b => new TextDecoder("utf-8", { fatal: false }).decode(b).replace(/^\uFEFF/, "");
    const plain = utf8(bytes);
    if (plain.trimStart().startsWith("<")) return { xml: plain.trimStart(), encoding: "base64 (HTTP-POST binding)" };
    if (typeof DecompressionStream === "function") {
      try {
        const out = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
        const xml = utf8(new Uint8Array(out));
        if (xml.trimStart().startsWith("<")) return { xml: xml.trimStart(), encoding: "base64 of DEFLATE (HTTP-Redirect binding)" };
      } catch { /* not deflate */ }
    }
    throw new Error("The base64 decodes, but not to SAML XML (nor to a DEFLATE-compressed one).");
  }

  function signatureOf(node) {
    const sig = kid(node, "Signature");
    if (!sig) return null;
    const info = kid(sig, "SignedInfo"), ref = kid(info, "Reference");
    const cert = text(kid(kid(kid(sig, "KeyInfo"), "X509Data"), "X509Certificate"));
    return { method: attr(kid(info, "SignatureMethod"), "Algorithm"), digest: attr(kid(ref, "DigestMethod"), "Algorithm"), uri: attr(ref, "URI"), cert, line: sig.line };
  }

  async function analyze(input, now = Date.now()) {
    const { xml, encoding } = await decode(input);
    const findings = [], facts = [["Encoding", encoding]], claims = [];
    const add = (level, line, where, msg, url) => findings.push({ level, line, where, text: msg, url });
    // XML parsers turn CRLF and CR into LF before anything else (XML 1.0 section 2.11).
    let source = xml.replace(/\r\n?/g, "\n");
    // SAML never uses a DOCTYPE; one with entities is how XXE and entity-expansion attacks arrive. Report it, then read on
    // without it (its entities stay unexpanded).
    const doctype = /<!DOCTYPE\b[^[>]*(\[[\s\S]*?\]\s*)?>/i.exec(source);
    if (doctype) {
      const line = source.slice(0, doctype.index).split("\n").length;
      add("high", line, "DOCTYPE", `The message has a DOCTYPE${/<!ENTITY/i.test(doctype[0]) ? " declaring entities" : ""}. SAML never uses one; it is how XML external entity (XXE) and entity-expansion attacks are delivered. An SP's XML parser must refuse DTDs outright.`, SRC.xxe);
      source = source.slice(0, doctype.index) + doctype[0].replace(/[^\n]/g, " ") + source.slice(doctype.index + doctype[0].length);
    }
    let root;
    try { ({ root } = window.ApimPolicy.parse(source)); }
    // The parser speaks of an API Management policy; here it is a SAML message.
    catch (e) { throw new Error(`The decoded XML does not parse: ${e.message.replace(/ Paste a policy.*$/, "").replace("; a policy has one.", ".").replace("the policy", "the decoded message")}`); }
    // A pasted assertion on its own is read as the assertion of a response with no outer layer.
    const bare = local(root.name) === "Assertion";
    if (bare) root = { name: "Response", attrs: new Map(), children: [root], line: root.line, text: "" };
    const kind = bare ? "Assertion" : local(root.name);
    facts.push(["Message", kind]);
    const issuer = text(kid(root, "Issuer"));
    if (issuer) facts.push(["Issuer", issuer + (/^https:\/\/sts\.windows\.net\/([0-9a-f-]{36})\/?$/i.test(issuer) ? " (Microsoft Entra ID tenant)" : "")]);

    if (kind === "AuthnRequest") {
      for (const [label, a] of [["ID", "ID"], ["Issued", "IssueInstant"], ["Destination", "Destination"], ["Reply to (ACS URL)", "AssertionConsumerServiceURL"], ["Binding", "ProtocolBinding"], ["Force sign-in", "ForceAuthn"]])
        if (attr(root, a)) facts.push([label, attr(root, a)]);
      const policy = kid(root, "NameIDPolicy");
      if (policy) facts.push(["NameID format asked for", attr(policy, "Format") || "any"]);
      return { kind, findings, facts, claims, certificates: [] };
    }
    if (kind !== "Response" && !bare) {
      for (const a of ["ID", "IssueInstant", "Destination", "InResponseTo"]) if (attr(root, a)) facts.push([a, attr(root, a)]);
      return { kind, findings, facts, claims, certificates: [] };
    }

    // ---- Response ---------------------------------------------------------------------------------
    const dest = attr(root, "Destination"), inResponseTo = attr(root, "InResponseTo");
    if (dest) facts.push(["Destination", dest]);
    if (!bare) facts.push(["In response to", inResponseTo || "none (sent without a request)"]);
    const status = kid(kid(root, "Status"), "StatusCode"), code = attr(status, "Value") || "";
    const sub = attr(kid(status, "StatusCode"), "Value"), statusMsg = text(kid(kid(root, "Status"), "StatusMessage"));
    if (!bare) facts.push(["Status", [algName(code), sub && algName(sub)].filter(Boolean).join(" / ") || "missing"]);
    if (code && !/:Success$/.test(code))
      add("warn", status.line, "Status", `The identity provider did not sign the user in: ${[algName(code), sub && algName(sub)].filter(Boolean).join(" / ")}${statusMsg ? ` (${statusMsg})` : ""}. An error response carries no assertion to accept.`, SRC.protocol);

    const assertions = kids(root, "Assertion"), encrypted = kids(root, "EncryptedAssertion");
    if (encrypted.length) add("info", encrypted[0].line, "EncryptedAssertion", `The assertion is encrypted for the service provider. Its claims need the SP's private key, which this page never asks for; the outer response is shown.`, SRC.integrity);
    if (assertions.length + encrypted.length > 1)
      add("warn", (assertions[1] || encrypted[1] || assertions[0]).line, "Assertion", `${assertions.length + encrypted.length} assertions in one response. The Web SSO profile expects one; extra assertions are how signature-wrapping attacks smuggle an unsigned one past a signature check on another.`, SRC.signatures);

    // Signatures: where they are, what they cover, with which algorithms.
    const signed = [], certificates = [];
    const checkSig = (node, label) => {
      const s = signatureOf(node);
      if (!s) return;
      signed.push(label);
      facts.push([`${label} signature`, `${algName(s.method) || "?"}, digest ${algName(s.digest) || "?"}`]);
      if (/sha1$|md5$/i.test(String(s.method)) || /sha1$|md5$/i.test(String(s.digest)))
        add(/md5/i.test(String(s.method) + s.digest) ? "high" : "warn", s.line, `${label} Signature`, `Signed with ${algName(s.method)} and a ${algName(s.digest)} digest. Microsoft Entra ID signs with SHA-256 by default and calls SHA-1 "less secure"; switch the app's signing algorithm unless it only supports SHA-1.`, SRC.algorithms);
      // "#xpointer(id('x'))" is the long form of "#x".
      const id = attr(node, "ID"), target = String(s.uri ?? "").replace(/^#xpointer\(id\(['"]([^'"]+)['"]\)\)$/, "#$1");
      if (s.uri !== null && s.uri !== "" && id && target !== `#${id}`)
        add("high", s.line, `${label} Signature`, `The signature covers ${s.uri}, not the ${label.toLowerCase()} it sits in (ID ${id}). That is the shape of an XML signature-wrapping attack: an SP that checks this signature and then reads this element trusts unsigned content.`, SRC.signatures);
      if (s.cert) certificates.push({ label, base64: s.cert, line: s.line });
    };
    if (!bare) checkSig(root, "Response");
    assertions.forEach((a, i) => checkSig(a, assertions.length > 1 ? `Assertion ${i + 1}` : "Assertion"));
    if (!signed.length && !encrypted.length && assertions.length)
      add("high", root.line, bare ? "Assertion" : "Response", `${bare ? "The assertion is not signed" : "Neither the response nor its assertion is signed"}, so anyone can write one. An SP must reject it. Microsoft Entra ID signs the assertion by default.`, SRC.integrity);

    // The (first) assertion: subject, conditions, authentication, attributes.
    const a = assertions[0];
    if (a) {
      const subject = kid(a, "Subject"), nameId = kid(subject, "NameID");
      if (nameId) facts.push(["Subject (NameID)", `${text(nameId)}${attr(nameId, "Format") ? ` · ${algName(attr(nameId, "Format"))}` : ""}`]);
      const scd = kid(kid(subject, "SubjectConfirmation"), "SubjectConfirmationData");
      const recipient = attr(scd, "Recipient");
      if (recipient && dest && recipient !== dest && !/[{}]/.test(recipient + dest))
        add("warn", scd.line, "SubjectConfirmationData", `The assertion is for ${recipient}, but the response is addressed to ${dest}. They should both be the SP's assertion consumer service URL; an SP must check that the recipient is itself.`, SRC.usage);
      if (!bare && !inResponseTo && !attr(scd, "InResponseTo"))
        add("info", root.line, "Response", `Sent without a request (IdP-initiated sign-in). OWASP: unsolicited responses lack login CSRF protection; an SP that accepts them needs replay detection and an allowlist for RelayState URLs.`, SRC.unsolicited);
      const cond = kid(a, "Conditions");
      const from = iso(attr(cond, "NotBefore")), until = iso(attr(cond, "NotOnOrAfter")) ?? iso(attr(scd, "NotOnOrAfter"));
      const audiences = kids(kid(cond, "AudienceRestriction"), "Audience").map(text).filter(Boolean);
      facts.push(["Audience", audiences.join(", ") || "none"]);
      if (!audiences.length) add("warn", (cond || a).line, "Conditions", `No audience restriction, so the assertion names no service provider and any SP that trusts this IdP would accept it.`, SRC.usage);
      if (from || until) facts.push(["Valid", `${from ? fmt(from) : "…"} to ${until ? fmt(until) : "…"}`]);
      if (until && until <= now) add("info", (cond || a).line, "Conditions", `Expired at ${fmt(until)}, ${ago(now - until)}: normal for a captured response, and an SP must refuse it now.`, SRC.protocol);
      if (from && from > now) add("info", (cond || a).line, "Conditions", `Not valid until ${fmt(from)}: the IdP's clock is ahead of this one, or the response is not meant for now.`, SRC.protocol);
      if (from && until && until - from > DAY) add("info", (cond || a).line, "Conditions", `Valid for ${((until - from) / DAY).toFixed(1)} days. OWASP prefers short lifetimes: a stolen assertion is usable for the whole window.`, SRC.countermeasures);
      const authn = kid(a, "AuthnStatement");
      if (authn) {
        if (attr(authn, "AuthnInstant")) facts.push(["Signed in at", attr(authn, "AuthnInstant")]);
        const ctx = text(kid(kid(authn, "AuthnContext"), "AuthnContextClassRef"));
        if (ctx) facts.push(["Sign-in method", algName(ctx)]);
        if (attr(authn, "SessionNotOnOrAfter")) facts.push(["Session ends", attr(authn, "SessionNotOnOrAfter")]);
      }
      for (const at of kids(kid(a, "AttributeStatement"), "Attribute")) {
        const name = attr(at, "Name") || attr(at, "FriendlyName") || "?";
        claims.push({ name, short: attr(at, "FriendlyName") || algName(name) || name, values: kids(at, "AttributeValue").map(text) });
      }
    }

    // Signing certificates carried in KeyInfo: shown, and judged, but never trusted.
    const certs = [];
    for (const c of certificates) {
      let cert;
      try { cert = window.CertTools ? CertTools.read(c.base64)[0] : null; } catch { cert = null; }
      if (!cert) continue;
      certs.push({ label: c.label, subject: cert.subject, issuer: cert.issuer, notAfter: cert.notAfter, key: cert.key && cert.key.label });
      const days = Math.floor((cert.notAfter - now) / DAY);
      if (cert.notAfter <= now) add("warn", c.line, `${c.label} certificate`, `The signing certificate (${cert.subject}) expired on ${fmt(cert.notAfter).slice(0, 10)}. If this response is current, the IdP signs with an expired certificate; renew it and update the SPs that trust it.`, SRC.keys);
      else if (days <= 30) add("info", c.line, `${c.label} certificate`, `The signing certificate (${cert.subject}) expires on ${fmt(cert.notAfter).slice(0, 10)}, in ${days} day${days === 1 ? "" : "s"}. Every SP that trusts it needs the new one first.`, SRC.keys);
      if (cert.key && cert.key.type === "RSA" && cert.key.size < 2048) add("warn", c.line, `${c.label} certificate`, `${cert.key.label} signing key. OWASP: the minimum RSA key size should be 2048 bits.`, SRC.keys);
    }
    if (certificates.length) add("info", certificates[0].line, "KeyInfo", `The message carries its signing certificate. An SP must verify with the IdP certificate it already trusts, never with one taken from the message, or a forger simply includes their own.`, SRC.signatures);

    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((x, y) => order[x.level] - order[y.level] || x.line - y.line);
    return { kind, findings, facts, claims, certificates: certs };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, decode, links, SRC };
})();
