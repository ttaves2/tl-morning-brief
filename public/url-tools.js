globalThis.UrlTools = (() => {
  function decode(raw, query = false) {
    try { return {value: decodeURIComponent(query ? raw.replace(/\+/g, ' ') : raw), ok: true}; }
    catch { return {value: raw, ok: false}; }
  }

  function inspect(input) {
    if (typeof input !== 'string') throw new Error('Enter a URL as text.');
    if (input.length > 20000) throw new Error('Use a URL no longer than 20,000 characters.');
    // The URL parser silently removes some controls and treats backslashes as slashes.
    // Reject those spellings so the inspector does not conceal a different destination.
    if (/[\x00-\x1f\x7f]/.test(input))
      throw new Error('Remove control characters, including tabs and line breaks.');
    if (input.includes('\\')) throw new Error('Use forward slashes instead of backslashes.');
    const text = input.trim();
    if (!text) throw new Error('Enter a URL first.');
    if (!/^https?:\/\/[^/?#]/i.test(text))
      throw new Error('Enter an absolute http:// or https:// URL with a host.');
    let url;
    try { url = new URL(text); }
    catch { throw new Error('That URL is invalid. Check its host and port.'); }

    // Split before decoding: encoded ampersands and equals signs belong to their value.
    // Unlike URLSearchParams, a failed decode keeps the original bytes visible.
    const query = url.search.slice(1).split('&').filter(Boolean).map(part => {
      const separator = part.indexOf('=');
      const hasEquals = separator !== -1;
      const rawName = hasEquals ? part.slice(0, separator) : part;
      const rawValue = hasEquals ? part.slice(separator + 1) : '';
      return {rawName, rawValue, hasEquals, name: decode(rawName, true), value: decode(rawValue, true)};
    });
    return {
      href: url.href,
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port,
      origin: url.origin,
      username: url.username,
      password: url.password,
      pathname: url.pathname,
      hash: url.hash,
      normalized: text !== url.href,
      query,
      path: decode(url.pathname),
      fragment: decode(url.hash.slice(1))
    };
  }
  return {inspect};
})();
