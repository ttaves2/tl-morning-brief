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
  function split(input, target) {
    const base=calculate(input), text=String(target).trim();
    if (!/^(0|[1-9]|[12]\d|3[0-2])$/.test(text) || Number(text)<base.prefix)
      throw Error(`Choose a child prefix from ${base.prefix} to 32. A smaller prefix would expand the network.`);
    const prefix=Number(text), count=2**(prefix-base.prefix), size=2**(32-prefix), first=address(base.first);
    const rows=Array.from({length:Math.min(count,256)},(_,i)=>({cidr:dotted(first+i*size)+'/'+prefix,
      first:dotted(first+i*size),last:dotted(first+(i+1)*size-1),total:size}));
    return {network:base.cidr,count,rows,remaining:count-rows.length};
  }
  function covering(firstInput,lastInput) {
    const first=address(firstInput), last=address(lastInput);
    if(first>last)throw Error('The first address must be less than or equal to the last address.');
    let prefix=32;
    while(prefix && Math.floor(first/2**(32-prefix))!==Math.floor(last/2**(32-prefix)))prefix--;
    const range=calculate(dotted(first)+'/'+prefix), requested=last-first+1;
    const exact = [];
    // At each boundary, any exact cover must start with this aligned block or subdivide it.
    for (let start = first; start <= last;) {
      let size = 1, blockPrefix = 32;
      while (start % (size * 2) === 0 && size * 2 <= last - start + 1) {
        size *= 2;
        blockPrefix--;
      }
      exact.push(dotted(start) + '/' + blockPrefix);
      start += size;
    }
    return {...range,requested,extra:range.total-requested,exact};
  }
  return {calculate,split,covering};
})();
