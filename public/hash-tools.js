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
  const MANIFEST_LIMIT=128*1024, BATCH_FILES=100, BATCH_LIMIT=100*1024*1024;
  function manifest(input) {
    if(typeof input!=='string'||input.length>MANIFEST_LIMIT)throw Error('Use a SHA-256 manifest of 128 KiB or less.');
    const entries=new Map();
    for(const [index,line] of input.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
      if(!line.trim())continue;
      const m=/^([a-f0-9]{64}) ([ *])(.+)$/i.exec(line);
      if(!m)throw Error(`Line ${index+1}: use 64 hexadecimal characters, a space, a space or *, then a filename. Escaped and tagged formats are not supported.`);
      const name=m[3];
      if(name==='.'||name==='..'||/[\\/\u0000-\u001f\u007f]/.test(name))throw Error(`Line ${index+1}: use filenames only, without directory paths, escapes or control characters.`);
      if(entries.has(name))throw Error(`Line ${index+1}: duplicate filename. Each file must have one expected checksum.`);
      entries.set(name,m[1].toLowerCase());
      if(entries.size>BATCH_FILES)throw Error('Use at most 100 manifest entries per batch.');
    }
    if(!entries.size)throw Error('Paste at least one SHA-256 checksum and filename.');
    return entries;
  }
  async function verifyManifest(input, selection, isCurrent=()=>true) {
    const wanted=manifest(input), files=Array.from(selection||[]), chosen=new Map();
    if(!files.length)throw Error('Choose local files to compare with the manifest.');
    if(files.length>BATCH_FILES)throw Error('Choose at most 100 files per batch.');
    let total=0;
    for(const f of files){
      if(!f||typeof f.name!=='string'||!Number.isSafeInteger(f.size)||f.size<0||typeof f.arrayBuffer!=='function')throw Error('Choose valid local files.');
      if(chosen.has(f.name))throw Error('Selected files have duplicate filenames. Choose one file per name.');
      if(f.size>LIMIT)throw Error(TOO_LARGE);
      total+=f.size;chosen.set(f.name,f);
    }
    if(total>BATCH_LIMIT)throw Error('Choose files totaling 100 MiB or less per batch.');
    const rows=[];
    for(const [name,expected] of wanted){
      if(!isCurrent())return null;
      const f=chosen.get(name);
      if(!f){rows.push({name,state:'missing',expected});continue;}
      try{
        const result=await file(f);
        if(!isCurrent())return null;
        rows.push({name,state:result.hex===expected?'match':'different',expected,actual:result.hex,bytes:result.bytes});
      }catch(e){if(!isCurrent())return null;rows.push({name,state:'error',expected,error:e.message||'Could not read this file.'});}
    }
    for(const [name] of chosen)if(!wanted.has(name))rows.push({name,state:'unlisted'});
    const counts=Object.fromEntries(['match','different','missing','unlisted','error'].map(s=>[s,rows.filter(r=>r.state===s).length]));
    return {rows,counts};
  }
  return {LIMIT, text, file, compare, jobs, manifest, verifyManifest, MANIFEST_LIMIT, BATCH_FILES, BATCH_LIMIT};
})();
