// sshd_config checker. Sources, read 2026-11-09: the sshd_config(5) manual (man.openbsd.org, and openssh-portable's copy for
// the portable-only UsePAM), openssh-portable's servconf.h keyword table (master 1d28115: which keywords exist, which may appear
// in a Match block, deprecated names and aliases) and servconf.c (first value wins; Match and Include handling; fatal errors),
// OpenSSH's release notes (10.0 and 10.6p2) and legacy-options page, and Alpine's 5 November advisory for CVE-2026-123158.
// Only the pasted text is read: files named by Include are not.
window.SshdConfig = (() => {
  const MAN = "https://man.openbsd.org/sshd_config";
  const SRC = {
    man: MAN,
    portable: "https://github.com/openssh/openssh-portable/blob/master/sshd_config.5",
    keywords: "https://github.com/openssh/openssh-portable/blob/master/servconf.h",
    sshd: "https://man.openbsd.org/sshd#T",
    legacy: "https://www.openssh.org/legacy.html",
    notes: "https://www.openssh.org/releasenotes.html",
    sshole: "https://alpinelinux.org/posts/2026-11-05-openssh-password-authentication-bypass/"
  };
  const at = kw => `${MAN}#${kw}`;

  // servconf.h: keywords that may only appear in the global section (SSHCFG_GLOBAL) and those allowed in a Match block (SSHCFG_ALL).
  const GLOBAL = "AddressFamily Ciphers Compression FingerprintHash GSSAPICleanupCredentials GSSAPIDelegateCredentials GSSAPIStrictAcceptorCheck HostCertificate HostKey HostKeyAgent HostKeyAlgorithms IgnoreUserKnownHosts KerberosGetAFSToken KerberosOrLocalPasswd KerberosTicketCleanup KexAlgorithms ListenAddress LoginGraceTime MACs MaxStartups ModuliFile PermitUserEnvironment PerSourceMaxStartups PerSourceNetBlockSize PerSourcePenalties PerSourcePenaltyExemptList PidFile Port PrintLastLog PrintMotd SecurityKeyProvider SshdAuthPath SshdSessionPath StrictModes SyslogFacility TCPKeepAlive UseDNS UsePAM VersionAddendum WarnWeakCrypto XAuthLocation".split(" ");
  const MATCHABLE = "AcceptEnv AgentSocketPath AllowAgentForwarding AllowGroups AllowStreamLocalForwarding AllowTcpForwarding AllowUsers AuthenticationMethods AuthorizedKeysCommand AuthorizedKeysCommandUser AuthorizedKeysFile AuthorizedPrincipalsCommand AuthorizedPrincipalsCommandUser AuthorizedPrincipalsFile Banner CASignatureAlgorithms ChannelTimeout ChrootDirectory ClientAliveCountMax ClientAliveInterval DenyGroups DenyUsers DisableForwarding ExposeAuthInfo ForceCommand GatewayPorts GSSAPIAuthentication HostbasedAcceptedAlgorithms HostbasedAuthentication HostbasedUsesNameFromPacketOnly IgnoreRhosts Include IPQoS KbdInteractiveAuthentication KerberosAuthentication LogLevel LogVerbose MaxAuthTries MaxSessions PAMServiceName PasswordAuthentication PermitEmptyPasswords PermitListen PermitOpen PermitRootLogin PermitTTY PermitTunnel PermitUserRC PubkeyAcceptedAlgorithms PubkeyAuthentication PubkeyAuthOptions RDomain RefuseConnection RekeyLimit RequiredRSASize RevokedKeys SetEnv StreamLocalBindMask StreamLocalBindUnlink Subsystem TrustedUserCAKeys UnusedConnectionTimeout X11DisplayOffset X11Forwarding X11UseLocalhost".split(" ");
  // Accepted with a "Deprecated option" log line and otherwise ignored (Protocol is ignored silently).
  const DEPRECATED = "ServerKeyBits KeyRegenerationInterval RHostsAuthentication RhostsRSAAuthentication RSAAuthentication CheckMail UseLogin VerifyReverseMapping ReverseMappingCheck AuthorizedKeysFile2 UsePrivilegeSeparation KerberosTgtPassing AFSTokenPassing Protocol".split(" ");
  const ALIASES = { HostDSAKey: "HostKey", HostBasedAcceptedKeyTypes: "HostbasedAcceptedAlgorithms", PubkeyAcceptedKeyTypes: "PubkeyAcceptedAlgorithms",
    DSAAuthentication: "PubkeyAuthentication", ChallengeResponseAuthentication: "KbdInteractiveAuthentication", SKeyAuthentication: "KbdInteractiveAuthentication", KeepAlive: "TCPKeepAlive" };
  // Keywords that may repeat: every instance counts (servconf.c). Everything else: the first obtained value is used.
  const MULTI = new Set(["port", "listenaddress", "hostkey", "hostcertificate", "acceptenv", "allowusers", "denyusers", "allowgroups", "denygroups", "subsystem", "include", "match"]);
  const CANON = new Map([...GLOBAL, ...MATCHABLE, "Match", ...DEPRECATED, ...Object.keys(ALIASES)].map(k => [k.toLowerCase(), k]));
  // Old names and deprecated keywords keep their own scope in servconf.h; these are the ones allowed in a Match block.
  const IN_MATCH = new Set([...MATCHABLE, "HostBasedAcceptedKeyTypes", "PubkeyAcceptedKeyTypes", "ChallengeResponseAuthentication", "SKeyAuthentication",
    "RhostsRSAAuthentication", "RSAAuthentication", "AuthorizedKeysFile2"].map(k => k.toLowerCase()));

  // sshd_config(5) defaults for the settings the table shows.
  const DEFAULTS = { PasswordAuthentication: "yes", KbdInteractiveAuthentication: "yes", UsePAM: "no", PermitRootLogin: "prohibit-password",
    PermitEmptyPasswords: "no", PubkeyAuthentication: "yes", AuthenticationMethods: "any", PermitUserEnvironment: "no", StrictModes: "yes",
    HostbasedAuthentication: "no", IgnoreRhosts: "yes", X11Forwarding: "no", AllowTcpForwarding: "yes", AllowAgentForwarding: "yes",
    GatewayPorts: "no", PermitTunnel: "no", DisableForwarding: "no", MaxAuthTries: "6", LogLevel: "INFO" };
  const TABLE = Object.keys(DEFAULTS);

  // sshd_config(5): supported and default algorithm lists (OpenSSH 10.6).
  const ALGS = {
    Ciphers: {
      supported: "3des-cbc aes128-cbc aes192-cbc aes256-cbc aes128-ctr aes192-ctr aes256-ctr aes128-gcm@openssh.com aes256-gcm@openssh.com chacha20-poly1305@openssh.com",
      defaults: "chacha20-poly1305@openssh.com aes128-gcm@openssh.com aes256-gcm@openssh.com aes128-ctr aes192-ctr aes256-ctr", spec: "cipher spec" },
    MACs: {
      supported: "hmac-md5 hmac-md5-96 hmac-sha1 hmac-sha1-96 hmac-sha2-256 hmac-sha2-512 umac-64@openssh.com umac-128@openssh.com hmac-md5-etm@openssh.com hmac-md5-96-etm@openssh.com hmac-sha1-etm@openssh.com hmac-sha1-96-etm@openssh.com hmac-sha2-256-etm@openssh.com hmac-sha2-512-etm@openssh.com umac-64-etm@openssh.com umac-128-etm@openssh.com",
      defaults: "umac-64-etm@openssh.com umac-128-etm@openssh.com hmac-sha2-256-etm@openssh.com hmac-sha2-512-etm@openssh.com hmac-sha1-etm@openssh.com umac-64@openssh.com umac-128@openssh.com hmac-sha2-256 hmac-sha2-512 hmac-sha1", spec: "mac spec" },
    KexAlgorithms: {
      supported: "curve25519-sha256 curve25519-sha256@libssh.org diffie-hellman-group1-sha1 diffie-hellman-group14-sha1 diffie-hellman-group14-sha256 diffie-hellman-group16-sha512 diffie-hellman-group18-sha512 diffie-hellman-group-exchange-sha1 diffie-hellman-group-exchange-sha256 ecdh-sha2-nistp256 ecdh-sha2-nistp384 ecdh-sha2-nistp521 mlkem768nistp256-sha256 mlkem768x25519-sha256 sntrup761x25519-sha512 sntrup761x25519-sha512@openssh.com",
      defaults: "mlkem768x25519-sha256 sntrup761x25519-sha512 sntrup761x25519-sha512@openssh.com curve25519-sha256 curve25519-sha256@libssh.org ecdh-sha2-nistp256 ecdh-sha2-nistp384 ecdh-sha2-nistp521", spec: "KexAlgorithms" }
  };
  for (const a of Object.values(ALGS)) { a.supported = new Set(a.supported.split(" ")); a.defaults = new Set(a.defaults.split(" ")); }
  const SIG_DEFAULTS = new Set("ssh-ed25519-cert-v01@openssh.com ecdsa-sha2-nistp256-cert-v01@openssh.com ecdsa-sha2-nistp384-cert-v01@openssh.com ecdsa-sha2-nistp521-cert-v01@openssh.com sk-ssh-ed25519-cert-v01@openssh.com sk-ecdsa-sha2-nistp256-cert-v01@openssh.com webauthn-sk-ecdsa-sha2-nistp256-cert-v01@openssh.com rsa-sha2-512-cert-v01@openssh.com rsa-sha2-256-cert-v01@openssh.com ssh-mldsa44-ed25519-cert ssh-ed25519 ecdsa-sha2-nistp256 ecdsa-sha2-nistp384 ecdsa-sha2-nistp521 sk-ssh-ed25519@openssh.com sk-ecdsa-sha2-nistp256@openssh.com webauthn-sk-ecdsa-sha2-nistp256@openssh.com rsa-sha2-512 rsa-sha2-256 ssh-mldsa44-ed25519".split(" "));
  const PQ = ["mlkem768x25519-sha256", "mlkem768nistp256-sha256", "sntrup761x25519-sha512", "sntrup761x25519-sha512@openssh.com"];
  const AUTH_KEYS = ["PasswordAuthentication", "KbdInteractiveAuthentication", "UsePAM", "PermitRootLogin", "PermitEmptyPasswords", "PubkeyAuthentication", "AuthenticationMethods"];

  const lc = s => String(s).toLowerCase();
  const list = a => a.length <= 6 ? a.join(", ") : `${a.slice(0, 6).join(", ")} and ${a.length - 6} more`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  // One line as servconf.c reads it: keyword, then arguments split on whitespace with quotes; a token starting with # ends the line.
  function split(line) {
    const m = /^\s*([^\s=]+)(?:\s*=\s*|\s+)?(.*)$/.exec(line);
    if (!m || m[1].startsWith("#")) return null;
    const args = [];
    const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let t;
    while ((t = re.exec(m[2]))) {
      if (t[3] !== undefined && t[3].startsWith("#")) break;
      args.push(t[1] ?? t[2] ?? t[3]);
    }
    return { keyword: m[1], args };
  }

  function analyze(text) {
    const src = String(text || "").replace(/^﻿/, "");
    if (!src.trim()) throw new Error("Paste an sshd_config, or the output of sshd -T.");
    const lines = src.split(/\r\n|\r|\n/);
    if (lines.length > 5000) throw new Error(`That is ${lines.length} lines; an sshd_config this long is not one file. Paste at most 5,000 lines.`);
    const findings = [];
    const add = (level, where, msg, url) => findings.push({ level, where, text: msg, url });
    // Blocks: [0] is the global section; each Match line starts a new one that runs to the next Match or the end of the file.
    const blocks = [{ match: null, line: 0, set: new Map() }];
    const includes = [];
    let directives = 0, unknown = 0;
    const templated = [], template = /\{\{|\{%|\{#|<%|\$\{/.test(src);
    lines.forEach((raw, i) => {
      const n = i + 1, p = split(raw);
      if (!p) return;
      directives++;
      // A template (Jinja, Go, ERB, envsubst): placeholders are not values, so those lines are left out.
      if (/\{\{|\{%|\{#|<%|\$\{/.test(raw)) { templated.push(n); return; }
      const key = lc(p.keyword), canon = CANON.get(key);
      const current = blocks[blocks.length - 1];
      const where = `line ${n}`;
      if (!canon) {
        unknown++;
        if (template) return;
        add("warn", where, `${p.keyword} is not a keyword of upstream OpenSSH's sshd, which stops with "Bad configuration option" and does not start. Distributions sometimes patch in their own keywords; if this is one, your system's sshd_config(5) lists it. Otherwise it is a typo or an option from another program.`, SRC.keywords);
        return;
      }
      if (!p.args.length) { add("high", where, `${canon} has no value: sshd reports "no argument after keyword" and does not start.`, SRC.man); return; }
      if (key === "match") {
        blocks.push({ match: p.args.join(" "), line: n, set: new Map() });
        return;
      }
      // At startup sshd parses every Match block as inactive except "Match all", and a global-only keyword in an inactive block
      // is fatal. After "Match all" it is accepted and applies globally (servconf.c: match_cfg_line with no connection).
      const matchAll = !!current.match && /^all\s*(#.*)?$/i.test(current.match);
      const block = current.match && !IN_MATCH.has(key) && matchAll ? blocks[0] : current;
      if (block.match && !IN_MATCH.has(key)) {
        add("high", where, `${canon} comes after "Match ${block.match}" on line ${block.line}, so it belongs to that block, and ${canon} is not allowed in a Match block: sshd stops with "Directive '${canon}' is not allowed within a Match block" and does not start. A Match block runs to the next Match line or the end of the file, so global settings go above the first Match, or after a "Match all" line.`, at("Match"));
        return;
      }
      if (DEPRECATED.includes(canon)) {
        add("info", where, canon === "Protocol" ? "Protocol is ignored: OpenSSH speaks only SSH protocol 2. Delete the line." : `${canon} is a deprecated option: sshd logs a warning and ignores it. Delete the line.`, SRC.keywords);
        return;
      }
      const name = ALIASES[canon] || canon;
      if (ALIASES[canon]) add("info", where, `${canon} is an old name for ${name}; it still works, but ${name} is the name sshd_config(5) documents.`, at(name));
      if (key === "include") { includes.push({ line: n, args: p.args, block }); return; }
      const k = lc(name);
      if (!MULTI.has(k) && block.set.has(k)) {
        const first = block.set.get(k);
        if (!template && lc(first.args.join(" ")) !== lc(p.args.join(" ")))
          add("warn", where, `${name} ${p.args.join(" ")} is ignored: line ${first.line} already set ${name} ${first.args.join(" ")}${block.match ? " in this Match block" : ""}, and for each keyword "the first obtained value will be used".`, at(name));
        return;
      }
      if (!block.set.has(k)) block.set.set(k, { name, args: p.args, line: n });
    });
    if (!directives) throw new Error("No settings found: every line is blank or a comment.");
    if (unknown > directives / 2) throw new Error(`Most lines are not sshd keywords (${unknown} of ${directives}). Is this an sshd_config? ssh_config (the client's file) uses different keywords.`);

    if (templated.length) add("info", `line ${templated[0]}`, `This looks like a template: ${plural(templated.length, "line")} with {{ }}, {% %}, <% %> or \${ } placeholders ${templated.length === 1 ? "is" : "are"} not judged, and anything they set counts as unset here. Unknown keywords and repeated settings are not reported either, since template code and branches produce both. Paste the rendered file for a full check.`, SRC.man);
    const global = blocks[0].set;
    const val = (set, name) => set.get(lc(name));
    const eff = name => { const v = val(global, name); return v ? lc(v.args[0]) : DEFAULTS[name]; };
    const from = name => { const v = val(global, name); return v ? `line ${v.line}` : "default"; };

    // Include: what is not seen, and settings an earlier Include can override.
    for (const inc of includes) {
      const later = AUTH_KEYS.map(k => val(inc.block.set, k)).filter(v => v && v.line > inc.line);
      if (later.length) add("warn", `line ${inc.line}`, `Include ${inc.args.join(" ")} is read before ${later.map(v => `${v.name} on line ${v.line}`).join(", ")}, and the first value wins, so a file it includes that sets ${later.length === 1 ? "it" : "any of them"} overrides this file. Its files are not shown here: run sshd -T (as root) to see the values sshd actually uses.`, SRC.sshd);
      else add("info", `line ${inc.line}`, `Include ${inc.args.join(" ")}${inc.block.match ? ` (inside Match ${inc.block.match})` : ""}: the files it names are not shown here, and they can set anything this file leaves unset. Paste them too, or run sshd -T (as root) for the values sshd actually uses.`, at("Include"));
    }

    // Passwords: PasswordAuthentication, or keyboard-interactive through PAM.
    const authMethods = val(global, "AuthenticationMethods");
    const keyRequired = authMethods && lc(authMethods.args[0]) !== "any" && authMethods.args.every(l => lc(l).split(",").includes("publickey"));
    const pam = eff("UsePAM") === "yes";
    const passwordOn = eff("PasswordAuthentication") === "yes", kbdPam = pam && eff("KbdInteractiveAuthentication") === "yes";
    if (keyRequired && (passwordOn || kbdPam))
      add("info", "AuthenticationMethods", `Passwords are accepted, but AuthenticationMethods (line ${authMethods.line}) requires publickey in every list, so a password alone does not log anyone in.`, at("AuthenticationMethods"));
    else {
      if (passwordOn)
        add("warn", "PasswordAuthentication", `Password logins are on (${from("PasswordAuthentication") === "default" ? "not set, and the default is yes" : `line ${val(global, "PasswordAuthentication").line}`}). If everyone logs in with a key, set PasswordAuthentication no.${pam ? "" : ` PAM is off${val(global, "UsePAM") ? "" : " (UsePAM defaults to no)"}: on Alpine and other musl-based systems that is the configuration CVE-2026-123158 ("SSHole") needs, where a long password logs into accounts that have no password. OpenSSH 10.6p2 fixes it; restart sshd after updating.`}`, pam ? at("PasswordAuthentication") : SRC.sshole);
      if (kbdPam)
        add("warn", "KbdInteractiveAuthentication", `UsePAM is yes and KbdInteractiveAuthentication is ${from("KbdInteractiveAuthentication") === "default" ? "not set (default yes)" : "yes"}, so PAM can still ask for a password${passwordOn ? "" : " even though PasswordAuthentication is no"}. sshd_config(5) says to disable either PasswordAuthentication or KbdInteractiveAuthentication when PAM is on; for key-only logins, set both to no.`, SRC.portable);
    }
    const anyPassword = !keyRequired && (passwordOn || kbdPam);
    const matchPassword = blocks.slice(1).some(b => lc(val(b.set, "PasswordAuthentication")?.args[0] ?? "") === "yes");

    // Rules that apply to the global section and to each Match block alike.
    const scoped = (set, scope, inMatch) => {
      const v = n => val(set, n), w = n => inMatch ? `${scope}, line ${v(n).line}` : `line ${v(n).line}`;
      const root = v("PermitRootLogin");
      if (root && lc(root.args[0]) === "yes")
        add(anyPassword || inMatch ? "high" : "warn", w("PermitRootLogin"), `PermitRootLogin yes${inMatch ? ` for connections matching ${scope.slice(6)}` : ""} lets root log in with any method${anyPassword || inMatch ? ", passwords included" : ""}. The default, prohibit-password, allows root only with a key; no is stricter still.`, at("PermitRootLogin"));
      if (root && lc(root.args[0]) === "without-password") add("info", w("PermitRootLogin"), "without-password is the deprecated name for prohibit-password; it behaves the same.", at("PermitRootLogin"));
      const empty = v("PermitEmptyPasswords");
      if (empty && lc(empty.args[0]) === "yes") add("high", w("PermitEmptyPasswords"), "PermitEmptyPasswords yes lets accounts with an empty password log in with no password at all, whenever password logins are allowed.", at("PermitEmptyPasswords"));
      if (inMatch) {
        const pw = v("PasswordAuthentication");
        if (pw && lc(pw.args[0]) === "yes" && eff("PasswordAuthentication") === "no")
          add("warn", w("PasswordAuthentication"), `Password logins are off globally but on for connections matching ${scope.slice(6)}.${pam ? "" : " PAM is off, so on Alpine and other musl systems these connections are exposed to CVE-2026-123158 (\"SSHole\") until OpenSSH is 10.6p2 or later."}`, pam ? at("PasswordAuthentication") : SRC.sshole);
      }
      const ign = v("IgnoreRhosts"), hb = v("HostbasedAuthentication");
      if (ign && lc(ign.args[0]) !== "yes" && (hb ? lc(hb.args[0]) === "yes" : eff("HostbasedAuthentication") === "yes"))
        add("warn", w("IgnoreRhosts"), `IgnoreRhosts ${ign.args[0]} lets users' own ${lc(ign.args[0]) === "shosts-only" ? ".shosts" : ".rhosts and .shosts"} files grant host-based logins.`, at("IgnoreRhosts"));
      if (hb && lc(hb.args[0]) === "yes") add("info", w("HostbasedAuthentication"), "Host-based authentication is on: a trusted client host vouches for its users, so a compromise of that host is a compromise of these accounts.", at("HostbasedAuthentication"));
      const x11 = v("X11Forwarding");
      if (x11 && lc(x11.args[0]) === "yes") add("info", w("X11Forwarding"), "X11 forwarding is on. sshd_config(5): the client's X11 display can be exposed to attack when a client requests forwarding. Turn it off unless people run graphical programs over SSH.", at("X11Forwarding"));
      const gw = v("GatewayPorts");
      if (gw && lc(gw.args[0]) !== "no") add("info", w("GatewayPorts"), `GatewayPorts ${gw.args[0]} lets remote port forwards listen on non-loopback addresses, so other hosts can connect to ports users forward.`, at("GatewayPorts"));
      const tun = v("PermitTunnel");
      if (tun && lc(tun.args[0]) !== "no") add("info", w("PermitTunnel"), `PermitTunnel ${tun.args[0]} allows tun device forwarding: users can bridge networks through this host.`, at("PermitTunnel"));
      const log = v("LogLevel");
      if (log && lc(log.args[0]).startsWith("debug")) add("info", w("LogLevel"), `LogLevel ${log.args[0]}: sshd_config(5) says debug logging "violates the privacy of users and is not recommended".`, at("LogLevel"));
      for (const n of ["HostKeyAlgorithms", "PubkeyAcceptedAlgorithms", "CASignatureAlgorithms", "HostbasedAcceptedAlgorithms"]) if (v(n)) signatures(v(n), w(n));
    };
    const signatures = (s, where) => {
      const spec = s.args[0], op = /^[-+^]/.test(spec) ? spec[0] : "";
      if (op === "-") return;
      const names = spec.slice(op ? 1 : 0).split(",").filter(Boolean);
      const dss = names.filter(x => /^ssh-dss/.test(x)), legacy = names.filter(x => !/[*?!]/.test(x) && !/^ssh-dss/.test(x) && !SIG_DEFAULTS.has(x));
      if (dss.length) add("warn", where, `${s.name} names ${dss.join(", ")}: OpenSSH 10.0 removed DSA entirely, so these keys no longer work. Replace them (ssh-keygen -t ed25519).`, SRC.notes);
      if (legacy.length) add("warn", where, `${s.name} ${op === "+" ? "adds" : "includes"} ${list(legacy)}, which ${legacy.length === 1 ? "is" : "are"} not in OpenSSH's default list${legacy.some(x => /^ssh-rsa/.test(x)) ? " (ssh-rsa is RSA signed with SHA-1)" : ""}. OpenSSH disables by default only algorithms it recommends against; upgrade the other side and remove ${legacy.length === 1 ? "it" : "them"}.`, SRC.legacy);
    };
    scoped(global, "global", false);
    for (const b of blocks.slice(1)) scoped(b.set, `Match ${b.match}`, true);

    // Global-only settings.
    const env = val(global, "PermitUserEnvironment");
    if (env && lc(env.args[0]) !== "no") add("warn", `line ${env.line}`, `PermitUserEnvironment ${env.args[0]} lets users set environment variables through ~/.ssh/environment and authorized_keys. sshd_config(5): this "may enable users to bypass access restrictions in some configurations using mechanisms such as LD_PRELOAD".`, at("PermitUserEnvironment"));
    const strict = val(global, "StrictModes");
    if (strict && lc(strict.args[0]) === "no") add("warn", `line ${strict.line}`, "StrictModes no: sshd stops checking that users' home directories and key files are not writable by others, so another local user who can write to them can add a key.", at("StrictModes"));

    // Host keys: OpenSSH 10.0 removed DSA, so a DSA host key (ssh_host_dsa_key by convention) can no longer be used.
    for (const [i, raw] of lines.entries()) {
      const p = split(raw);
      if (p && !templated.includes(i + 1) && lc(p.keyword) === "hostkey" && /(^|[/_])dsa_key(\.pub)?$/i.test(p.args[0] || ""))
        add("info", `line ${i + 1}`, `HostKey ${p.args[0]} is by its name a DSA key. OpenSSH 10.0 removed DSA, so sshd cannot use it; delete the line.`, SRC.notes);
    }

    // Ciphers, MACs and key exchange.
    for (const [name, a] of Object.entries(ALGS)) {
      const s = val(global, name);
      if (!s) continue;
      const spec = s.args[0], op = /^[-+^]/.test(spec) ? spec[0] : "", names = spec.slice(op ? 1 : 0).split(",").filter(Boolean);
      if (spec.includes("$")) continue; // an environment-variable placeholder, filled in before sshd reads the file
      if (op === "-") {
        if (name === "KexAlgorithms" && PQ.every(x => !a.defaults.has(x) || names.some(p => new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`).test(x))))
          add("info", `line ${s.line}`, "KexAlgorithms removes every post-quantum key exchange, so OpenSSH 10.x logs a warning for each connection (WarnWeakCrypto no-pq-kex). Remove only the algorithms you mean to.", at("WarnWeakCrypto"));
        continue;
      }
      const bad = names.filter(x => !a.supported.has(x));
      if (bad.length) { add("high", `line ${s.line}`, `${name} names ${bad.join(", ")}, which OpenSSH 10.6 does not support: sshd stops with "Bad SSH2 ${a.spec}" and does not start. Remove ${bad.length === 1 ? "it" : "them"}.`, at(name)); continue; }
      const extra = names.filter(x => !a.defaults.has(x));
      if (extra.length) {
        const modp = extra.filter(x => /^diffie-hellman-group(1[468]|-exchange)-sha(256|512)$/.test(x));
        add("warn", `line ${s.line}`, `${name} ${op === "+" ? "adds" : "enables"} ${list(extra)}, which OpenSSH leaves out of its defaults. It disables by default only algorithms it recommends against${modp.length ? `; ${modp.join(", ")} ${modp.length === 1 ? "was" : "were"} removed from sshd's defaults in 10.0 as slow for the security ${modp.length === 1 ? "it gives" : "they give"}` : ""}. Keep ${extra.length === 1 ? "it" : "them"} only for a client that cannot be upgraded.`, modp.length === extra.length ? SRC.notes : SRC.legacy);
      }
      if (name === "KexAlgorithms" && !op && !names.some(x => PQ.includes(x)))
        add("info", `line ${s.line}`, `KexAlgorithms replaces the default list with one that has no post-quantum key exchange (${PQ.slice(0, 2).join(", ")} …), so OpenSSH 10.x logs a warning for each connection (WarnWeakCrypto no-pq-kex). Prefix the list with + to add to the defaults instead, or add mlkem768x25519-sha256.`, at("WarnWeakCrypto"));
    }

    const rows = TABLE.map(name => {
      const g = val(global, name), m = blocks.slice(1).filter(b => val(b.set, name)).map(b => `Match ${b.match}: ${val(b.set, name).args.join(" ")}`);
      return { name, value: g ? g.args.join(" ") : DEFAULTS[name], source: g ? `line ${g.line}` : "default", match: m };
    });
    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level]);
    return { findings, rows, directives, matchBlocks: blocks.length - 1, includes: includes.length, passwords: anyPassword, matchPasswords: !anyPassword && matchPassword };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, split };
})();
