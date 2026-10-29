globalThis.UuidTools = (() => {
  const labels = {1:'Gregorian time',2:'DCE Security',3:'Name-based MD5',4:'Random',5:'Name-based SHA-1',6:'Reordered Gregorian time',7:'Unix time',8:'Custom'};
  function inspect(input) {
    let text = String(input).trim();
    if (text.length > 80) throw Error('Enter one UUID, not a list or byte array.');
    if (/^urn:uuid:/i.test(text)) text = text.slice(9);
    else if (text.startsWith('{') && text.endsWith('}')) text = text.slice(1,-1);
    if (!/^(?:[a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(text))
      throw Error('Use 32 hexadecimal digits, or the 8-4-4-4-12 UUID form; optional braces or urn:uuid: prefix.');
    const hex = text.replaceAll('-','').toLowerCase();
    const canonical = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
    const base = {canonical, compact:hex, variant:'',version:null,kind:'',timestamp:null};
    if (/^0{32}$/.test(hex)) return {...base,variant:'Special value',kind:'Nil UUID (all zero bits)'};
    if (/^f{32}$/.test(hex)) return {...base,variant:'Special value',kind:'Max UUID (all one bits)'};
    const nibble = parseInt(hex[16],16);
    if (nibble < 8) return {...base,variant:'Legacy NCS',kind:'Version layout not interpreted'};
    if (nibble >= 12) return {...base,variant:nibble < 14 ? 'Legacy Microsoft' : 'Reserved for future use',kind:'Version layout not interpreted'};
    const version = parseInt(hex[12],16);
    let timestamp = null;
    if (version === 7) timestamp = new Date(parseInt(hex.slice(0,12),16)).toISOString();
    if (version === 1 || version === 6) {
      const stamp = version === 1 ? hex.slice(13,16)+hex.slice(8,12)+hex.slice(0,8) : hex.slice(0,12)+hex.slice(13,16);
      // Divide before subtracting the integral epoch offset: floors sub-ms ticks even
      // for instants before 1970. BigInt preserves the complete 60-bit source value.
      timestamp = new Date(Number(BigInt('0x'+stamp)/10000n)-12219292800000).toISOString();
    }
    return {...base,variant:'RFC 9562 (bits 10)',version,kind:labels[version] || 'Reserved version',timestamp};
  }
  function generate(crypto = globalThis.crypto) {
    if (!crypto || typeof crypto.randomUUID !== 'function') throw Error('Secure UUID generation is unavailable. Use an HTTPS browser with crypto.randomUUID support.');
    return crypto.randomUUID();
  }
  return {inspect,generate};
})();
