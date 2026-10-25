// Decode a JWT locally. No signature verification: this page never has a key, and
// says so. Pure functions so scripts/test-jwt-tools.mjs can drive them from Node.
window.JwtTools = (() => {
  const B64URL = /^[A-Za-z0-9_-]*$/;

  function fromBase64Url(part, what) {
    if (!B64URL.test(part)) throw new Error(`The ${what} contains characters that are not base64url. Is this really a JWT?`);
    if (part.length % 4 === 1) throw new Error(`The ${what} has an impossible base64url length.`);
    const padded = part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - part.length % 4) % 4);
    const bin = atob(padded);
    return Uint8Array.from(bin, c => c.charCodeAt(0));
  }

  function jsonPart(part, what) {
    const bytes = fromBase64Url(part, what);
    let text;
    try { text = new TextDecoder("utf-8", {fatal: true}).decode(bytes); }
    catch { throw new Error(`The ${what} is not valid UTF-8 text.`); }
    let value;
    try { value = JSON.parse(text); } catch { throw new Error(`The ${what} decodes, but it is not JSON.`); }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`The ${what} must be a JSON object.`);
    return {value, text};
  }

  // Accepts a bare token, "Bearer <token>", an Authorization header line, or a quoted token.
  function clean(input) {
    let s = String(input ?? "").trim();
    s = s.replace(/^authorization\s*:\s*/i, "").replace(/^bearer\s+/i, "").trim();
    s = s.replace(/[,;]+$/, "").trim().replace(/^["']|["']$/g, "").trim();
    return s;
  }

  function decode(input) {
    const token = clean(input);
    if (!token) throw new Error("Paste a token first.");
    if (/\s/.test(token)) throw new Error("A JWT has no spaces or line breaks inside it. Paste one token at a time.");
    const parts = token.split(".");
    if (parts.length === 5) throw new Error("This has five parts, so it is an encrypted token (JWE). It cannot be read without the decryption key.");
    if (parts.length !== 3) throw new Error(`A JWT has three dot-separated parts; this has ${parts.length}.`);
    const header = jsonPart(parts[0], "header");
    const payload = jsonPart(parts[1], "payload");
    if (!B64URL.test(parts[2])) throw new Error("The signature contains characters that are not base64url.");
    return {
      header: header.value, headerText: header.text,
      payload: payload.value, payloadText: payload.text,
      signatureBytes: parts[2] ? fromBase64Url(parts[2], "signature").length : 0,
      alg: typeof header.value.alg === "string" ? header.value.alg : null
    };
  }

  // "in 42 min", "3 h ago". Coarse on purpose: the exact instant is shown beside it.
  function relative(seconds) {
    const abs = Math.abs(seconds);
    const unit = abs < 60 ? [Math.round(abs), "s"]
      : abs < 3600 ? [Math.round(abs / 60), "min"]
      : abs < 86400 ? [Math.round(abs / 3600 * 10) / 10, "h"]
      : abs < 30 * 86400 ? [Math.round(abs / 86400 * 10) / 10, "d"]
      : abs < 365 * 86400 ? [Math.round(abs / 86400), "d"]
      : [Math.round(abs / (365.25 * 86400) * 10) / 10, "y"];
    const text = `${unit[0]} ${unit[1]}`;
    return seconds >= 0 ? `in ${text}` : `${text} ago`;
  }

  const TIME_CLAIMS = {exp: "Expires", nbf: "Not before", iat: "Issued", auth_time: "User authenticated"};

  // Time claims as the reader needs them, plus a one-word verdict on the token's validity
  // window. `now` is seconds since the epoch, injectable for tests.
  function times(payload, now = Date.now() / 1000) {
    const rows = [];
    for (const [claim, label] of Object.entries(TIME_CLAIMS)) {
      if (!(claim in payload)) continue;
      const v = payload[claim];
      const date = typeof v === "number" && Number.isFinite(v) ? new Date(v * 1000) : null;
      if (!date || !Number.isFinite(date.getTime())) { rows.push({claim, label, invalid: true}); continue; }
      rows.push({claim, label, seconds: v, iso: date.toISOString(), relative: relative(v - now)});
    }
    const exp = rows.find(r => r.claim === "exp" && !r.invalid);
    const nbf = rows.find(r => r.claim === "nbf" && !r.invalid);
    let status = "no-expiry";
    if (exp) status = exp.seconds <= now ? "expired" : "active";
    if (nbf && nbf.seconds > now) status = "not-yet-valid";
    if (rows.some(r => r.invalid)) status = "invalid-time";
    return {rows, status};
  }

  // What a developer reading an Entra ID / OAuth token actually wants to know about a claim.
  const MEANING = {
    iss: "Issuer: who minted the token. For Entra ID it ends in the tenant id.",
    sub: "Subject: stable id for the user or app, unique per issuer and client.",
    aud: "Audience: who the token is for. An API must reject tokens whose aud is not itself.",
    exp: "Expiry, seconds since the epoch.",
    nbf: "Not valid before, seconds since the epoch.",
    iat: "When the token was issued.",
    jti: "Unique token id, for replay detection.",
    auth_time: "When the user last authenticated interactively.",
    azp: "Authorized party: the client application id that requested the token.",
    appid: "Entra ID v1: the client application id.",
    appidacr: "Entra ID: how the client authenticated (0 public, 1 secret, 2 certificate).",
    tid: "Entra ID tenant id.",
    oid: "Entra ID object id of the user or service principal; the stable identifier to key on.",
    upn: "User principal name. Can change; prefer oid.",
    preferred_username: "Display username. Can change and is not unique; never use it as a key.",
    name: "Human-readable display name.",
    email: "Email address as asserted by the issuer. Not verified.",
    roles: "App roles assigned to the user or app, as configured in the app registration.",
    scp: "Delegated scopes granted (Entra ID). Space-separated.",
    scope: "Scopes granted. Space-separated.",
    groups: "Group ids the user belongs to; omitted above a size limit in favour of a groups claim source.",
    wids: "Entra ID tenant-wide directory roles.",
    idp: "Identity provider that authenticated the user, when it is not the issuer.",
    ver: "Entra ID token format version: 1.0 or 2.0.",
    acr: "Authentication context class; '0' means it did not meet ISO/IEC 29115 level 1.",
    amr: "Authentication methods used, e.g. pwd, mfa.",
    nonce: "Echoed from the request to stop replay in the implicit and hybrid flows.",
    sid: "Session id, for sign-out.",
    uti: "Entra ID token identifier, for diagnostics.",
    rh: "Entra ID internal; refresh hint. Ignore.",
    aio: "Entra ID internal. Ignore.",
    xms_tcdt: "Entra ID: tenant creation date.",
    alg: "Signature algorithm. 'none' means unsigned.",
    typ: "Token type, usually JWT.",
    kid: "Key id: which of the issuer's published keys signed this.",
    x5t: "Thumbprint of the signing certificate.",
    cty: "Content type of the payload, for nested tokens.",
    at_hash: "Hash of the access token issued alongside this id token.",
    c_hash: "Hash of the authorization code."
  };

  function meaning(claim) { return MEANING[claim] || ""; }

  // Things a reader should see before trusting what the payload says.
  function warnings(decoded, now = Date.now() / 1000) {
    const out = [];
    const alg = decoded.alg;
    if (alg === null) out.push("The header has no alg claim, so the signature cannot be checked by anyone.");
    else if (alg.toLowerCase() === "none") out.push("alg is \"none\": this token is unsigned. Anything can forge it; a server must reject it.");
    else if (/^hs/i.test(alg)) out.push(`alg is ${alg}: a shared secret signs this token, so anyone who can verify it can also forge it.`);
    if (decoded.signatureBytes === 0 && alg && alg.toLowerCase() !== "none") out.push("The signature part is empty, but the header claims the token is signed.");
    const t = times(decoded.payload, now);
    if (t.status === "expired") out.push("Expired: exp is in the past.");
    if (t.status === "not-yet-valid") out.push("Not yet valid: nbf is in the future. Check the clock on the machine that minted it.");
    if (t.status === "invalid-time") out.push(`Cannot interpret time claim(s): ${t.rows.filter(r => r.invalid).map(r => r.claim).join(", ")}. The validity window is unknown.`);
    if (t.status === "no-expiry") out.push("No exp claim: this token never expires on its own.");
    return out;
  }

  return {decode, clean, fromBase64Url, relative, times, meaning, warnings, TIME_CLAIMS};
})();
