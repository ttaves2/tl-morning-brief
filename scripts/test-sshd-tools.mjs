// Checks the sshd_config checker. Run: node scripts/test-sshd-tools.mjs
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
new Function(readFileSync(new URL("../public/sshd-tools.js", import.meta.url), "utf8"))();
const { analyze, split } = SshdConfig;
const where = out => out.findings.map(f => `${f.level} ${f.where}`);
const text = (out, w) => out.findings.find(f => f.where === w)?.text ?? "";
const row = (out, name) => out.rows.find(r => r.name === name);
const cfg = (...l) => l.join("\n");
const KEYONLY = ["PasswordAuthentication no", "KbdInteractiveAuthentication no"];

// The tokenizer: keyword=value, quotes, a token starting with # ends the line, comments and blank lines.
assert.deepEqual(split("Port=2222"), { keyword: "Port", args: ["2222"] });
assert.deepEqual(split("  Banner \"/etc/issue net\" # site banner"), { keyword: "Banner", args: ["/etc/issue net"] });
assert.deepEqual(split("AllowUsers alice bob#x"), { keyword: "AllowUsers", args: ["alice", "bob#x"] });
assert.equal(split("# PasswordAuthentication no"), null);
assert.equal(split("   "), null);

// OpenSSH's own sshd_config (openssh-portable master): defaults everywhere, so passwords are on and PAM is off.
const upstream = readFileSync(new URL("./fixtures/sshd/openssh-portable.sshd_config", import.meta.url), "utf8");
let out = analyze(upstream);
assert.deepEqual(where(out), ["warn PasswordAuthentication"]);
assert.match(out.findings[0].text, /not set, and the default is yes.*UsePAM defaults to no.*CVE-2026-123158.*10\.6p2/);
assert.equal(row(out, "PasswordAuthentication").source, "default");
assert.equal(row(out, "PermitRootLogin").value, "prohibit-password");
assert.equal(out.passwords, true);

// Real files (MIT; source comment in each). docker-openssh is key-only but lets users set environment variables, still lists a
// DSA host key and replaces the key exchanges with a list that has no post-quantum one. sshd-cloudflared turns PasswordAuthentication
// off but leaves keyboard-interactive on with PAM, so passwords still get in.
const fixture = f => readFileSync(new URL(`./fixtures/sshd/${f}`, import.meta.url), "utf8");
out = analyze(fixture("docker-openssh.sshd_config"));
assert.deepEqual(where(out), ["warn line 18", "warn line 26", "info line 7", "info line 10", "info line 26"]);
assert.match(text(out, "line 10"), /ssh_host_dsa_key is by its name a DSA key/);
assert.match(out.findings[1].text, /diffie-hellman-group-exchange-sha256 was removed from sshd's defaults in 10\.0/);
assert.equal(out.passwords, false);
out = analyze(fixture("sshd-cloudflared.sshd_config"));
assert.deepEqual(where(out), ["warn KbdInteractiveAuthentication", "info line 2"]);
assert.equal(out.passwords, true);

// Key-only: nothing to report. Case-insensitive keywords; = separator.
assert.deepEqual(where(analyze(cfg("passwordauthentication no", "KBDINTERACTIVEAUTHENTICATION=no"))), []);
assert.equal(analyze(cfg(...KEYONLY)).passwords, false);

// PAM: keyboard-interactive still asks for a password when only PasswordAuthentication is off.
out = analyze(cfg("UsePAM yes", "PasswordAuthentication no"));
assert.deepEqual(where(out), ["warn KbdInteractiveAuthentication"]);
assert.match(out.findings[0].text, /not set \(default yes\).*even though PasswordAuthentication is no/);
assert.equal(out.passwords, true);
// With PAM on, the SSHole sentence does not appear.
assert.doesNotMatch(text(analyze(cfg("UsePAM yes", "KbdInteractiveAuthentication no")), "PasswordAuthentication"), /CVE-2026-123158/);
// AuthenticationMethods requiring a key in every list: a password alone is not enough.
out = analyze(cfg("AuthenticationMethods publickey,password publickey,keyboard-interactive"));
assert.deepEqual(where(out), ["info AuthenticationMethods"]); assert.equal(out.passwords, false);
assert.equal(analyze(cfg("AuthenticationMethods publickey password")).passwords, true, "a list without publickey lets a password through");

// First value wins: a later different value is reported as ignored; the same value repeated is not.
out = analyze(cfg("PasswordAuthentication yes", "PermitRootLogin no", "PasswordAuthentication no", "PermitRootLogin no"));
assert.ok(where(out).includes("warn line 3"));
assert.match(text(out, "line 3"), /PasswordAuthentication no is ignored: line 1 already set PasswordAuthentication yes/);
assert.ok(!where(out).includes("warn line 4"));
assert.equal(row(out, "PasswordAuthentication").value, "yes");
// Keywords that may repeat are not reported.
assert.deepEqual(where(analyze(cfg(...KEYONLY, "Port 22", "Port 2222", "HostKey /a", "HostKey /b", "AllowUsers a", "AllowUsers b", "AcceptEnv LANG", "AcceptEnv LC_*"))), []);
// An alias and its new name are the same setting.
out = analyze(cfg("ChallengeResponseAuthentication no", "KbdInteractiveAuthentication yes", "PasswordAuthentication no"));
assert.deepEqual(where(out), ["warn line 2", "info line 1"]);
assert.equal(row(out, "KbdInteractiveAuthentication").value, "no");

// Match: a block runs to the next Match or the end; global-only keywords inside stop sshd.
out = analyze(cfg(...KEYONLY, "Match User git", "  AllowTcpForwarding no", "UseDNS no", "Match all", "  X11Forwarding no"));
assert.deepEqual(where(out), ["high line 5"]);
assert.match(out.findings[0].text, /UseDNS comes after "Match User git" on line 3.*not allowed within a Match block/);
assert.deepEqual(row(out, "AllowTcpForwarding").match, ["Match User git: no"]);
assert.equal(row(out, "AllowTcpForwarding").value, "yes");
// "Match all" is active when sshd starts, so a global-only keyword after it is accepted and applies globally; first value still wins.
out = analyze(cfg(...KEYONLY, "Match User git", "  AllowTcpForwarding no", "Match all", "UseDNS no", "PermitUserEnvironment yes", "StrictModes no", "StrictModes yes"));
assert.deepEqual(where(out).sort(), ["warn line 7", "warn line 8", "warn line 9"]);
assert.match(text(out, "line 9"), /StrictModes yes is ignored: line 8 already set StrictModes no, and/);
assert.match(text(out, "line 7"), /^PermitUserEnvironment yes lets users/);
// Old and deprecated names keep their own scope: allowed or fatal in a Match block like the keyword table says.
out = analyze(cfg(...KEYONLY, "Match Address 10.0.0.0/8", "  PubkeyAcceptedKeyTypes +ssh-ed25519", "  KeepAlive yes", "  UsePrivilegeSeparation no"));
assert.deepEqual(where(out), ["high line 5", "high line 6", "info line 4"]);

// Passwords on for one Match, and root by password.
out = analyze(cfg(...KEYONLY, "Match Address 10.0.0.0/8", "  PasswordAuthentication yes", "  PermitRootLogin yes", "  PermitEmptyPasswords yes"));
assert.deepEqual(where(out), ["high Match Address 10.0.0.0/8, line 5", "high Match Address 10.0.0.0/8, line 6", "warn Match Address 10.0.0.0/8, line 4"]);
assert.match(text(out, "Match Address 10.0.0.0/8, line 4"), /off globally but on for connections matching Address 10\.0\.0\.0\/8\..*CVE-2026-123158/);
assert.equal(out.passwords, false); assert.equal(out.matchPasswords, true);
// Duplicates inside one Match block.
assert.match(text(analyze(cfg(...KEYONLY, "Match User a", "X11Forwarding no", "X11Forwarding yes")), "line 5"), /ignored: line 4 already set X11Forwarding no in this Match block/);

// Include: settings after it can be overridden by what it includes.
out = analyze(cfg("Include /etc/ssh/sshd_config.d/*.conf", ...KEYONLY));
assert.deepEqual(where(out), ["warn line 1"]);
assert.match(out.findings[0].text, /read before PasswordAuthentication on line 2, KbdInteractiveAuthentication on line 3.*sshd -T/);
assert.deepEqual(where(analyze(cfg(...KEYONLY, "Include /etc/ssh/sshd_config.d/*.conf"))), ["info line 3"]);

// Unknown, missing-argument, deprecated and alias lines.
out = analyze(cfg(...KEYONLY, "PermitRootLogn no", "Banner", "Protocol 2", "UsePrivilegeSeparation sandbox", "PubkeyAcceptedKeyTypes +ssh-ed25519"));
assert.deepEqual(where(out), ["high line 4", "warn line 3", "info line 5", "info line 6", "info line 7"]);
assert.match(text(out, "line 3"), /PermitRootLogn is not a keyword.*Bad configuration option/);
assert.match(text(out, "line 6"), /UsePrivilegeSeparation is a deprecated option/);
assert.match(text(out, "line 7"), /old name for PubkeyAcceptedAlgorithms/);

// Root, environment, modes, rhosts, forwarding and logging.
out = analyze(cfg(...KEYONLY, "PermitRootLogin yes", "PermitUserEnvironment yes", "StrictModes no", "HostbasedAuthentication yes", "IgnoreRhosts no", "X11Forwarding yes", "GatewayPorts clientspecified", "PermitTunnel yes", "LogLevel DEBUG3"));
assert.deepEqual(where(out).sort(), ["info line 10", "info line 11", "info line 6", "info line 8", "info line 9", "warn line 3", "warn line 4", "warn line 5", "warn line 7"].sort());
assert.match(text(out, "line 3"), /^PermitRootLogin yes lets root log in with any method\. /, "key-only: root by key only, so a Check");
assert.equal(analyze(cfg("PermitRootLogin yes")).findings[0].level, "high", "with passwords on, root by password is a Risk");
assert.match(text(analyze(cfg(...KEYONLY, "PermitRootLogin without-password")), "line 3"), /deprecated name for prohibit-password/);

// Algorithms: unsupported names stop sshd; non-default ones are reported; + adds; - removes; no post-quantum key exchange.
out = analyze(cfg(...KEYONLY, "Ciphers aes256-ctr,arcfour256", "MACs hmac-sha2-256-etm@openssh.com,hmac-md5", "KexAlgorithms curve25519-sha256,diffie-hellman-group16-sha512"));
assert.deepEqual(where(out), ["high line 3", "warn line 4", "warn line 5", "info line 5"]);
assert.match(text(out, "line 3"), /arcfour256, which OpenSSH 10\.6 does not support.*Bad SSH2 cipher spec/);
assert.match(text(out, "line 4"), /enables hmac-md5, which OpenSSH leaves out of its defaults/);
assert.match(out.findings[2].text, /group16-sha512 was removed from sshd's defaults in 10\.0 as slow for the security it gives/);
assert.match(out.findings[3].text, /no post-quantum key exchange/);
assert.deepEqual(where(analyze(cfg(...KEYONLY, "KexAlgorithms +diffie-hellman-group14-sha256"))), ["warn line 3"]);
assert.deepEqual(where(analyze(cfg(...KEYONLY, "KexAlgorithms mlkem768x25519-sha256,curve25519-sha256", "Ciphers -*-cbc", "MACs ^hmac-sha2-512-etm@openssh.com"))), []);
assert.match(analyze(cfg(...KEYONLY, "KexAlgorithms -mlkem*,sntrup*")).findings[0].text, /removes every post-quantum key exchange/);
out = analyze(cfg(...KEYONLY, "HostKeyAlgorithms +ssh-rsa", "PubkeyAcceptedAlgorithms +ssh-dss"));
assert.match(text(out, "line 3"), /adds ssh-rsa, which is not in OpenSSH's default list \(ssh-rsa is RSA signed with SHA-1\)/);
assert.match(text(out, "line 4"), /OpenSSH 10\.0 removed DSA entirely/);

// sshd -T output: lowercase keywords, every value spelled out.
const t = cfg("port 22", "passwordauthentication no", "kbdinteractiveauthentication no", "usepam yes", "permitrootlogin without-password",
  "kexalgorithms mlkem768x25519-sha256,sntrup761x25519-sha512,curve25519-sha256", "ciphers chacha20-poly1305@openssh.com,aes128-gcm@openssh.com", "subsystem sftp internal-sftp");
assert.deepEqual(where(analyze(t)), ["info line 5"]);

// Templates: placeholder lines are left out and said so.
out = analyze(cfg(...KEYONLY, "Ciphers {{ sshd_ciphers | join(',') }}", "{% if sftp %}", "Subsystem sftp internal-sftp", "X11Forwarding no", "{% else %}", "X11Forwarding yes", "{% endif %}", "Boolean $legacy"));
assert.deepEqual(where(out), ["info line 3"], "the else branch's X11Forwarding and the template code are not reported");
assert.equal(row(out, "X11Forwarding").source, "line 6");
assert.match(out.findings[0].text, /^This looks like a template: 4 lines with/);

// $VARIABLE placeholders (envsubst) in algorithm lists are not judged; SetEnv is first-value-wins like most keywords.
assert.deepEqual(where(analyze(cfg(...KEYONLY, "Ciphers $CIPHERS"))), []);
assert.deepEqual(where(analyze(cfg(...KEYONLY, "${EXTRA_OPTION}", "MACs ${MACS}"))), ["info line 3"], "${ } lines are template lines");
assert.match(text(analyze(cfg(...KEYONLY, "SetEnv A=1", "SetEnv B=2")), "line 4"), /SetEnv B=2 is ignored: line 3 already set SetEnv A=1/);

// Refusals.
assert.throws(() => analyze(""), /Paste an sshd_config/);
assert.throws(() => analyze("# only a comment\n\n"), /No settings found/);
assert.throws(() => analyze("Host *\n  User me\n  IdentityFile ~/.ssh/id\n  ForwardAgent yes"), /ssh_config \(the client's file\)/);
assert.throws(() => analyze("Port 22\n".repeat(5001)), /at most 5,000 lines/);
assert.ok(SshdConfig.links().every(u => u.startsWith("https://")));
console.log("sshd_config OK — tokenizer, OpenSSH's own file and two real ones, DSA host keys, templates, PAM and keyboard-interactive, AuthenticationMethods, first value wins, Match and Include, unknown and deprecated keywords, algorithms, sshd -T output and refusals.");
