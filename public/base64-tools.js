// Text-only RFC 4648 codec. Binary payloads are rejected if they are not valid UTF-8.
window.Base64Tools = (() => {
  const LIMIT = 100000;
  function validate(input, alphabet) {
    if (typeof input !== 'string' || input.length > LIMIT)
      throw Error('This text tool accepts up to 100,000 input characters. Your input has not been shortened.');
    if (!['standard','url'].includes(alphabet)) throw Error('Choose Base64 or Base64url.');
  }
  function encoded(bytes, alphabet) {
    let binary = '';
    for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
    const text = btoa(binary);
    return alphabet === 'url' ? text.replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'') : text;
  }
  function encode(input, alphabet='standard') {
    validate(input,alphabet);
    // TextEncoder replaces lone UTF-16 surrogates; refuse that silent data change.
    if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(input))
      throw Error('The text contains an unpaired Unicode surrogate. Repair it before encoding.');
    const bytes = new TextEncoder().encode(input);
    return {text:encoded(bytes,alphabet),bytes:bytes.length};
  }
  function decode(input, alphabet='standard', ignoreWhitespace=false) {
    validate(input,alphabet);
    const clean = ignoreWhitespace ? input.replace(/[\t\n\r ]/g,'') : input;
    const valid = alphabet === 'url' ? /^[A-Za-z0-9_-]*={0,2}$/ : /^[A-Za-z0-9+/]*={0,2}$/;
    if (!valid.test(clean)) throw Error('Unexpected character or misplaced padding. Check the alphabet; enable Ignore whitespace only for spaces, tabs and line breaks.');
    const body = clean.replace(/=+$/,'');
    if (body.length % 4 === 1) throw Error('Invalid Base64 length: a final group cannot contain one character.');
    const pad = '='.repeat((4-body.length%4)%4);
    if ((clean.includes('=') && clean !== body+pad) || (alphabet === 'standard' && clean !== body+pad))
      throw Error('Incorrect or missing padding. Standard Base64 requires complete four-character groups; Base64url may omit padding.');
    const binary = atob(body.replace(/-/g,'+').replace(/_/g,'/')+pad);
    const bytes = Uint8Array.from(binary,c=>c.charCodeAt(0));
    if (encoded(bytes,alphabet).replace(/=+$/,'') !== body)
      throw Error('Non-zero padding bits: this is not a canonical Base64 encoding.');
    let text;
    try { text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes); }
    catch { throw Error('Decoded bytes are not valid UTF-8 text. Use a binary-file decoder for this payload.'); }
    return {text,bytes:bytes.length,ignored:input.length-clean.length};
  }
  return {encode,decode};
})();
