// Validate with the parser, but format tokens so large numbers and duplicate keys survive.
window.JsonTools = {
  tokenize(source) {
    if (!source.trim()) throw new Error('Paste some JSON first.');
    JSON.parse(source);
    return source.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g);
  },
  transform(source, pretty = true) {
    const tokens = window.JsonTools.tokenize(source);
    if (!pretty) return tokens.join('');
    let depth = 0, result = '';
    const line = () => '\n' + '  '.repeat(depth);
    tokens.forEach((token, i) => {
      if (token === '{' || token === '[') {
        result += token;
        depth++;
        if (tokens[i + 1] !== (token === '{' ? '}' : ']')) result += line();
      } else if (token === '}' || token === ']') {
        depth--;
        if (tokens[i - 1] !== (token === '}' ? '{' : '[')) result += line();
        result += token;
      } else if (token === ',') result += ',' + line();
      else if (token === ':') result += ': ';
      else result += token;
    });
    return result;
  }
};
