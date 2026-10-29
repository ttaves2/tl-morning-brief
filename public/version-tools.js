// npm and NuGet version ranges, read locally. The npm half follows node-semver 7.8.4 (the
// copy npm itself uses); the NuGet half follows NuGet.Versioning as shipped in the .NET 10
// SDK. scripts/test-version-tools.mjs pins both with cases checked against those libraries.
globalThis.VersionTools = (() => {
  const LIMIT = 4000;

  // ---- npm: node-semver's own patterns, made bounded the way semver's safeRe makes them ----
  const LDN = '[a-zA-Z0-9-]', NUM = '0|[1-9]\\d*';
  const PREID = `(?:\\d*[a-zA-Z-]${LDN}*|${NUM})`, PREIDLOOSE = `(?:\\d*[a-zA-Z-]${LDN}*|\\d+)`;
  const PRE = `(?:-(${PREID}(?:\\.${PREID})*))`;
  const BUILD = `(?:\\+(${LDN}+(?:\\.${LDN}+)*))`;
  const FULLPLAIN = `v?(${NUM})\\.(${NUM})\\.(${NUM})${PRE}?${BUILD}?`;
  const LOOSEPLAIN = `[v=\\s]*(\\d+)\\.(\\d+)\\.(\\d+)(?:-?(${PREIDLOOSE}(?:\\.${PREIDLOOSE})*))?${BUILD}?`;
  const XID = `${NUM}|x|X|\\*`;
  const XPLAIN = `[v=\\s]*(${XID})(?:\\.(${XID})(?:\\.(${XID})(?:${PRE})?${BUILD}?)?)?`;
  const GTLT = '((?:<|>)?=?)';
  const bounded = s => [['\\s', 1], ['\\d', 256], [LDN, 250]].reduce((v, [token, max]) =>
    v.split(token + '*').join(`${token}{0,${max}}`).split(token + '+').join(`${token}{1,${max}}`), s);
  const rx = (s, flags) => new RegExp(bounded(s), flags);
  const FULL = rx(`^${FULLPLAIN}$`), COMPARATOR = rx(`^${GTLT}\\s*(${FULLPLAIN})$|^$`);
  const XRANGE = rx(`^${GTLT}\\s*${XPLAIN}$`), TILDE = rx(`^(?:~>?)${XPLAIN}$`), CARET = rx(`^(?:\\^)${XPLAIN}$`);
  const HYPHEN = rx(`^\\s*(${XPLAIN})\\s+-\\s+(${XPLAIN})\\s*$`), STAR = rx('(<|>)?=?\\s*\\*');
  const GTE0 = rx('^\\s*>=\\s*0\\.0\\.0\\s*$'), BUILDONE = rx(BUILD), BUILDALL = new RegExp(BUILD, 'g');
  const COMPTRIM = rx(`(\\s*)${GTLT}\\s*(${LOOSEPLAIN}|${XPLAIN})`, 'g');
  const TILDETRIM = rx('(\\s*)(?:~>?)\\s+', 'g'), CARETTRIM = rx('(\\s*)(?:\\^)\\s+', 'g');
  const isX = id => !id || id.toLowerCase() === 'x' || id === '*';

  function semver(text) {
    if (text.length > 256) return null;
    const m = text.trim().match(FULL);
    if (!m || [m[1], m[2], m[3]].some(n => +n > Number.MAX_SAFE_INTEGER)) return null;
    const pre = m[4] ? m[4].split('.').map(id => /^[0-9]+$/.test(id) && +id < Number.MAX_SAFE_INTEGER ? +id : id) : [];
    return {major:+m[1], minor:+m[2], patch:+m[3], pre, version:`${+m[1]}.${+m[2]}.${+m[3]}` + (pre.length ? '-' + pre.join('.') : '')};
  }
  function compareIds(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return a === b ? 0 : a < b ? -1 : 1;
    const an = /^[0-9]+$/.test(a), bn = /^[0-9]+$/.test(b);
    if (an && bn) { a = +a; b = +b; }
    return a === b ? 0 : an && !bn ? -1 : bn && !an ? 1 : a < b ? -1 : 1;
  }
  function compareSemver(a, b) {
    for (const k of ['major', 'minor', 'patch']) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
    if (!a.pre.length || !b.pre.length) return a.pre.length === b.pre.length ? 0 : a.pre.length ? -1 : 1;
    for (let i = 0; ; i++) {
      const x = a.pre[i], y = b.pre[i];
      if (x === undefined && y === undefined) return 0;
      if (y === undefined) return 1;
      if (x === undefined) return -1;
      if (x !== y) return compareIds(x, y);
    }
  }

  function caret(_, M, m, p, pr) {
    if (isX(M)) return '';
    if (isX(m)) return `>=${M}.0.0 <${+M + 1}.0.0-0`;
    if (isX(p)) return M === '0' ? `>=${M}.${m}.0 <${M}.${+m + 1}.0-0` : `>=${M}.${m}.0 <${+M + 1}.0.0-0`;
    const from = `>=${M}.${m}.${p}${pr ? '-' + pr : ''}`;
    if (M !== '0') return `${from} <${+M + 1}.0.0-0`;
    return m === '0' ? `${from} <${M}.${m}.${+p + 1}-0` : `${from} <${M}.${+m + 1}.0-0`;
  }
  function tilde(_, M, m, p, pr) {
    if (isX(M)) return '';
    if (isX(m)) return `>=${M}.0.0 <${+M + 1}.0.0-0`;
    if (isX(p)) return `>=${M}.${m}.0 <${M}.${+m + 1}.0-0`;
    return `>=${M}.${m}.${p}${pr ? '-' + pr : ''} <${M}.${+m + 1}.0-0`;
  }
  function xrange(comp) {
    comp = comp.trim();
    return comp.replace(XRANGE, (ret, gtlt, M, m, p) => {
      if ((isX(M) && !isX(m)) || (isX(m) && p && !isX(p))) return comp;
      const xM = isX(M), xm = xM || isX(m), anyX = xm || isX(p);
      if (gtlt === '=' && anyX) gtlt = '';
      let pr = '';
      if (xM) return gtlt === '>' || gtlt === '<' ? '<0.0.0-0' : '*';
      if (gtlt && anyX) {
        if (xm) m = 0;
        p = 0;
        if (gtlt === '>') { gtlt = '>='; if (xm) { M = +M + 1; m = 0; } else m = +m + 1; }
        else if (gtlt === '<=') { gtlt = '<'; if (xm) M = +M + 1; else m = +m + 1; }
        if (gtlt === '<') pr = '-0';
        return `${gtlt + M}.${m}.${p}${pr}`;
      }
      if (xm) return `>=${M}.0.0 <${+M + 1}.0.0-0`;
      if (anyX) return `>=${M}.${m}.0 <${M}.${+m + 1}.0-0`;
      return ret;
    });
  }
  function hyphen(_, from, fM, fm, fp, fpr, fb, to, tM, tm, tp, tpr) {
    from = isX(fM) ? '' : isX(fm) ? `>=${fM}.0.0` : isX(fp) ? `>=${fM}.${fm}.0` : `>=${from}`;
    to = isX(tM) ? '' : isX(tm) ? `<${+tM + 1}.0.0-0` : isX(tp) ? `<${tM}.${+tm + 1}.0-0`
      : tpr ? `<=${tM}.${tm}.${tp}-${tpr}` : `<=${to}`;
    return `${from} ${to}`.trim();
  }
  const each = (comp, fn) => comp.trim().split(/\s+/).map(fn).join(' ');
  function comparator(comp) {
    const m = comp.trim().split(/\s+/).join(' ').match(COMPARATOR);
    if (!m) throw Error(`npm cannot read "${comp}" as a version comparison.`);
    const op = m[1] === undefined || m[1] === '=' ? '' : m[1];
    if (!m[2]) return {op, v:null, value:''};
    const v = semver(m[2]);
    if (!v) throw Error(`"${m[2]}" is not a valid version (each number must fit in a JavaScript safe integer).`);
    return {op, v, value:op + v.version};
  }
  function comparatorSet(range) {
    range = range.replace(BUILDALL, '').replace(HYPHEN, hyphen)
      .replace(COMPTRIM, '$1$2$3').replace(TILDETRIM, '$1~').replace(CARETTRIM, '$1^');
    const list = range.split(' ').map(c => {
      c = c.replace(BUILDONE, '');
      c = each(c, s => s.replace(CARET, caret));
      c = each(c, s => s.replace(TILDE, tilde));
      c = c.split(/\s+/).map(xrange).join(' ');
      return c.trim().replace(STAR, '');
    }).join(' ').split(/\s+/).map(c => c.trim().replace(GTE0, ''));
    const kept = new Map();
    for (const c of list.map(comparator)) {
      if (c.value === '<0.0.0-0') return [c];
      kept.set(c.value, c);
    }
    if (kept.size > 1) kept.delete('');
    return [...kept.values()];
  }
  function npmRange(text) {
    let sets = text.trim().replace(/\s+/g, ' ').split('||').map(r => comparatorSet(r.trim()));
    if (sets.length > 1) {
      const first = sets[0];
      sets = sets.filter(s => s[0].value !== '<0.0.0-0');
      const any = sets.find(s => s.length === 1 && s[0].value === '');
      if (!sets.length) sets = [first];
      else if (any) sets = [any];
    }
    return sets;
  }
  const passes = (c, v) => {
    if (!c.v) return true;
    const r = compareSemver(v, c.v);
    return {'':r === 0, '>':r > 0, '>=':r >= 0, '<':r < 0, '<=':r <= 0}[c.op];
  };
  const sameCore = (a, b) => a.major === b.major && a.minor === b.minor && a.patch === b.patch;
  // A prerelease matches only through a comparator that names a prerelease of the same x.y.z.
  // "<x.y.z-0" names one but can never admit it, so it is left out of the explanation.
  const namedPre = set => set.filter(c => c.v && c.v.pre.length && !(c.op === '<' && c.v.pre.length === 1 && c.v.pre[0] === 0));

  function sayNpm(c) {
    if (c.value === '') return 'any version';
    if (c.value === '<0.0.0-0') return 'nothing: no version can match';
    const v = c.v.version;
    if (c.op === '<' && c.v.pre.length === 1 && c.v.pre[0] === 0)
      return `below ${c.v.major}.${c.v.minor}.${c.v.patch}, excluding its prereleases`;
    return {'':`exactly ${v}`, '>':`above ${v}`, '>=':`${v} or later`, '<':`below ${v}`, '<=':`${v} or earlier`}[c.op];
  }
  function npm(rangeText, lines) {
    const sets = npmRange(rangeText);
    const normalized = sets.map(s => s.map(c => c.value).join(' ').trim()).join(' || ') || '*';
    const meaning = sets.map(s => {
      const pre = [...new Set(namedPre(s).map(c => `${c.v.major}.${c.v.minor}.${c.v.patch}`))];
      const what = s.map(sayNpm).join(' and ');
      return what[0].toUpperCase() + what.slice(1) + '. ' + (pre.length
        ? `Prereleases of ${pre.join(' and ')} can match; other prereleases never do.`
        : 'Prereleases never match.');
    });
    const rows = lines.map(input => {
      const v = semver(input);
      if (!v) return {input, valid:false, match:false, note:'Not a version npm accepts (it needs major.minor.patch, like 1.2.3).'};
      const inBounds = sets.filter(s => s.every(c => passes(c, v)));
      const match = inBounds.some(s => !v.pre.length || namedPre(s).some(c => sameCore(c.v, v)));
      return {input, valid:true, version:v.version, match,
        note:match ? '' : inBounds.length ? 'Inside the bounds, but npm skips prereleases the range does not name.' : 'Outside the range.'};
    });
    return {normalized, meaning, rows,
      picks:'npm install takes the version tagged latest if it is in range, otherwise usually the highest version in range. Your lockfile then keeps that choice.'};
  }

  // ---- NuGet: NuGetVersion and VersionRange rules, floating versions excluded ----
  const INT_MAX = 2147483647;
  const validPart = (s, leadingZeros) => s.length > 0 && /^[0-9A-Za-z-]+$/.test(s) && (leadingZeros || !/^0\d+$/.test(s));
  function nugetVersion(text) {
    const m = /^([^+-]*)(?:-([^+]*))?(?:\+(.*))?$/s.exec(text.trim());
    if (!m || !/^\d+(?:\.\d+){0,3}$/.test(m[1])) return null;
    const nums = m[1].split('.').map(Number);
    if (nums.some(n => n > INT_MAX)) return null;
    const labels = m[2] === undefined ? [] : m[2].split('.');
    if (!labels.every(l => validPart(l, false))) return null;
    if (m[3] !== undefined && !m[3].split('.').every(l => validPart(l, true))) return null;
    const [major, minor = 0, patch = 0, revision = 0] = nums;
    return {nums:[major, minor, patch, revision], labels,
      version:`${major}.${minor}.${patch}${revision ? '.' + revision : ''}${labels.length ? '-' + labels.join('.') : ''}`};
  }
  const intLabel = s => /^-?\d+$/.test(s) && Math.abs(+s) <= INT_MAX + (s[0] === '-' ? 1 : 0) ? +s : null;
  function compareLabel(a, b) {
    const x = intLabel(a), y = intLabel(b);
    if (x !== null && y !== null) return x === y ? 0 : x < y ? -1 : 1;
    if (x !== null || y !== null) return x !== null ? -1 : 1;
    const p = a.toUpperCase(), q = b.toUpperCase();
    return p === q ? 0 : p < q ? -1 : 1;
  }
  function compareNuget(a, b) {
    for (let i = 0; i < 4; i++) if (a.nums[i] !== b.nums[i]) return a.nums[i] < b.nums[i] ? -1 : 1;
    if (!a.labels.length || !b.labels.length) return a.labels.length === b.labels.length ? 0 : a.labels.length ? -1 : 1;
    for (let i = 0; i < Math.max(a.labels.length, b.labels.length); i++) {
      if (i >= a.labels.length) return -1;
      if (i >= b.labels.length) return 1;
      const r = compareLabel(a.labels[i], b.labels[i]);
      if (r) return r;
    }
    return 0;
  }
  function nugetRange(text) {
    const value = text.trim();
    if (!value) throw Error('Enter a version range.');
    if (value.includes('*')) throw Error('Floating versions (with *) pick the highest matching version at restore time. This page reads fixed versions and ranges only.');
    let minText = value, maxText = null, minInc = true, maxInc = false;
    if (value[0] === '[' || value[0] === '(') {
      minInc = value[0] === '[';
      const end = value[value.length - 1];
      if (end !== ']' && end !== ')') throw Error('A range that opens with [ or ( must close with ] or ).');
      maxInc = end === ']';
      const parts = value.slice(1, -1).split(',');
      if (parts.length > 2) throw Error('A range has at most two versions: [min,max].');
      if (parts.every(p => p === '')) throw Error('A range needs at least one version.');
      if (parts.length === 1 && !(minInc && maxInc)) throw Error('A single version in brackets must be exact: [1.0], not (1.0).');
      [minText, maxText = parts[0]] = parts;
    }
    const read = s => {
      if (s === null || !s.trim()) return null;
      const v = nugetVersion(s);
      if (!v) throw Error(`"${s.trim()}" is not a NuGet version (up to four numbers, then an optional -prerelease).`);
      return v;
    };
    const min = read(minText), max = read(maxText);
    if (min && max) {
      const r = compareNuget(min, max);
      if (r > 0) throw Error('The minimum is above the maximum.');
      if (r === 0 && minInc !== maxInc) throw Error('With the same version at both ends, both brackets must be inclusive: [1.0].');
    }
    return {min, max, minInc:!!min && minInc, maxInc:!!max && maxInc, bare:value[0] !== '[' && value[0] !== '('};
  }
  function nuget(rangeText, lines) {
    const r = nugetRange(rangeText);
    const normalized = `${r.minInc ? '[' : '('}${r.min ? r.min.version : ''}, ${r.max ? r.max.version : ''}${r.maxInc ? ']' : ')'}`;
    const exact = r.min && r.max && r.minInc && r.maxInc && compareNuget(r.min, r.max) === 0;
    const parts = exact ? [`exactly ${r.min.version}`] : [
      r.min && (r.minInc ? `${r.min.version} or later` : `above ${r.min.version}`),
      r.max && (r.maxInc ? `${r.max.version} or earlier` : `below ${r.max.version}`)].filter(Boolean);
    if (!parts.length) parts.push('any version');   // NuGet accepts "[ ,]" as unbounded
    const asksPre = [r.min, r.max].some(v => v && v.labels.length);
    const what = parts.join(' and ');
    const meaning = [what[0].toUpperCase() + what.slice(1) + '.' +
      (r.bare ? ' A bare version is a minimum, not a pin: use [' + r.min.version + '] to pin it.' : '')];
    meaning.push(asksPre
      ? 'This range names a prerelease, so restore considers prereleases as well as stable versions.'
      : 'Prereleases inside the bounds count as in range (2.0.0-beta is below 2.0.0), but restore considers them only if something in your dependency graph asks for a prerelease of this package.');
    const inRange = v => (!r.min || compareNuget(v, r.min) >= (r.minInc ? 0 : 1)) && (!r.max || compareNuget(v, r.max) <= (r.maxInc ? 0 : -1));
    const rows = lines.map(input => {
      const v = nugetVersion(input);
      if (!v) return {input, valid:false, match:false, note:'Not a version NuGet accepts.'};
      const match = inRange(v);
      return {input, valid:true, version:v.version, match,
        note:!match ? 'Outside the range.' : v.labels.length && !asksPre ? 'In range, but restore skips it unless your graph asks for a prerelease.' : ''};
    });
    return {normalized, meaning, rows,
      picks:exact ? 'Restore uses exactly this version.' : 'Restore picks the lowest version in range that your package sources have.'};
  }

  function check(kind, rangeText, versionsText = '') {
    rangeText = String(rangeText); versionsText = String(versionsText);
    if (rangeText.length + versionsText.length > LIMIT) throw Error(`Keep the range and versions under ${LIMIT} characters.`);
    const lines = versionsText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (kind === 'npm') return npm(rangeText, lines);
    if (kind === 'nuget') return nuget(rangeText, lines);
    throw Error('Choose npm or NuGet.');
  }
  return {check, LIMIT};
})();
