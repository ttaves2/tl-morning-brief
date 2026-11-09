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
  },
  lines(source, direction) {
    const LIMIT=1000000, MAX=10000;
    if(typeof source!=='string'||source.length>LIMIT)throw Error('Use at most 1,000,000 input characters.');
    if(source.startsWith('\uFEFF'))throw Error('A JSON Lines conversion must not start with a byte-order mark.');
    const records=[];
    const append=record=>{if(records.length===MAX)throw Error('Use at most 10,000 records per conversion.');records.push(record);};
    if(direction==='to-array'){
      const lines=source.split(/\r?\n/);
      if(lines.at(-1)==='')lines.pop(); // one optional final line terminator, not a blank record
      if(!lines.length)throw Error('Paste at least one JSON Lines record.');
      for(const [index,line] of lines.entries()){
        if(!line.trim())throw Error(`Line ${index+1} is blank. Every record line must contain a JSON value.`);
        let compact;
        try{compact=window.JsonTools.transform(line,false);}catch{throw Error(`Line ${index+1} is not valid JSON. Each record must fit on one physical line.`);}
        append(compact);
      }
      return {output:'[\n'+records.join(',\n')+'\n]',records:records.length,extension:'json'};
    }
    if(direction!=='to-lines')throw Error('Choose JSON Lines to array, or array to JSON Lines.');
    const tokens=window.JsonTools.tokenize(source);
    if(tokens[0]!=='[')throw Error('Paste a top-level JSON array to convert to JSON Lines.');
    let depth=0,start=1;
    for(let i=1;i<tokens.length-1;i++){
      const token=tokens[i];
      if(token==='['||token==='{')depth++;
      else if(token===']'||token==='}')depth--;
      else if(token===','&&depth===0){append(tokens.slice(start,i).join(''));start=i+1;}
    }
    if(tokens.length>2)append(tokens.slice(start,-1).join(''));
    return {output:records.length?records.join('\n')+'\n':'',records:records.length,extension:'jsonl'};
  }
};
