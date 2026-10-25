globalThis.HashTools = (() => {
  const LIMIT = 50 * 1024 * 1024;
  const TOO_LARGE = 'Use an input of 50 MiB or less. Larger files need a desktop checksum tool.';
  async function digest(bytes) {
    if (bytes.byteLength > LIMIT) throw Error(TOO_LARGE);
    if (!globalThis.crypto?.subtle) throw Error('SHA-256 is unavailable here. Open this page over HTTPS in a supported browser.');
    const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return {hex: [...new Uint8Array(hash)].map(n => n.toString(16).padStart(2, '0')).join(''), bytes:bytes.byteLength};
  }
  async function text(value) {
    if (typeof value !== 'string') throw Error('Enter text to hash.');
    if (value.length > LIMIT) throw Error(TOO_LARGE);
    return digest(new TextEncoder().encode(value));
  }
  async function file(value) {
    if (!value || typeof value.arrayBuffer !== 'function' || !Number.isSafeInteger(value.size) || value.size < 0)
      throw Error('Choose a file first.');
    if (value.size > LIMIT) throw Error(TOO_LARGE);
    const bytes = await value.arrayBuffer();
    if (bytes.byteLength !== value.size) throw Error('The file changed while being read. Choose it again.');
    return digest(bytes);
  }
  function compare(actual, expected) {
    const wanted = expected.trim();
    if (!wanted) return {state:'empty', message:'Paste an expected SHA-256 checksum to compare.'};
    if (!/^[a-f0-9]{64}$/i.test(wanted)) return {state:'invalid', message:'Expected checksum must contain exactly 64 hexadecimal characters (0–9, a–f).'};
    return actual.toLowerCase() === wanted.toLowerCase()
      ? {state:'match', message:'Match — the SHA-256 checksums agree.'}
      : {state:'different', message:'Does not match — the SHA-256 checksums differ.'};
  }
  // An edit or Clear can happen while Web Crypto is working. Only the latest job may render.
  function jobs() {
    let revision = 0;
    return {next:()=>++revision, current:ticket=>ticket === revision};
  }
  return {LIMIT, text, file, compare, jobs};
})();
