// Secrets out of a log, config or stack trace before it goes into a ticket, a chat or an AI prompt.
// Two kinds of rule: formats that are a secret wherever they appear (a GitHub token, a private key,
// a JWT), and values a name or position marks as one (Password=, "client_secret":, Bearer, ?sig=).
// Each rule redacts only the secret, so the server name, the header and the key name stay readable.
// It cannot find a password nobody labelled; the page says so.
window.Redact = (() => {
  const LIMIT = 500000;
  // Names whose value is a secret in JSON, YAML, .env, INI, connection strings and XML elements.
  const NAME = String.raw`[\w.-]{0,40}(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|account[_-]?key|private[_-]?key|credential)[\w.-]{0,40}`;
  // Values those names often carry that are not secrets: a URL (its userinfo has its own rule), a
  // number such as max_tokens, a boolean, null, or a reference to where the secret really lives.
  // An API Management policy expression (@(...) or @{...}) computes its value; it is not one.
  // A name that only describes a secret (SharedAccessKeyName, SecretUri, TokenType) does not hold one.
  const notSecret = (v, name) => /^(?:https?:\/\/|\d+$|true$|false$|null$|none$|\$\{|\{\{|@\(|@\{|@Microsoft\.KeyVault\()/i.test(v) ||
    /(?:name|id|type|uri|url|path|file|endpoint|expiry|expires|expiration|lifetime|length|count|header|version)$/i.test(name);

  // Specific formats (priority 0) win over context rules (1) when they cover the same text.
  const RULES = [
    ["Private key", 0, /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[^-]|-(?!----))*-----END [A-Z ]*PRIVATE KEY-----/g],
    ["GitHub token", 0, /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/g],
    ["npm token", 0, /\bnpm_[A-Za-z0-9]{36}\b/g],
    ["NuGet API key", 0, /\boy2[a-z0-9]{43}\b/g],
    ["AWS access key ID", 0, /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
    ["Slack token", 0, /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g],
    ["Slack webhook", 0, /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g],
    ["Stripe live key", 0, /\b[rs]k_live_[A-Za-z0-9]{20,}/g],
    ["Google API key", 0, /\bAIza[A-Za-z0-9_-]{35}/g],
    ["Anthropic API key", 0, /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
    ["OpenAI API key", 0, /\bsk-(?!ant-)(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g],
    ["JWT", 0, /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g],
    // Entra ID app secrets carry "Q~" after a digit at the fourth character.
    ["Entra ID client secret", 0, /(?<![\w~.-])[\w~.]{3}\dQ~[\w~.-]{31,34}(?![\w~-])/g],
    // 64 random bytes in base64: Azure Storage and Cosmos DB account keys.
    ["Azure account key", 0, /(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{86}==/g],
    ["Bearer token", 1, /\bBearer\s+([A-Za-z0-9._~+/-]{8,}=*)/gd],
    ["Authorization header", 1, /\b(?:Proxy-)?Authorization["']?\s*:\s*["']?(?:Basic|Digest|SharedKey|SharedAccessSignature|Token|ApiKey)\s+([^\s"'\\]+)/gid],
    ["API key header", 1, /\b(?:Ocp-Apim-Subscription-Key|x-functions-key|x-api-key|api-key)["']?\s*:\s*["']?([^\s"'\\,]+)/gid],
    ["Cookie", 1, /^[ \t]*Cookie\s*:\s*(.+)$/gimd],
    ["Cookie", 1, /^[ \t]*Set-Cookie\s*:\s*[^=;\s]+=([^;\r\n]+)/gimd],
    ["Password in URL", 1, /\b[a-z][a-z0-9+.-]{0,30}:\/\/[^\s/:@]{1,256}:([^\s/@]{1,256})@/gid],
    ["Password in curl", 1, /(?:^|\s)(?:-u|--user)\s+["']?[^\s:"']+:([^\s"']+)/gmd],
    ["URL parameter", 1, /[?&](?:sig|code|access_token|refresh_token|id_token|token|api[_-]?key|key|secret|client_secret|password|subscription-key)=([^&#\s"'<>]+)/gimd],
    ["Secret value", 1, new RegExp(String.raw`(?:^|[^\w.-])["']?(${NAME})["']?\s*[:=]\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)'|([^\s;,&"'<>}\]]+))`, "gimd"), notSecret],
    ["Secret value", 1, new RegExp(String.raw`<(${NAME})>([^<\r\n]+)</\1>`, "gimd"), notSecret]
  ];

  // Opt-in, for logs going somewhere public: personal or internal data rather than secrets. Lowest priority, so
  // a secret rule names any overlap. Hostnames are left alone: file and type names (app.js, System.Net) look the same.
  // Loopback and unspecified addresses say nothing about anyone and often explain the bug, so they stay.
  const KEEP_IP = /^(?:127\.|0\.0\.0\.0$)|^::1?$/;
  const v6 = c => /\d/.test(c) && (c.includes("::") || c.split(":").length === 8) && !KEEP_IP.test(c) && (() => { try { new URL(`http://[${c}]/`); return true; } catch { return false; } })();
  const PERSONAL = [
    // The domain must end in letters, and not in an image extension: icon@2x.png and pkg@1.2.3 are not addresses.
    ["Email address", 2, /(?<![\w.+-])[\w.+-]{1,64}@(?:[a-z0-9-]{1,63}\.){1,8}(?!(?:png|jpe?g|gif|svg|webp)\b)[a-z]{2,24}\b/gi],
    // Four octets of 0-255 not inside a longer dotted number, so version 10.0.19041.1 and 1.2.3.4.5 stay.
    // A .NET assembly version has the same shape: Version=4.0.0.0, or a dotted type name then 6.1.2.0. ponytail: two
    // heuristics on the text just before; a log that writes "on Contoso.Db 10.1.2.3" keeps that address.
    ["IP address", 2, /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\w]|\.\d)/g,
      (v, _, m) => KEEP_IP.test(v) || /(?:\bv|version\s*[=:(]?\s*["']?|[A-Za-z]\w*(?:\.[A-Za-z]\w*)+,?\s+)$/i.test(m.input.slice(Math.max(0, m.index - 80), m.index))],
    // Candidates are checked by the URL parser; "::" or eight groups and a digit are required, so 12:30:45 and a::b are not.
    ["IP address", 2, /(?<![\w:.])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\w:])/gi, v => !v6(v)]
  ];

  // → [{ kind, priority, start, end }] for one rule. Context rules redact their last matched group
  // (the value; the Secret value rule's first group is the name).
  function hits(text, [kind, priority, re, skip]) {
    const out = [];
    for (const m of text.matchAll(re)) {
      let g = m.indices ? m.indices.length - 1 : 0;
      while (g > 0 && !m.indices[g]) g--;
      const [start, end] = g ? m.indices[g] : [m.index, m.index + m[0].length];
      const value = text.slice(start, end);
      if (!value.trim() || (skip && skip(value.trim(), m[1], m))) continue;
      out.push({ kind, priority, start, end });
    }
    return out;
  }

  // → { text, found: [{ kind, n, line, length }], distinct }. Overlapping hits are merged
  // into one range, named after the most specific rule, so no part of a secret is left behind.
  function redact(input, { personal = false } = {}) {
    const text = String(input);
    if (text.length > LIMIT) throw new Error(`Keep the text under ${LIMIT.toLocaleString("en")} characters.`);
    const all = (personal ? RULES.concat(PERSONAL) : RULES).flatMap(rule => hits(text, rule)).sort((a, b) => a.start - b.start || a.priority - b.priority || b.end - a.end);
    const merged = [];
    for (const h of all) {
      const last = merged[merged.length - 1];
      if (last && h.start < last.end) {
        if (h.priority < last.priority) { last.kind = h.kind; last.priority = h.priority; }
        last.end = Math.max(last.end, h.end);
      } else merged.push({ ...h });
    }
    // The same secret twice gets the same number, so "is it the same key?" can still be answered.
    const seen = new Map(), next = {}, found = [];
    let out = "", at = 0, line = 1, counted = 0;
    for (const r of merged) {
      const value = text.slice(r.start, r.end), id = `${r.kind}\u0000${value}`;
      if (!seen.has(id)) seen.set(id, next[r.kind] = (next[r.kind] || 0) + 1);
      for (; counted < r.start; counted++) if (text[counted] === "\n") line++;
      found.push({ kind: r.kind, n: seen.get(id), line, length: value.length });
      out += text.slice(at, r.start) + `[REDACTED ${r.kind} #${seen.get(id)}]`;
      at = r.end;
    }
    return { text: out + text.slice(at), found, distinct: seen.size };
  }

  return { redact, LIMIT, RULES };
})();
