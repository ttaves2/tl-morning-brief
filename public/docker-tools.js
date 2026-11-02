// Dockerfile checker: each build stage, its base image, the user and ports the final image runs with, and findings
// from Docker's best practices and build checks, plus what .NET 8 changed in Microsoft's images (port 8080, the app
// user) and the release radar's support dates for .NET and Node images. Secrets reuse window.Redact; radar dates come
// from ProjectTools.support, the same rule the project checker uses.
window.DockerfileCheck = (() => {
  const LIMIT = 300000;
  const BP = "https://docs.docker.com/build/building/best-practices/";
  const CHECK = "https://docs.docker.com/reference/build-checks/";
  const SRC = {
    pin: BP + "#pin-base-image-versions", user: BP + "#user", apt: BP + "#apt-get", pipes: BP + "#using-pipes",
    add: BP + "#add-or-copy", secrets: CHECK + "secrets-used-in-arg-or-env/", json: CHECK + "json-args-recommended/",
    multiple: CHECK + "multiple-instructions-disallowed/", maintainer: CHECK + "maintainer-deprecated/",
    legacy: CHECK + "legacy-key-value-format/", duplicate: CHECK + "duplicate-stage-name/", workdir: CHECK + "workdir-relative-path/",
    expose: CHECK + "expose-invalid-format/", buildSecrets: "https://docs.docker.com/build/building/secrets/",
    port: "https://learn.microsoft.com/en-us/dotnet/core/compatibility/containers/8.0/aspnet-port",
    appUser: "https://learn.microsoft.com/en-us/dotnet/core/compatibility/containers/8.0/app-user"
  };
  const OPS = new Set(["FROM", "RUN", "CMD", "LABEL", "MAINTAINER", "EXPOSE", "ENV", "ADD", "COPY", "ENTRYPOINT", "VOLUME", "USER", "WORKDIR", "ARG", "ONBUILD", "STOPSIGNAL", "HEALTHCHECK", "SHELL"]);
  const SENSITIVE = /(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential)/i;
  // Files that usually hold credentials. A template (.env.example) or a certificate (.pem, .crt) is not one;
  // a .pem counts only when its name says it is a key.
  const CRED_FILES = /(?:^|[\\/])(?:\.env(?:\.(?!(?:example|sample|template|dist|defaults?)$)[\w-]+)?|\.npmrc|\.pypirc|\.netrc|\.git-credentials|id_rsa|id_ed25519|[^\\/\s]*(?:key|private)[^\\/\s]*\.pem|[^\\/\s]+\.(?:pfx|p12|key))$/i;
  const APT_UPDATE = /\bapt-get\s+(?:-\S+\s+)*update\b/, APT_INSTALL = /\bapt-get\s+(?:-\S+\s+)*install\b/;

  // → [{ op, args, line, raw }]: continuation lines joined (the escape character is \ or a # escape=` directive),
  // comments dropped, heredoc bodies (RUN <<EOF … EOF) kept with their instruction.
  function parse(text) {
    if (text.length > LIMIT) throw new Error("Paste a Dockerfile under 300,000 characters.");
    const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
    const esc = (/^#\s*escape\s*=\s*(\S)/im.exec(lines.slice(0, 5).join("\n")) || [, "\\"])[1];
    const out = [];
    for (let k = 0; k < lines.length; k++) {
      if (!lines[k].trim() || /^\s*#/.test(lines[k])) continue;
      const start = k;
      let raw = lines[k];
      while (raw.trimEnd().endsWith(esc) && k + 1 < lines.length) {
        raw = raw.trimEnd().slice(0, -1);
        k++;
        while (k < lines.length && /^\s*#/.test(lines[k])) k++;   // comments inside a continued instruction are dropped
        raw += " " + (lines[k] || "").trim();
      }
      for (const m of raw.matchAll(/<<-?\s*["']?([A-Za-z_][\w]*)["']?/g)) {
        if (!/^\s*(?:RUN|COPY|ADD)\b/i.test(raw)) break;
        const body = [];
        while (++k < lines.length && lines[k].trim() !== m[1]) body.push(lines[k]);
        raw += "\n" + body.join("\n");
      }
      const m = raw.trim().match(/^([A-Za-z]+)(?:\s+([\s\S]*))?$/);
      if (!m) throw new Error(`Line ${start + 1}: expected an instruction (FROM, RUN, COPY…), found "${raw.trim().slice(0, 40)}".`);
      if (!OPS.has(m[1].toUpperCase())) throw new Error(`Line ${start + 1}: ${m[1]} is not a Dockerfile instruction.`);
      out.push({ op: m[1].toUpperCase(), args: (m[2] || "").trim(), line: start + 1, raw });
    }
    if (!out.length) throw new Error("Nothing to read: paste a Dockerfile.");
    return out;
  }

  // "mcr.microsoft.com/dotnet/aspnet:8.0-alpine@sha256:…" → { repo, tag, digest }.
  function image(ref) {
    const [nameTag, digest = ""] = ref.split("@");
    const slash = nameTag.lastIndexOf("/"), colon = nameTag.lastIndexOf(":");
    const tag = colon > slash ? nameTag.slice(colon + 1) : "";
    return { repo: (colon > slash ? nameTag.slice(0, colon) : nameTag).toLowerCase(), tag, digest };
  }
  // .NET or Node major version from an official image, for the radar.
  function runtimeOf({ repo, tag }) {
    if (/^mcr\.microsoft\.com\/dotnet\/(?:aspnet|runtime|runtime-deps|sdk)$/.test(repo)) { const m = /^(\d+)\./.exec(tag); return m ? { product: ".NET", major: +m[1], kind: repo.split("/").pop() } : null; }
    if (/^(?:docker\.io\/)?(?:library\/)?node$/.test(repo)) { const m = /^(\d+)(?:[.-]|$)/.exec(tag); return m ? { product: "Node", major: +m[1], kind: "node" } : null; }
    return null;
  }
  const words = s => s.match(/"[^"]*"|'[^']*'|\S+/g) || [];
  const unquote = s => s.replace(/^["']|["']$/g, "");

  function analyze(text, runtimes, now = Date.now()) {
    const ins = parse(text);
    const findings = [];
    const add = (level, line, where, text, url) => findings.push({ level, line, where, text, url });
    const stages = [];
    let stage = null;
    for (const i of ins) {
      if (i.op === "FROM") {
        const w = words(i.args).filter(x => !x.startsWith("--"));
        const as = w.length >= 3 && /^as$/i.test(w[1]) ? w[2] : null;
        stage = { index: stages.length, name: as, from: w[0] || "", line: i.line, user: null, userLine: 0, expose: [], env: {}, cmd: [], entrypoint: [], healthcheck: [], workdirAbs: false, ins: [] };
        if (as && stages.some(s => s.name && s.name.toLowerCase() === as.toLowerCase()))
          add("high", i.line, `stage ${as}`, `A second stage named ${as}. Docker requires stage names to be unique.`, SRC.duplicate);
        stages.push(stage);
        continue;
      }
      if (!stage) { if (i.op !== "ARG") add("high", i.line, i.op, `${i.op} before the first FROM; only ARG may come first.`, SRC.pin); continue; }
      stage.ins.push(i);
    }
    if (!stages.length) throw new Error("No FROM instruction: this is not a Dockerfile.");
    const where = s => s.name ? `stage ${s.name}` : `stage ${s.index + 1}`;
    // The image a stage really starts from, following FROM <earlier stage> back to a registry image.
    // FROM <earlier stage> inherits that stage: the chain runs from the stage that names a registry image to s.
    const chain = s => { const out = [s]; let cur = s; while (true) { const prev = stages.slice(0, cur.index).find(p => p.name && p.name.toLowerCase() === cur.from.toLowerCase()); if (!prev || out.includes(prev)) return out.reverse(); out.push(prev); cur = prev; } };
    const baseOf = s => chain(s)[0].from;

    for (const s of stages) {
      const w = where(s), base = baseOf(s), img = image(base), rt = runtimeOf(img);
      const isStageRef = base !== s.from || stages.slice(0, s.index).some(p => p.name && p.name.toLowerCase() === s.from.toLowerCase());
      s.base = base; s.runtime = rt;
      if (!isStageRef && base !== "scratch" && !/\$/.test(base)) {
        if (!img.digest && (!img.tag || img.tag === "latest"))
          add("warn", s.line, w, `${base} has ${img.tag ? "the latest tag" : "no tag"}, so each build can start from a different image. Docker: tags are mutable; pin a version, or a digest (@sha256:…) to fix it completely.`, SRC.pin);
        if (rt && window.ProjectTools) {
          const r = window.ProjectTools.support(rt.product, rt.major, runtimes, base, now);
          if (r.level === "high" || r.level === "warn")
            add(r.level, s.line, w, `${base}: ${r.text}${rt.kind === "sdk" ? " A build stage gets no fixes either, though nothing ships it." : ""}`, r.url || SRC.pin);
        }
      }
      s.user = null;
      for (const i of s.ins) {
        const a = i.args;
        if (i.op === "USER") { s.user = unquote(a.split(/\s+/)[0]); s.userLine = i.line; }
        else if (i.op === "EXPOSE") {
          for (const p of a.split(/\s+/).filter(Boolean)) {
            if (/:/.test(p)) add("warn", i.line, w, `EXPOSE ${p} maps a host port or IP; EXPOSE only documents the container's port, and Docker will make this an error.`, SRC.expose);
            s.expose.push(p);
          }
        } else if (i.op === "ENV" || i.op === "ARG") {
          const pairs = i.op === "ENV" && !/^\S+=/.test(a) && /\s/.test(a) ? [[a.split(/\s+/)[0], a.replace(/^\S+\s+/, "")]]
            : words(a).map(x => { const e = x.indexOf("="); return e < 0 ? [x, null] : [x.slice(0, e), unquote(x.slice(e + 1))]; });
          if (i.op === "ENV" && !/^\S+=/.test(a) && /\s/.test(a)) add("info", i.line, w, `ENV ${pairs[0][0]} value uses the legacy space-separated form; write ENV ${pairs[0][0]}=value.`, SRC.legacy);
          for (const [k, v] of pairs) {
            if (i.op === "ENV") s.env[k.toUpperCase()] = v;
            const literal = v != null && v !== "" && !/^\$\{?\w+\}?$/.test(v);
            const hit = literal && window.Redact && window.Redact.redact(`${k}=${v}`).found[0];
            if (hit) add("high", i.line, w, `${i.op} ${k} holds a ${hit.kind.toLowerCase()} (${hit.length} characters). ${i.op} values persist in the final image and its metadata, so anyone who can pull it can read them. Use a build secret (RUN --mount=type=secret) and rotate this one.`, SRC.secrets);
            else if (SENSITIVE.test(k)) add("warn", i.line, w, `${i.op} ${k} looks like it carries a secret. ${i.op} values persist in the image${i.op === "ARG" ? "'s build history" : " and its metadata"}; Docker recommends a build secret mount (RUN --mount=type=secret) instead.`, SRC.secrets);
          }
        } else if (i.op === "CMD" || i.op === "ENTRYPOINT" || i.op === "HEALTHCHECK") {
          s[i.op.toLowerCase()].push(i.line);
          if (i.op !== "HEALTHCHECK" && !/^\[/.test(a)) add("warn", i.line, w, `${i.op} in shell form runs under /bin/sh -c, so the app is not PID 1 and does not get stop signals: docker stop waits and then kills it. Use the JSON form: ${i.op} ["executable", "arg"].`, SRC.json);
        } else if (i.op === "MAINTAINER") add("info", i.line, w, "MAINTAINER is deprecated; use LABEL org.opencontainers.image.authors=\"…\".", SRC.maintainer);
        else if (i.op === "WORKDIR") {
          const dir = unquote(a);
          if (/^(?:\/|[A-Za-z]:|\$)/.test(dir)) s.workdirAbs = true;
          else if (!s.workdirAbs) add("info", i.line, w, `WORKDIR ${dir} is relative and no absolute WORKDIR came before it in this stage, so where it lands depends on the base image.`, SRC.workdir);
        } else if (i.op === "COPY" || i.op === "ADD") {
          const parts = words(a).filter(x => !x.startsWith("--"));
          const from = /--from=/.test(a);
          for (const src of parts.slice(0, -1).map(unquote))
            if (!from && CRED_FILES.test(src)) add("high", i.line, w, `${i.op} ${src} bakes a file that usually holds credentials into an image layer, where it stays even if a later step deletes it. Pass it as a build secret (RUN --mount=type=secret) instead.`, SRC.buildSecrets);
          if (i.op === "ADD" && parts.some(x => /^https?:\/\//i.test(x)) && !/--checksum=/.test(a))
            add("info", i.line, w, "ADD downloads a URL without --checksum, so nothing checks what arrives. Docker: ADD supports checksum validation of remote files (--checksum=sha256:…).", SRC.add);
        } else if (i.op === "RUN") {
          const cmd = a.replace(/--mount=\S+|--network=\S+|--security=\S+/g, "");
          for (const part of cmd.split(/&&|;|\n/)) if (APT_UPDATE.test(part) && !APT_INSTALL.test(cmd)) {
            add("warn", i.line, w, "apt-get update in a RUN without apt-get install: Docker caches this layer, so a later install uses a stale package list. Combine them in one RUN.", SRC.apt); break;
          }
          if (APT_INSTALL.test(cmd) && !APT_UPDATE.test(cmd))
            add("info", i.line, w, "apt-get install without apt-get update in the same RUN can install from a cached, stale package list. Docker: always combine them.", SRC.apt);
          if (/\b(?:curl|wget)\b[^|\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/.test(cmd))
            add("warn", i.line, w, "Downloads a script and pipes it to a shell. Only the last command's exit code counts, so a failed download can still pass, and nothing checks what ran. Use set -o pipefail, or ADD --checksum and then run the file.", SRC.pipes);
          if (/(?:^|[\s;&|])sudo\s/.test(cmd)) add("info", i.line, w, "sudo in a build step: Docker advises against installing or using sudo (unpredictable TTY and signal behaviour). Steps already run as the current USER; switch with USER instead.", SRC.user);
          if (/\b(?:useradd|adduser)\b[^\n]*\bapp\b/.test(cmd) && s.runtime && s.runtime.product === ".NET" && s.runtime.major >= 8)
            add("warn", i.line, w, ".NET 8 and later images already have a user named app, so creating one fails with \"user already exists\". Use the built-in app user (USER app, or USER $APP_UID), or pick another name.", SRC.appUser);
        }
      }
      for (const op of ["cmd", "entrypoint", "healthcheck"]) if (s[op].length > 1)
        add("warn", s[op][1], w, `${s[op].length} ${op.toUpperCase()} instructions in one stage: only the last (line ${s[op][s[op].length - 1]}) takes effect.`, SRC.multiple);
    }

    // The final stage is what runs.
    const last = stages[stages.length - 1], lw = where(last), rt = last.runtime;
    // USER, ENV and EXPOSE carry over from an inherited stage; the nearest USER wins.
    const line = chain(last), set = line.filter(x => x.user);
    const user = set.length ? set[set.length - 1].user : null, userLine = set.length ? set[set.length - 1].userLine : 0;
    const env = Object.assign({}, ...line.map(x => x.env)), expose = line.flatMap(x => x.expose);
    const dotnet8 = rt && rt.product === ".NET" && rt.major >= 8 && rt.kind !== "sdk";
    if (!user || /^(?:root|0)(?::|$)/.test(user))
      add("warn", userLine || last.line, lw, `The final image runs as ${user ? user : "root (no USER)"}. Docker: if a service can run without privileges, switch to a non-root user with USER.${dotnet8 ? " .NET 8 and later images include one: USER app, or USER $APP_UID." : ""}`, dotnet8 ? SRC.appUser : SRC.user);
    if (dotnet8 && expose.some(p => /^80(?:\/tcp)?$/.test(p)) && !Object.keys(env).some(k => /^ASPNETCORE_(?:HTTP_PORTS|URLS)$/.test(k)))
      add("warn", last.line, lw, "EXPOSE 80, but since .NET 8 ASP.NET Core in Microsoft's images listens on 8080, so traffic sent to port 80 is refused. Expose and map 8080, or set ASPNETCORE_HTTP_PORTS=80 (an App Service or Container Apps port setting must match).", SRC.port);

    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level) || x.line - y.line);
    return {
      stages: stages.map(s => ({ name: s.name, index: s.index, from: s.from, base: s.base, line: s.line, final: s === last, user: s.user, expose: s.expose,
        cmd: s.ins.filter(i => i.op === "ENTRYPOINT" || i.op === "CMD").map(i => `${i.op} ${i.args}`) })),
      findings
    };
  }
  const LEVELS = ["high", "warn", "info"];

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { parse, image, analyze, links, LIMIT };
})();
