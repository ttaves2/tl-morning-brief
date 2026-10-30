// RFC 6901 lookup over source tokens: never round numbers or silently choose duplicate keys.
window.PointerTools = (() => {
  const escape = s => s.replace(/~/g, '~0').replace(/\//g, '~1');
  function parts(pointer) {
    if (pointer.length > 8000) throw Error('Keep the pointer under 8,000 characters.');
    if (pointer.startsWith('#')) {
      try { pointer = decodeURIComponent(pointer.slice(1)); }
      catch { throw Error('The fragment has invalid percent encoding or UTF-8.'); }
    }
    if (!pointer) return [];
    if (!pointer.startsWith('/')) throw Error('A pointer is empty (the root) or starts with /. A fragment starts with #.');
    return pointer.slice(1).split('/').map(token => {
      if (/~(?:[^01]|$)/.test(token)) throw Error('Use ~0 for a tilde and ~1 for a slash in a key.');
      return token.replace(/~1/g, '/').replace(/~0/g, '~');
    });
  }
  function inspect(source, pointer = '') {
    if (source.length > 250000) throw Error('Keep the JSON under 250,000 characters.');
    const tokens = JsonTools.tokenize(source);
    let pos = 0, count = 0;
    function read(depth) {
      if (depth > 128 || ++count > 50000) throw Error('This document is too deeply nested or has too many values (128 levels / 50,000 values).');
      const start = pos, token = tokens[pos++];
      const type = token === '{' ? 'object' : token === '[' ? 'array'
        : token[0] === '"' ? 'string' : token === 'null' ? 'null'
        : token === 'true' || token === 'false' ? 'boolean' : 'number';
      const children = [];
      if (type === 'object' || type === 'array') {
        const end = type === 'object' ? '}' : ']';
        while (tokens[pos] !== end) {
          const key = type === 'object' ? JSON.parse(tokens[pos++]) : String(children.length);
          if (type === 'object') pos++; // colon; the complete JSON was validated first
          children.push({ key, node: read(depth + 1) });
          if (tokens[pos] === ',') pos++;
        }
        pos++;
      }
      return { type, children, start, end: pos };
    }
    let node = read(0);
    const path = parts(pointer);
    for (const key of path) {
      if (node.type === 'array' && !/^(0|[1-9]\d*)$/.test(key))
        throw Error('Array indices must be 0 or a positive integer without leading zeros. The - index has no value to read.');
      if (node.type !== 'array' && node.type !== 'object') throw Error('The pointer continues past a scalar value.');
      const matches = node.children.filter(c => c.key === key);
      if (!matches.length) throw Error(`No member at ${JSON.stringify(key)}.`);
      if (matches.length > 1) throw Error(`Ambiguous member ${JSON.stringify(key)}: this object contains duplicate keys.`);
      node = matches[0].node;
    }
    const canonical = path.map(key => '/' + escape(key)).join('');
    return { pointer: canonical, type: node.type,
      output: JsonTools.transform(tokens.slice(node.start, node.end).join('')),
      childCount: node.children.length,
      children: node.children.slice(0, 200).map(c => ({ key: c.key, type: c.node.type,
        pointer: canonical + '/' + escape(c.key) })),
      parent: path.length ? path.slice(0, -1).map(key => '/' + escape(key)).join('') : null };
  }
  return { inspect, parts };
})();
