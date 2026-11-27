// pip requirements checker: a requirements.txt (or pip freeze output, or a constraints file) read the way pip reads it, with
// pip's own documentation as the rules. Sources, read 2026-11-27 at pip.pypa.io/en/stable: "Secure installs" (hash-checking
// mode), "Repeatable installs" (pinning), "Requirements File Format" (supported options, environment variables), the pip
// install reference (finding packages: no priority between indexes; --index-url and --extra-index-url), the general options
// (--trusted-host) and "VCS Support" (insecure schemes, refs). Line handling follows pip's req_file.py: lines ending in "\" are
// joined, a "#" at the start or after whitespace starts a comment, and options after a requirement belong to it.
window.PipRequirements = (() => {
  const PIP = "https://pip.pypa.io/en/stable/";
  const SRC = {
    hashes: `${PIP}topics/secure-installs/#hash-checking-mode`,
    algorithms: `${PIP}topics/secure-installs/#hash-algorithms`,
    pinning: `${PIP}topics/repeatable-installs/#pinning-the-package-versions`,
    env: `${PIP}reference/requirements-file-format/#using-environment-variables`,
    finding: `${PIP}cli/pip_install/#finding-packages`,
    extraIndex: `${PIP}cli/pip_install/#install-extra-index-url`,
    trusted: `${PIP}cli/pip/#cmdoption-trusted-host`,
    vcs: `${PIP}topics/vcs-support/#git`
  };
  const COMMENT = /(^|\s+)#.*$/;
  const WEAK = new Set(["md5", "sha1", "sha224"]);
  const NAME = /^([A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)\s*(\[[^\]]*\])?\s*(.*)$/;
  const norm = n => n.toLowerCase().replace(/[-_.]+/g, "-");
  const isUrl = s => /^[a-z][a-z0-9+.-]*:\/\//i.test(s) || /^git\+/i.test(s);
  // Credentials never leave analyze(): every URL shown anywhere goes through this.
  const redact = s => String(s).replace(/(\/\/)[^/@\s]*@/, "$1…@");

  // pip's join_lines + ignore_comments → [{ line, text }] logical lines, numbered by their first physical line.
  function logical(text) {
    const out = [], raw = String(text).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
    let parts = null, first = 0;
    raw.forEach((line, k) => {
      // pip: COMMENT_RE.match(line), anchored at the start, so only a line that begins with "#" (after spaces) ends a join.
      const commentLine = /^\s*#/.test(line);
      if (!line.endsWith("\\") || commentLine) {
        const piece = commentLine ? " " + line : line;
        if (parts) { parts.push(piece); out.push({ line: first, text: parts.join("") }); parts = null; }
        else out.push({ line: k + 1, text: piece });
      } else {
        if (!parts) { parts = []; first = k + 1; }
        parts.push(line.replace(/^\\+|\\+$/g, ""));   // pip: line.strip("\\")
      }
    });
    if (parts) out.push({ line: first, text: parts.join("") });
    return out.map(l => ({ line: l.line, text: l.text.replace(COMMENT, "").trim() })).filter(l => l.text);
  }

  // A URL's credentials: "user:password@" or a lone token. ${VAR} is pip's way to keep them out of the file.
  function credentials(url) {
    const m = /^[a-z][a-z0-9+.-]*:\/\/([^/@?#]+)@/i.exec(url);
    if (!m) return null;
    const userinfo = m[1], [user, ...rest] = userinfo.split(":"), pass = rest.join(":");
    const literal = s => s && !/^\$\{[A-Z0-9_]+\}$/.test(s);
    if (rest.length && literal(pass)) return "a password";
    if (!rest.length && literal(user) && user.length >= 20 && /\d/.test(user)) return "a token as the user name";
    return null;
  }

  function analyze(text) {
    const src = String(text ?? "");
    if (!src.trim()) throw new Error("Paste a requirements.txt, a constraints file or pip freeze output.");
    if (src.length > 500000) throw new Error("Paste under 500,000 characters.");
    const findings = [], rows = [], globals = { index: [], extra: [], links: [], trusted: [], files: [] };
    let requireHashes = false, noRequireHashes = false;
    const add = (level, line, where, msg, url) => findings.push({ level, line, where, text: msg, url });
    const urlCheck = (url, line, where) => {
      const cred = credentials(url);
      if (cred) add("high", line, where, `The URL carries ${cred} in the file (not shown). Put it in an environment variable and write \${NAME} in its place; pip reads ${"${NAME}"} at install time.`, SRC.env);
      // http:// and the VCS forms git+http://, hg+http:// (pip's VCS page: "HTTP is insecure due to lack of TLS").
      if (/^(?:[a-z]+\+)?http:\/\//i.test(url) && !/^(?:[a-z]+\+)?http:\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(url))
        add("high", line, where, `${url.replace(/\/\/[^/@]*@/, "//…@")} is plain HTTP: anyone on the path can swap the packages. Use https.`, SRC.vcs);
    };

    for (const { line, text: l } of logical(src)) {
      // Global options on their own line.
      if (l.startsWith("-") && !/^-e\b|^--editable\b/.test(l)) {
        const m = /^(-i|--index-url|--extra-index-url|-f|--find-links|--trusted-host|-r|--requirement|-c|--constraint)(?:\s*=\s*|\s+)(\S+)/.exec(l);
        if (m) {
          const [opt, value] = [m[1], m[2]];
          if (opt === "-i" || opt === "--index-url") { globals.index.push({ value, line }); urlCheck(value, line, opt); }
          else if (opt === "--extra-index-url") { globals.extra.push({ value, line }); urlCheck(value, line, opt); }
          else if (opt === "-f" || opt === "--find-links") { globals.links.push({ value, line }); if (isUrl(value)) urlCheck(value, line, opt); }
          else if (opt === "--trusted-host") { globals.trusted.push({ value, line }); add("warn", line, opt, `--trusted-host ${value}: pip treats this host as trusted "even though it does not have valid or any HTTPS", so its packages can be replaced in transit. Give the index a valid certificate (or pass --cert) instead.`, SRC.trusted); }
          else globals.files.push({ value, line, opt });
        }
        if (/^--require-hashes\b/.test(l)) requireHashes = true;
        if (/^--no-require-hashes\b/.test(l)) noRequireHashes = true;
        continue;
      }
      // A requirement, with its own options after it (--hash, --config-settings).
      const editable = /^(-e|--editable)\s+/.exec(l);
      const body = editable ? l.slice(editable[0].length) : l;
      const at = body.search(/\s--?[a-z]/);
      // pip splits the line shell-style, so -e "name @ url" loses its quotes.
      const spec = (at < 0 ? body : body.slice(0, at)).trim().replace(/^(["'])(.*)\1$/, "$2"), options = at < 0 ? "" : body.slice(at);
      const hashes = [...options.matchAll(/--hash(?:\s*=\s*|\s+)([a-z0-9]+):([0-9a-f]+)/gi)].map(h => h[1].toLowerCase());
      let name = null, pin = "", source = "index", ref = null, url = null, exactPin = false;
      const direct = /^([A-Za-z0-9][\w.-]*)\s*(?:\[[^\]]*\])?\s*@\s*(\S+)/.exec(spec);
      if (direct) { name = direct[1]; url = direct[2]; }
      else if (isUrl(spec)) { url = spec.replace(/\s*;.*$/, ""); name = (/[#&]egg=([A-Za-z0-9][\w.-]*)/.exec(spec) || [])[1] || null; }
      // pip's _looks_like_path: a path separator anywhere, or a leading "."; plus archives named directly.
      else if (/^(\.|~)|[\\/]/.test(spec.replace(/\s*;.*$/, "")) || /\.(whl|tar\.gz|zip)$/i.test(spec)) { source = "path"; name = spec; pin = "path"; }
      else {
        const m = NAME.exec(spec);
        if (!m) { add("warn", line, spec.slice(0, 40), `pip cannot read this line as a requirement or an option.`, SRC.pinning); continue; }
        name = m[1];
        const versions = m[3].replace(/;.*$/, "").trim().replace(/^\((.*)\)$/, "$1").trim();
        // Anything but a comma-separated list of version clauses ("torch==1 torchvision==2", "pip install x") is not a
        // requirement pip can read: it refuses the file at install time.
        if (versions && !/^(?:~=|===|==|!=|<=|>=|<|>)\s*[A-Za-z0-9.*+!_-]+(?:\s*,\s*(?:~=|===|==|!=|<=|>=|<|>)\s*[A-Za-z0-9.*+!_-]+)*$/.test(versions)) {
          add("warn", line, name, `"${spec.slice(0, 60)}" is not a requirement pip can read (one package per line, versions as ==, >= and the like), so pip refuses the whole file.`, SRC.pinning);
          continue;
        }
        const exact = /(^|,)\s*===?\s*([^,*\s]+)\s*(,|$)/.exec(versions);
        pin = exact ? exact[2] : versions || "any";
        exactPin = !!exact;
      }
      if (url) {
        urlCheck(url, line, name || redact(url).slice(0, 40));
        const vcs = /^(git|hg|svn|bzr)\+([a-z]+):\/\//i.exec(url) || /^(git):\/\//i.exec(url);
        if (vcs) {
          source = vcs[1].toLowerCase();
          const scheme = (vcs[2] || "git").toLowerCase();
          if (source === "git" && (scheme === "git" || /^git:\/\//i.test(url))) add("high", line, name || redact(url), `${redact(url).replace(/[#?].*$/, "")} uses the Git protocol, which pip's docs say "lacks authentication". Use git+https or git+ssh.`, SRC.vcs);
          ref = (/@([^@/#?]+)(?:[#?].*)?$/.exec(url.replace(/^[a-z+]+:\/\/[^/]*/i, "")) || [])[1] || null;
          if (!ref) add("warn", line, name || redact(url), `${name || "This VCS requirement"} installs whatever the default branch holds at install time. Pin a full commit hash (…@<40-character hash>).`, SRC.vcs);
          else if (!/^[0-9a-f]{40}$/i.test(ref)) add(/^[0-9a-f]{7,39}$/i.test(ref) ? "info" : "warn", line, name || redact(url), /^[0-9a-f]{7,39}$/i.test(ref) ? `@${ref} is a short commit hash; pip's docs prefer the full one.` : `@${ref} is a branch or tag, which can move to different code. Pin a full commit hash.`, SRC.vcs);
          pin = ref || "default branch";
        } else { source = "URL"; pin = "URL"; }
      }
      // pip counts == / ===, a URL or a path as pinned (Secure installs: "pinned (either to a URL, filesystem path or using ==)").
      rows.push({ name: name || redact(spec), line, pin, pinned: exactPin || source !== "index", source: editable ? `${source} (editable)` : source, hashes });
    }

    // Hash-checking mode is all or nothing: one --hash (or --require-hashes) and pip insists on hashes and pins everywhere.
    const hashed = rows.filter(r => r.hashes.length), unhashed = rows.filter(r => !r.hashes.length);
    const hashMode = (hashed.length > 0 || requireHashes) && !noRequireHashes;
    if (hashMode && unhashed.length)
      add("high", unhashed[0].line, "hash-checking mode", `${hashed.length ? `${hashed.length} requirement${hashed.length === 1 ? " has" : "s have"} --hash, which turns on hash-checking mode for all` : "--require-hashes is set"}; pip will refuse to install ${unhashed.length === 1 ? unhashed[0].name : `${unhashed.length} without one (${unhashed.slice(0, 5).map(r => r.name).join(", ")}${unhashed.length > 5 ? "…" : ""})`}. Hash every requirement, or pass --no-require-hashes (pip 26.2+) to check only the ones that have hashes.`, SRC.hashes);
    if (hashMode) {
      const loose = rows.filter(r => !r.pinned);
      if (loose.length) add("high", loose[0].line, "hash-checking mode", `Hash-checking mode needs every requirement pinned with ==; ${loose.map(r => `${r.name} (${r.pin})`).slice(0, 5).join(", ")}${loose.length > 5 ? "…" : ""} ${loose.length === 1 ? "is" : "are"} not, so pip refuses the install.`, SRC.hashes);
    }
    const weak = rows.filter(r => r.hashes.some(h => WEAK.has(h)));
    if (weak.length) add("warn", weak[0].line, "--hash", `${weak.map(r => r.name).slice(0, 5).join(", ")}: md5, sha1 and sha224 hashes are excluded by pip "to avoid giving a false sense of security". Use sha256.`, SRC.algorithms);
    if (!hashed.length && !requireHashes && rows.length)
      add("info", rows[0].line, "hash-checking mode", `No hashes. pip's "Secure installs" page recommends --require-hashes with a --hash for every requirement, so a package replaced on the index (or in transit) fails to install instead of running.`, SRC.hashes);
    if (!hashMode) {
      const loose = rows.filter(r => !r.pinned);
      if (loose.length) add("info", loose[0].line, "pins", `${loose.length} of ${rows.length} requirement${rows.length === 1 ? " is" : "s are"} not pinned with == (${loose.slice(0, 6).map(r => r.name).join(", ")}${loose.length > 6 ? "…" : ""}): each install takes whatever is newest that day. pip freeze writes a fully pinned file.`, SRC.pinning);
    }
    // Several indexes: no priority, so the highest version of a name wins wherever it lives.
    for (const e of globals.extra)
      add("warn", e.line, "--extra-index-url", `pip checks every index with no priority and picks the best (usually highest) version, so a package you expect from ${e.value.replace(/\/\/[^/@]*@/, "//…@")} can be replaced by anyone who publishes the same name with a higher version on ${globals.index.length ? "the other index" : "PyPI"} (dependency confusion), and the reverse. Pin and hash every requirement, or serve everything from one index that proxies the others.`, SRC.finding);
    const seen = new Map();
    for (const r of rows) {
      const k = /^(\.|\/|~|[A-Za-z]:)/.test(r.name) ? r.name : norm(r.name);
      // pip's resolver (since 20.3) combines both lines' conditions rather than refusing, so this is about upkeep.
      if (seen.has(k)) add("info", r.line, r.name, `${r.name} is listed twice (also line ${seen.get(k)}). pip applies both lines' conditions together; keep one, so a later edit to one copy does not silently conflict with the other.`, SRC.pinning);
      else seen.set(k, r.line);
    }
    for (const f of globals.files) add("info", f.line, f.opt, `${f.value} is ${/^-c|--constraint/.test(f.opt) ? "a constraints file" : "another requirements file"}; paste it too to check it.`, SRC.pinning);

    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
    return { findings, rows };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, logical, links, SRC };
})();
