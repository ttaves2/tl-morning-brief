// package-lock.json review for npm 12. Sources, read 2026-11-09 at npm/cli v12.2.2: the package-lock.json and npm-install-scripts
// docs, the allow-git / allow-remote / allow-scripts config definitions, npm 12.0.0's release notes (dependency install scripts
// blocked unless the root package.json's allowScripts allows them; allow-git and allow-remote default to "none"), and arborist's
// script-allowed.js (how an allowScripts entry matches a package), unreviewed-scripts.js and install-scripts.js, ported here.
// Only what the lockfile records is seen: hasInstallScript, not the scripts themselves, and not .npmrc settings.
window.LockfileReview = (() => {
  const SRC = {
    lock: "https://docs.npmjs.com/cli/v12/configuring-npm/package-lock-json",
    scripts: "https://docs.npmjs.com/cli/v12/commands/npm-install-scripts",
    config: "https://docs.npmjs.com/cli/v12/using-npm/config",
    release: "https://github.com/npm/cli/releases/tag/v12.0.0",
    matcher: "https://github.com/npm/cli/blob/v12.2.2/workspaces/arborist/lib/script-allowed.js"
  };
  const REGISTRY_URL = /^https?:\/\/[^/]+\/.+\/-\/[^/]+-\d/; // arborist's isRegistryNode test
  const SEMVER = /^v?=?\s*(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
  const plural = (n, w) => `${n} ${n === 1 ? w : w.endsWith("y") ? w.slice(0, -1) + "ies" : w + "s"}`;
  const list = a => a.length <= 8 ? a.join(", ") : `${a.slice(0, 8).join(", ")} and ${a.length - 8} more`;
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const norm = v => v.replace(/^v?=?\s*/, "").replace(/\+.*$/, "");

  // version-from-tgz.js: the trusted name and version come from the registry URL, never from the package's own manifest.
  function fromTarball(url) {
    let u;
    try { u = new URL(url); } catch { return null; }
    const base = u.pathname.split("/").pop();
    if (!base.endsWith(".tgz")) return null;
    const parts = u.pathname.slice(1).split("/-/");
    if (parts.length < 2 || parts.pop() !== base) return null;
    const pre = parts.pop().split(/\/|%2f/i), project = decodeURIComponent(pre.pop()), scope = pre.pop();
    if (!base.startsWith(project + "-")) return null;
    const version = base.slice(project.length + 1, -4);
    if (!SEMVER.test(version)) return null;
    return { name: scope && scope.startsWith("@") ? `${decodeURIComponent(scope)}/${project}` : project, version: norm(version) };
  }
  const nameFromPath = p => { const i = p.lastIndexOf("node_modules/"); return i < 0 ? null : p.slice(i + 13); };

  // An allowScripts key as npm-package-arg would classify it (the forms npm's matcher handles).
  function parseKey(key) {
    const k = String(key).trim();
    if (/^(git\+|git:|github:|gitlab:|bitbucket:|gist:)/.test(k) || /^[^@./:][^/@:]*\/[^/@:]+(#.*)?$/.test(k)) return { type: "git", key: k, ...gitParts(k) };
    if (/^(file:|\.{1,2}\/|\/|[A-Za-z]:\\)/.test(k)) return { type: "file", key: k };
    if (/^https?:\/\//.test(k)) return { type: "remote", key: k };
    const at = k.indexOf("@", k.startsWith("@") ? 1 : 0);
    const name = at < 0 ? k : k.slice(0, at), spec = at < 0 ? "" : k.slice(at + 1).trim();
    if (!/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i.test(name)) return { type: "bad", key: k };
    if (spec === "" || spec === "*") return { type: "name", key: k, name };
    if (spec.startsWith("npm:")) return { type: "alias", key: k, name };
    const parts = spec.split("||").map(s => s.trim());
    if (parts.every(p => SEMVER.test(p))) return { type: "versions", key: k, name, versions: parts.map(norm) };
    if (/^[\d\s.xX*^~<>=|v-]+$/.test(spec) || /\d/.test(spec) && /[\^~<>]/.test(spec)) return { type: "range", key: k, name };
    return { type: "tag", key: k, name };
  }
  // host + owner/repo and the committish of a git spec or a lockfile's git "resolved".
  function gitParts(s) {
    let rest = s.replace(/^git\+/, "");
    const hash = rest.indexOf("#"), committish = hash < 0 ? "" : rest.slice(hash + 1);
    if (hash >= 0) rest = rest.slice(0, hash);
    let host = "github.com", repo = rest;
    const short = /^(github|gitlab|bitbucket):(.+)$/.exec(rest);
    if (short) { host = { github: "github.com", gitlab: "gitlab.com", bitbucket: "bitbucket.org" }[short[1]]; repo = short[2]; }
    else if (/^[a-z]+:\/\//.test(rest)) { try { const u = new URL(rest.replace(/^ssh:\/\/([^@/]+@)?([^/:]+):(?!\d)/, "ssh://$1$2/")); host = u.hostname; repo = u.pathname.slice(1); } catch { /* keep */ } }
    else if (/^[^@/]+@[^:]+:/.test(rest)) { const m = /^[^@/]+@([^:]+):(.+)$/.exec(rest); host = m[1]; repo = m[2]; }
    return { host: host.toLowerCase(), repo: repo.replace(/\.git$/, "").toLowerCase(), committish };
  }

  // script-allowed.js: true (allowed), false (denied, deny wins), null (no entry matches: unreviewed).
  function verdict(node, keys) {
    if (node.inBundle) return { value: null, by: [] };
    let allow = [], deny = [];
    for (const k of keys) {
      if (!matches(node, k, k.value === false)) continue;
      (k.value === false ? deny : allow).push(k.key);
    }
    return deny.length ? { value: false, by: deny } : allow.length ? { value: true, by: allow } : { value: null, by: [] };
  }
  function matches(node, k, failClosed) {
    switch (k.type) {
      case "name": case "versions":
        if (node.kind !== "registry" || !node.trusted || node.trusted.name !== k.name) return false;
        if (k.type === "name") return true;
        if (!node.trusted.version) return failClosed;
        return k.versions.includes(node.trusted.version);
      case "git": {
        if (node.kind !== "git") return false;
        const g = gitParts(node.resolved);
        if (g.host !== k.host || g.repo !== k.repo) return false;
        return !k.committish || (!!g.committish && g.committish.startsWith(k.committish));
      }
      case "file": case "remote": return node.resolved === k.key;
      default: return false; // alias, range, tag and unparseable keys match nothing
    }
  }

  function readPolicy(text, findings, add) {
    const src = String(text || "").trim();
    if (!src) return null;
    let pkg;
    try { pkg = JSON.parse(src.replace(/^﻿/, "")); } catch (e) { throw new Error(`The package.json is not valid JSON: ${e.message}`); }
    if (!isObj(pkg)) throw new Error("A package.json is a JSON object.");
    if (pkg.lockfileVersion !== undefined || isObj(pkg.packages)) throw new Error("The second box holds package.json; this looks like a lockfile.");
    if (pkg.allowScripts === undefined) return { keys: [], present: false, pkg };
    if (!isObj(pkg.allowScripts)) { add("warn", "allowScripts", "allowScripts is not an object, so npm ignores it and every dependency's install scripts are blocked.", SRC.scripts); return { keys: [], present: false, pkg }; }
    const keys = [];
    for (const [key, value] of Object.entries(pkg.allowScripts)) {
      if (value !== true && value !== false) { add("warn", `allowScripts["${key}"]`, `The value is ${JSON.stringify(value)}; npm acts only on true (allow) and false (deny).`, SRC.matcher); continue; }
      const k = { ...parseKey(key), value };
      if (k.type === "range") add("warn", `allowScripts["${key}"]`, `npm ignores this entry: semver ranges (^1.2.0, ~1.2.0, >=1, or a partial version such as 3) are not allowed, only exact versions joined by "||" or the bare name. As written it ${value ? "allows" : "denies"} nothing.`, SRC.matcher);
      else if (k.type === "tag") add("warn", `allowScripts["${key}"]`, "npm ignores this entry: dist-tags such as @latest look like a pin but cannot be checked when scripts run. Use an exact version or the bare name.", SRC.matcher);
      else if (k.type === "alias") add("warn", `allowScripts["${key}"]`, "An npm: alias as an allowScripts key matches nothing; name the real package instead.", SRC.matcher);
      else if (k.type === "bad") add("warn", `allowScripts["${key}"]`, "npm cannot parse this entry and ignores it.", SRC.matcher);
      keys.push(k);
    }
    return { keys, present: true, pkg };
  }

  function analyze(lockText, pkgText = "") {
    const src = String(lockText || "").replace(/^﻿/, "");
    if (!src.trim()) throw new Error("Paste a package-lock.json.");
    if (src.length > 30_000_000) throw new Error("That is over 30 MB; a package-lock.json that large is not one project's.");
    let lock;
    try { lock = JSON.parse(src); } catch (e) { throw new Error(`Not valid JSON: ${e.message}`); }
    if (!isObj(lock)) throw new Error("A package-lock.json is a JSON object.");
    if (!isObj(lock.packages)) {
      if (isObj(lock.dependencies) && lock.lockfileVersion === 1) throw new Error(`lockfileVersion ${lock.lockfileVersion} (npm 5 or 6) does not record which packages have install scripts. Run npm install with npm 7 or later to upgrade the lockfile, then paste it again.`);
      throw new Error("This is not a package-lock.json: it has no \"packages\" section.");
    }
    const findings = [];
    const add = (level, where, text, url) => findings.push({ level, where, text, url });
    const policy = readPolicy(pkgText, findings, add);

    // Every installed package: registry, git, remote tarball, local file, or a link/workspace (skipped, as npm does).
    const nodes = [];
    for (const [path, e] of Object.entries(lock.packages)) {
      if (path === "" || !isObj(e) || e.link) continue;
      if (!path.includes("node_modules/")) continue; // a workspace folder: npm manages it as part of the project
      const resolved = typeof e.resolved === "string" ? e.resolved : "";
      let kind;
      if (/^git(\+|:)/.test(resolved)) kind = "git";
      else if (!resolved) kind = e.version ? "registry" : "unknown";
      else if (REGISTRY_URL.test(resolved)) kind = "registry";
      else if (/^https?:/.test(resolved)) kind = "remote";
      else if (/^file:/.test(resolved)) kind = "file";
      else kind = "unknown";
      const trusted = kind === "registry" ? (resolved ? fromTarball(resolved) : { name: nameFromPath(path), version: null }) : null;
      nodes.push({ path, name: trusted?.name || e.name || nameFromPath(path), version: e.version || trusted?.version || "", resolved, kind, trusted,
        integrity: typeof e.integrity === "string" ? e.integrity : "", script: e.hasInstallScript === true, inBundle: !!e.inBundle,
        dev: !!e.dev, optional: !!(e.optional || e.devOptional), os: Array.isArray(e.os) ? e.os.map(String) : [], alias: !!(trusted && nameFromPath(path) && trusted.name !== nameFromPath(path)) });
    }
    if (!nodes.length) add("info", "packages", "The lockfile lists no dependencies.", SRC.lock);

    // Install scripts against the policy.
    const scripted = nodes.filter(n => n.script || (n.kind === "git"));
    const keys = policy?.keys ?? [];
    const rows = [];
    for (const n of scripted) {
      const v = verdict(n, keys);
      const flags = [n.dev ? "dev" : "", n.optional ? "optional" : "", n.os.length ? `${n.os.join("/")} only` : "", n.inBundle ? "bundled" : ""].filter(Boolean).join(", ");
      const status = n.inBundle ? "never runs (bundled)" : v.value === true ? `allowed by ${v.by.join(", ")}` : v.value === false ? `denied by ${v.by.join(", ")}` : "blocked: not reviewed";
      if (n.script || v.value !== null) rows.push({ name: n.name, version: n.version, path: n.path, flags, status, kind: n.kind, state: n.inBundle ? "bundled" : v.value === true ? "allowed" : v.value === false ? "denied" : "blocked" });
    }
    const blocked = rows.filter(r => r.state === "blocked"), allowed = rows.filter(r => r.state === "allowed"), denied = rows.filter(r => r.state === "denied");
    const label = r => `${r.name}@${r.version}`;
    if (blocked.length) {
      const prod = blocked.filter(r => !/dev/.test(r.flags));
      add("warn", "install scripts", `npm 12 skips the install scripts of ${plural(blocked.length, "package")} here (${list(blocked.map(label))})${policy?.present ? ", which no allowScripts entry covers" : policy ? ": this package.json has no allowScripts" : ""}. It finishes the install and lists them; a package whose script builds or downloads a native binary may then fail when it is used. Review each, then npm install-scripts approve <name> (pinned to the version) or deny <name>, and npm rebuild.${prod.length && prod.length < blocked.length ? ` ${plural(prod.length, "package")} of these ${prod.length === 1 ? "is" : "are"} not dev-only.` : ""}`, SRC.scripts);
    } else if (rows.length) add("info", "install scripts", `Every package with install scripts is covered: ${allowed.length} allowed, ${denied.length} denied${rows.length - allowed.length - denied.length ? `, ${rows.length - allowed.length - denied.length} bundled (never run)` : ""}.`, SRC.scripts);
    if (!policy && scripted.some(n => n.script)) add("info", "package.json", "Paste the project's package.json too to check its allowScripts entries against these packages. Without it, every install script counts as not reviewed (npm 12's default).", SRC.scripts);
    const bundledScripts = rows.filter(r => r.state === "bundled");
    if (bundledScripts.length) add("info", "inBundle", `${list(bundledScripts.map(label))} ${bundledScripts.length === 1 ? "has" : "have"} install scripts but ${bundledScripts.length === 1 ? "is" : "are"} bundled inside another package: npm never runs a bundled dependency's install scripts and allowScripts cannot allow them.`, SRC.matcher);
    const nameOnly = keys.filter(k => k.value === true && k.type === "name" && scripted.some(n => matches(n, k, false)));
    if (nameOnly.length) add("info", "allowScripts", `${list(nameOnly.map(k => `"${k.key}"`))} ${nameOnly.length === 1 ? "allows" : "allow"} every future version's scripts, not only the one reviewed. npm install-scripts approve writes pinned entries (name@version) by default.`, SRC.scripts);
    const stale = keys.filter(k => ["name", "versions", "git", "file", "remote"].includes(k.type) && !scripted.some(n => matches(n, k, k.value === false)));
    if (stale.length) add("info", "allowScripts", `${list(stale.map(k => `"${k.key}"`))} ${stale.length === 1 ? "matches" : "match"} no package with install scripts in this lockfile (a version moved on, or the package left the tree). npm install-scripts prune removes such entries.`, SRC.scripts);
    const aliases = nodes.filter(n => n.alias && n.script);
    if (aliases.length) add("info", "aliases", `${list(aliases.map(n => `${nameFromPath(n.path)} → ${n.trusted.name}`))}: installed under an alias; an allowScripts entry must name the real package from the registry URL, which is what npm matches.`, SRC.matcher);

    // Sources npm 12 refuses by default.
    const git = nodes.filter(n => n.kind === "git");
    if (git.length) add("warn", "allow-git", `${plural(git.length, "dependency")} ${git.length === 1 ? "comes" : "come"} from git (${list(git.map(n => `${n.name} from ${n.resolved.replace(/#([0-9a-f]{7})[0-9a-f]+$/, "#$1…")}`))}). npm 12's allow-git defaults to none, so the install refuses ${git.length === 1 ? "it" : "them"}. If you mean to keep ${git.length === 1 ? "it" : "them"}, set allow-git=root (only git dependencies your package.json names) in the project's .npmrc; a git dependency's prepare script also needs an allowScripts entry.`, SRC.config);
    const hosts = new Map();
    for (const n of nodes) if (n.kind === "registry" && n.resolved) { const h = new URL(n.resolved).host; hosts.set(h, (hosts.get(h) || 0) + 1); }
    const registryHost = [...hosts].sort((a, b) => b[1] - a[1])[0]?.[0] || "registry.npmjs.org";
    const remote = nodes.filter(n => n.kind === "remote" && (() => { try { return new URL(n.resolved).host !== registryHost; } catch { return true; } })());
    if (remote.length) add("warn", "allow-remote", `${plural(remote.length, "dependency")} ${remote.length === 1 ? "is a tarball" : "are tarballs"} from a URL off the registry's host (${list(remote.map(n => `${n.name} from ${n.resolved}`))}). npm 12's allow-remote defaults to none, so the install refuses ${remote.length === 1 ? "it" : "them"}; set allow-remote=root in the project's .npmrc to keep URL dependencies your package.json names.`, SRC.config);

    // Integrity and transport.
    const http = nodes.filter(n => /^http:/.test(n.resolved));
    if (http.length) add("high", "resolved", `${plural(http.length, "package")} ${http.length === 1 ? "is" : "are"} fetched over plain HTTP (${list(http.map(n => `${n.name}@${n.version} from ${new URL(n.resolved).host}`))}). Anyone on the network path can see or change what is downloaded; the lockfile's integrity hash is the only check.`, SRC.lock);
    const noIntegrity = nodes.filter(n => (n.kind === "registry" || n.kind === "remote") && !n.integrity && n.resolved);
    if (noIntegrity.length) add("warn", "integrity", `${plural(noIntegrity.length, "package")} ${noIntegrity.length === 1 ? "has" : "have"} no integrity hash (${list(noIntegrity.map(n => `${n.name}@${n.version}`))}), so npm cannot check that the tarball it downloads is the one that was locked.`, SRC.lock);
    const sha1 = nodes.filter(n => n.integrity && !/sha512-/.test(n.integrity) && /sha1-/.test(n.integrity));
    if (sha1.length) add("info", "integrity", `${plural(sha1.length, "package")} ${sha1.length === 1 ? "is" : "are"} locked with only a sha1 hash (${list(sha1.map(n => `${n.name}@${n.version}`))}). Deleting the lockfile entries and reinstalling records sha512 where the registry has it.`, SRC.lock);
    if (hosts.size > 1) add("info", "registries", `Packages come from ${hosts.size} registries: ${[...hosts].sort((a, b) => b[1] - a[1]).map(([h, c]) => `${h} (${c})`).join(", ")}. If a private package's name is not scoped, check that it cannot also be resolved from the public registry.`, SRC.lock);
    if (lock.lockfileVersion !== 3) add("info", "lockfileVersion", `lockfileVersion ${lock.lockfileVersion ?? "missing"}: ${lock.lockfileVersion === 2 ? "written by npm 7 or 8, with a legacy dependencies section npm 9 and later drop. npm 12 rewrites it as version 3 on the next install." : "npm 9 and later write version 3."}`, SRC.lock);

    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level]);
    rows.sort((a, b) => ["blocked", "denied", "allowed", "bundled"].indexOf(a.state) - ["blocked", "denied", "allowed", "bundled"].indexOf(b.state) || a.name.localeCompare(b.name));
    return { findings, rows, packages: nodes.length, scripts: rows.length, blocked: blocked.length, git: git.length, remote: remote.length,
      lockfileVersion: lock.lockfileVersion, policy: policy ? (policy.present ? "present" : "absent") : "not given", registryHost };
  }

  const links = () => [...new Set(Object.values(SRC))];
  return { analyze, links, SRC, parseKey, fromTarball };
})();
