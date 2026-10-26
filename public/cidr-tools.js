globalThis.CidrTools = (() => {
  function address(input) {
    const parts = String(input).trim().split('.');
    if (parts.length !== 4 || parts.some(p=>!/^(0|[1-9]\d{0,2})$/.test(p) || Number(p)>255))
      throw Error('Use four decimal IPv4 octets from 0 to 255, without leading zeros.');
    return parts.reduce((value,p)=>value*256+Number(p),0);
  }
  const dotted = value => [24,16,8,0].map(bits=>Math.floor(value / 2**bits)%256).join('.');
  function calculate(input, probe = '') {
    const parts = String(input).trim().split('/');
    if (parts.length !== 2 || parts[0] !== parts[0].trim() || !/^(0|[1-9]|[12]\d|3[0-2])$/.test(parts[1]))
      throw Error('Enter IPv4/prefix, with a prefix from 0 to 32, such as 10.20.30.40/24.');
    const value = address(parts[0]), prefix = Number(parts[1]);
    const total = 2**(32-prefix), first = Math.floor(value/total)*total, last = first+total-1;
    let checked = null;
    if (String(probe).trim()) {
      try { checked = address(probe); }
      catch { throw Error('Address to check: use four decimal octets from 0 to 255, without leading zeros.'); }
    }
    return {address:dotted(value), prefix, cidr:dotted(first)+'/'+prefix, first:dotted(first), last:dotted(last),
      mask:dotted(2**32-total), wildcard:dotted(total-1), total, normalized:value!==first,
      probe:checked===null?'':dotted(checked), contains:checked===null?null:checked>=first&&checked<=last};
  }
  return {calculate};
})();
