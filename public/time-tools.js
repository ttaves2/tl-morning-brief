window.TimeTools = (() => {
  const MIN = -62135596800000n; // 0001-01-01T00:00:00Z
  const MAX = 253402300799999n; // 9999-12-31T23:59:59.999Z

  function result(value) {
    if (value < MIN || value > MAX) throw new Error('Use a timestamp between years 0001 and 9999.');
    const ms = Number(value), absolute = value < 0n ? -value : value;
    const fraction = String(absolute % 1000n).padStart(3, '0').replace(/0+$/, '');
    return {
      iso: new Date(ms).toISOString(),
      milliseconds: String(ms),
      seconds: `${value < 0n ? '-' : ''}${absolute / 1000n}${fraction ? '.' + fraction : ''}`
    };
  }

  function convert(input, unit) {
    const text = input.trim();
    if (!text) throw new Error('Enter a timestamp first.');
    if (unit === 'seconds') {
      if (!/^-?\d+(?:\.\d{1,3})?$/.test(text))
        throw new Error('Unix seconds must be a number with at most three decimal places.');
      const [whole, fraction = ''] = text.replace(/^-/, '').split('.');
      return result((BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'))) * (text.startsWith('-') ? -1n : 1n));
    }
    if (unit === 'milliseconds') {
      if (!/^-?\d+$/.test(text)) throw new Error('Unix milliseconds must be a whole number.');
      return result(BigInt(text));
    }
    if (unit !== 'iso') throw new Error('Choose an input format.');
    const parts = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?([Zz]|[+-]\d{2}:\d{2})$/.exec(text);
    if (!parts) throw new Error('Use YYYY-MM-DDTHH:mm:ss with Z or an explicit offset, such as -05:00. Up to three fractional digits are supported.');
    const [, y, m, d, h, min, s, fraction = '', zone] = parts;
    const year = Number(y), month = Number(m), day = Number(d);
    const hour = Number(h), minute = Number(min), second = Number(s);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hour, minute, second, Number(fraction.padEnd(3, '0')));
    if (year < 1 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59 ||
        date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
      throw new Error('That calendar date or time does not exist.');
    let offset = 0;
    if (!/^[Zz]$/.test(zone)) {
      const hours = Number(zone.slice(1, 3)), minutes = Number(zone.slice(4));
      if (hours > 23 || minutes > 59) throw new Error('That UTC offset is invalid.');
      offset = (hours * 60 + minutes) * 60000 * (zone[0] === '+' ? 1 : -1);
    }
    return result(BigInt(date.getTime() - offset));
  }
  function difference(startInput,startUnit,endInput,endUnit) {
    const labeled=(input,unit,label)=>{try{return convert(input,unit);}catch(e){throw Error(label+': '+e.message);}};
    const start=labeled(startInput,startUnit,'Start'),end=labeled(endInput,endUnit,'End');
    const delta=BigInt(end.milliseconds)-BigInt(start.milliseconds),negative=delta<0n,absolute=negative?-delta:delta;
    const sign=negative?'-':'',fraction=String(absolute%1000n).padStart(3,'0');
    return {start:start.iso,end:end.iso,milliseconds:String(delta),
      seconds:sign+String(absolute/1000n)+(absolute%1000n?'.'+fraction.replace(/0+$/,''):''),
      duration:`${negative?'-(':''}${absolute/86400000n}d ${absolute/3600000n%24n}h ${absolute/60000n%60n}m ${absolute/1000n%60n}.${fraction}s${negative?')':''}`,
      order:delta===0n?'same':negative?'earlier':'later'};
  }
  return {convert,difference};
})();
