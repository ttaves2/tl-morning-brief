// GitHub Actions workflow checker: a YAML workflow read into triggers, jobs and the actions each one runs, with
// GitHub Docs' warnings: untrusted text in scripts, pull_request_target checkouts, unpinned actions, token
// permissions. The parser covers the YAML a workflow uses (block and flow collections, quoted and block scalars,
// anchors and aliases, which GitHub supports, but not merge keys, which it does not). Every finding names its source.
window.ActionsWorkflow = (() => {
  const LIMIT = 500000;
  const DOCS = "https://docs.github.com/en/actions/";
  const SRC = {
    injection: DOCS + "concepts/security/script-injections#understanding-the-risk-of-script-injections",
    env: DOCS + "reference/security/secure-use#good-practices-for-mitigating-script-injection-attacks",
    checkout: DOCS + "reference/security/secure-use#mitigating-the-risks-of-untrusted-code-checkout",
    pinning: DOCS + "reference/security/secure-use#using-third-party-actions",
    workflows: DOCS + "reference/security/secure-use#reusing-third-party-workflows",
    secrets: DOCS + "reference/security/secure-use#use-secrets-for-sensitive-information",
    selfHosted: DOCS + "reference/security/secure-use#hardening-for-self-hosted-runners",
    permissions: DOCS + "reference/workflows-and-actions/workflow-syntax#permissions",
    forks: DOCS + "reference/workflows-and-actions/workflow-syntax#using-the-permissions-key-for-forked-repositories",
    inherit: DOCS + "reference/workflows-and-actions/workflow-syntax#jobsjob_idsecretsinherit",
    uses: DOCS + "reference/workflows-and-actions/workflow-syntax#jobsjob_idstepsuses",
    oidc: "https://learn.microsoft.com/en-us/azure/developer/github/connect-from-azure-openid-connect",
    prtBlock: "https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/"
  };
  const LINE = Symbol("line");

  // ---- YAML -------------------------------------------------------------------------------------------
  function parse(text) {
    if (text.length > LIMIT) throw new Error("Paste a workflow under 500,000 characters.");
    const raw = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
    const lines = [];
    let docs = 0;
    raw.forEach((s, k) => {
      if (/^(?:---|\.\.\.)(?:\s|$)/.test(s)) { if (s.startsWith("---") && ++docs > 1) fail(k + 1, "more than one YAML document; paste one workflow at a time"); return; }
      const indent = s.match(/^ */)[0].length;
      // A tab after the indentation is only an error where the line is structure; inside a block scalar it is text.
      const content = s.slice(indent);
      if (!content.trim() || content.startsWith("#")) return;
      lines.push({ indent, content, n: k + 1, tab: content[0] === "\t" });
    });
    const anchors = new Map();
    let i = 0;
    if (!lines.length) throw new Error("Nothing to read: the paste is empty or only comments.");
    const root = node(-1);
    if (i < lines.length) fail(lines[i].n, "indentation does not match anything above it");
    return root;

    function fail(n, msg) { throw new Error(`Line ${n}: ${msg}.`); }
    function isSeq(c) { return /^-(?:\s|$)/.test(c); }
    // A key: quoted, or plain text without quotes or flow characters, ending at ": " or ":" at the end. Azure Pipelines
    // (pipelines-tools.js reuses this parser) also writes template expressions as keys: ${{ if eq(a, 'b') }}:
    function keyOf(c) {
      const m = c.match(/^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|(\$\{\{.*?\}\})|([^\s#'"[\]{},:][^#'"]*?))\s*:(?:\s+|$)/);
      if (!m) return null;
      const key = m[1] != null ? unescape(m[1]) : m[2] != null ? m[2].replace(/''/g, "'") : m[3] != null ? m[3] : m[4];
      return { key, rest: c.slice(m[0].length) };
    }

    // The node whose lines are indented more than `parent`.
    function node(parent) {
      if (i >= lines.length || lines[i].indent <= parent) return null;
      if (lines[i].tab) fail(lines[i].n, "a tab in the indentation; YAML indents with spaces only");
      const { indent, content } = lines[i];
      if (/^\?(?:\s|$)/.test(content)) fail(lines[i].n, "an explicit key (?); workflows do not use them");
      if (isSeq(content)) return seq(indent);
      if (keyOf(content)) return map(indent);
      const n = lines[i++].n;
      return scalar(content, parent, n);
    }

    function map(indent) {
      const out = {}; out[LINE] = {};
      while (i < lines.length && lines[i].indent === indent && !isSeq(lines[i].content)) {
        const { content, n } = lines[i];
        if (lines[i].tab) fail(n, "a tab in the indentation; YAML indents with spaces only");
        const kv = keyOf(content);
        if (!kv) fail(n, `expected "key: value" here, found "${cut(content)}"`);
        if (kv.key === "<<") fail(n, "a YAML merge key (<<); GitHub Actions supports anchors and aliases but not merge keys");
        if (Object.prototype.hasOwnProperty.call(out, kv.key)) fail(n, `"${kv.key}" appears twice in the same mapping`);
        i++;
        out[LINE][kv.key] = n;
        out[kv.key] = value(kv.rest, indent, n, true);
      }
      if (i < lines.length && lines[i].indent > indent) fail(lines[i].n, "indented more than the key above it, which already has a value");
      return out;
    }

    function seq(indent) {
      const out = []; out[LINE] = [];
      while (i < lines.length && lines[i].indent === indent && isSeq(lines[i].content)) {
        const { content, n } = lines[i];
        const rest = content.replace(/^-\s*/, "");
        out[LINE].push(n);
        if (!rest || rest.startsWith("#")) { i++; out.push(node(indent)); continue; }
        // An anchor, alias or flow value starts a value, even when a colon follows inside it.
        if (!/^[&*[{]/.test(rest) && (keyOf(rest) || isSeq(rest))) {
          // "- key: value" starts a mapping (or "- - x" a sequence) at the column after the dash.
          lines[i] = { indent: indent + content.length - rest.length, content: rest, n };
          out.push(node(indent));
          continue;
        }
        i++;
        out.push(value(rest, indent, n, false));
      }
      return out;
    }

    // The value after "key:" or "- ". `parent` is the key's or dash's column.
    function value(rest, parent, n, inMap) {
      let anchor = null;
      const a = rest.match(/^&([^\s[\]{},]+)(?:\s+|$)/);
      if (a) { anchor = a[1]; rest = rest.slice(a[0].length); }
      if (/^!/.test(rest)) fail(n, "a YAML tag (!...); workflows do not use them");
      let v;
      const alias = rest.match(/^\*([^\s[\]{},]+)\s*(?:#.*)?$/);
      if (alias) {
        if (!anchors.has(alias[1])) fail(n, `alias *${alias[1]} has no anchor &${alias[1]} above it`);
        v = anchors.get(alias[1]);
      } else if (!rest || rest.startsWith("#")) {
        // Nested lines; a sequence may sit at the key's own column ("steps:" then "- uses: ...").
        if (inMap && i < lines.length && lines[i].indent === parent && isSeq(lines[i].content)) v = seq(parent);
        else v = node(parent);
      } else v = scalar(rest, parent, n);
      if (anchor) anchors.set(anchor, v);
      return v;
    }

    function scalar(rest, parent, n) {
      if (/^[|>]/.test(rest)) return block(rest, parent, n);
      if (rest[0] === "[" || rest[0] === "{" || rest[0] === '"' || rest[0] === "'") {
        // Flow collections and quoted scalars may run over several lines: gather until they close.
        let src = rest, last = n;
        for (;;) {
          const r = flow(src, 0, n);
          if (r) { const after = src.slice(r.end); if (after.trim() && !/^\s+#/.test(after)) fail(n, `unexpected text after the value: "${cut(after.trim())}"`); return r.value; }
          if (i >= lines.length) fail(n, "this quoted value or [ ] / { } list is never closed");
          // Blank lines were left out of `lines`; inside a quoted value each one is a line break.
          src += "\n".repeat(lines[i].n - last) + lines[i].content; last = lines[i].n; i++;
        }
      }
      // A plain scalar; more-indented lines continue it, folded with spaces.
      let s = rest.replace(/\s+#.*$/, "").trim();
      while (i < lines.length && lines[i].indent > parent) {
        if (keyOf(lines[i].content)) fail(lines[i].n, "indented more than the key above it, which already has a value");
        s +=" " + lines[i].content.replace(/\s+#.*$/, "").trim(); i++; }
      if (/^&|^\*/.test(s)) fail(n, `unexpected "${s[0]}"`);
      return s === "" || s === "~" || s === "null" ? null : s;
    }

    // | and > block scalars, from the raw lines so comments and blank lines inside them are kept.
    function block(header, parent, n) {
      const h = header.match(/^([|>])([1-9]?)([+-]?)([1-9]?)\s*(?:#.*)?$/);
      if (!h) fail(n, `unreadable block scalar header "${cut(header)}"`);
      const folded = h[1] === ">", chomp = h[3], explicit = +(h[2] || h[4]) || 0;
      const body = [];
      let k = n, indent = explicit ? parent + explicit : 0;
      for (; k < raw.length; k++) {
        const s = raw[k], ind = s.match(/^ */)[0].length;
        // A blank line; spaces beyond the block's indentation are content (YAML 1.2 §8.1.1.2).
        if (!s.trim()) { body.push(indent && s.length > indent ? s.slice(indent) : ""); continue; }
        if (!indent) indent = ind;
        if (ind < indent || ind <= parent) break;
        body.push(s.slice(indent));
      }
      while (i < lines.length && lines[i].n <= k) i++;
      let trail = 0;
      while (body.length && !body[body.length - 1].trim()) { body.pop(); trail++; }
      // Folding (§8.1.3): a line break between two text lines becomes a space; before a run of empty lines it is dropped and
      // each empty line gives one "\n"; around a more-indented line (or whitespace-only content) breaks are kept.
      const more = l => /^\s/.test(l);
      let s = body.join("\n");
      if (folded) {
        s = body[0] === "" ? "\n" : body[0] ?? "";
        let last = body[0] === "" ? -1 : 0;
        for (let j = 1; j < body.length; j++) {
          const l = body[j];
          if (l === "") { s += "\n"; continue; }
          if (last < 0) s += l;
          else if (body[j - 1] === "") s += (more(body[last]) || more(l) ? "\n" : "") + l;
          else s += (more(body[j - 1]) || more(l) ? "\n" : " ") + l;
          last = j;
        }
      }
      if (chomp === "+") s += "\n".repeat(trail + (body.length ? 1 : 0));
      else if (chomp !== "-" && body.length) s += "\n";
      return s;
    }

    // A flow value starting at src[at]: "..." '...' [ ... ] { ... } or a plain word. → { value, end } or null if unclosed.
    function flow(src, at, n) {
      const c = src[at];
      if (c === '"') {
        let j = at + 1, out = "";
        while (j < src.length && src[j] !== '"') {
          // An escaped line break joins the lines with nothing between them (§7.3.1).
          if (src[j] === "\\" && src[j + 1] === "\n") { j += 2; while (src[j] === " " || src[j] === "\t") j++; out += "\u0000"; }
          else if (src[j] === "\\") { out += src.slice(j, j + 2); j += 2; } else out += src[j++];
        }
        if (j >= src.length) return null;
        // Line folding: one break is a space, n breaks are n - 1 newlines; spaces around them go.
        const folded = out.replace(/[ \t]*((?:\n[ \t]*)+)/g, (m, b) => { const k = b.split("\n").length - 1; return k === 1 ? " " : "\n".repeat(k - 1); });
        return { value: unescape(folded).split("\u0000").join(""), end: j + 1 };
      }
      if (c === "'") {
        let j = at + 1, out = "";
        for (;;) {
          if (j >= src.length) return null;
          if (src[j] === "'") { if (src[j + 1] === "'") { out += "'"; j += 2; continue; } break; }
          out += src[j++];
        }
        return { value: out.replace(/[ \t]*\n[ \t]*/g, " "), end: j + 1 };
      }
      if (c === "[" || c === "{") {
        const close = c === "[" ? "]" : "}", out = c === "[" ? [] : {};
        let j = at + 1;
        for (;;) {
          j = skip(src, j);
          if (j >= src.length) return null;
          if (src[j] === close) return { value: out, end: j + 1 };
          let key = null, item;
          const r = src[j] === "[" || src[j] === "{" || src[j] === '"' || src[j] === "'" ? flow(src, j, n) : word(src, j);
          if (!r) return null;
          j = skip(src, r.end);
          if (src[j] === ":") {
            key = r.value == null ? "" : String(r.value);
            j = skip(src, j + 1);
            if (src[j] === "," || src[j] === close) item = null;
            else {
              const v = src[j] === "[" || src[j] === "{" || src[j] === '"' || src[j] === "'" ? flow(src, j, n) : word(src, j);
              if (!v) return null;
              item = v.value; j = skip(src, v.end);
            }
          } else item = r.value;
          if (Array.isArray(out)) out.push(key != null ? { [key]: item } : item);
          else { if (key == null) { key = String(item); item = null; } out[key] = item; }
          if (src[j] === ",") { j++; continue; }
          if (src[j] !== close) { if (j >= src.length) return null; fail(n, `expected "," or "${close}" in a flow ${close === "]" ? "list" : "mapping"}`); }
        }
      }
      return word(src, at);
    }
    function word(src, at) {
      let j = at;
      while (j < src.length && !/[,\]}]/.test(src[j]) && !(src[j] === ":" && /[\s,\]}]/.test(src[j + 1] || " ")) && !(src[j] === "#" && /\s/.test(src[j - 1] || ""))) j++;
      const s = src.slice(at, j).trim();
      return { value: s === "" || s === "~" || s === "null" ? null : s, end: j };
    }
    function skip(src, j) {
      for (;;) {
        while (j < src.length && /\s/.test(src[j])) j++;
        if (src[j] === "#" && (j === 0 || /\s/.test(src[j - 1]))) { while (j < src.length && src[j] !== "\n") j++; continue; }
        return j;
      }
    }
  }
  function unescape(s) {
    const map = { n: "\n", t: "\t", r: "\r", 0: "\0", '"': '"', "\\": "\\", "/": "/", " ": " ", e: "\x1b", b: "\b", f: "\f", N: "\u0085", _: " " };
    return s.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)/g, (m, e) =>
      e.length > 1 ? String.fromCodePoint(parseInt(e.slice(1), 16)) : map[e] ?? e);
  }
  const cut = (s, n = 40) => s.length > n ? s.slice(0, n - 1) + "…" : s;

  // ---- Analysis -----------------------------------------------------------------------------------------
  // GitHub Docs: untrusted github.event properties "typically end with" these; head_ref is the PR branch name.
  const UNTRUSTED = /(?:body|default_branch|email|head_ref|label|message|name|page_name|ref|title)$/;
  const PR_HEAD = /github\.event\.pull_request\.(?:head\b|merge_commit_sha)|github\.head_ref|refs\/pull\/|github\.event\.number|github\.event\.workflow_run\.(?:head_|pull_requests)/;
  const GITHUB_OWNED = /^(?:actions|github)\//i;
  const BRANCHES = /^(?:main|master|develop|dev|trunk|latest|head|release|stable|nightly)$/i;

  const isMap = v => v != null && typeof v === "object" && !Array.isArray(v);
  const lineOf = (obj, key, fallback) => (obj && obj[LINE] && obj[LINE][key]) || fallback;

  // The untrusted expressions inside a script's ${{ }} blocks.
  function untrusted(script) {
    const out = [];
    for (const m of String(script).matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
      for (const p of m[1].matchAll(/\bgithub\s*\.\s*(?:head_ref\b|event(?:\s*\.\s*[\w-]+|\s*\[[^\]]*\])+)/g)) {
        const path = p[0].replace(/\s+/g, "").replace(/\[['"]([\w-]+)['"]\]/g, ".$1");
        const last = path.replace(/\[[^\]]*\]/g, "").split(".").pop();
        if (path === "github.head_ref" || UNTRUSTED.test(last) || path.startsWith("github.event.inputs.")) out.push({ expr: m[0].trim(), path });
      }
      // Workflow inputs (inputs.x is github.event.inputs.x for a manual run): whoever runs or calls the workflow types them.
      for (const p of m[1].matchAll(/(?<![\w.])inputs\s*\.\s*[\w-]+/g)) out.push({ expr: m[0].trim(), path: p[0].replace(/\s+/g, "") });
    }
    return out;
  }

  // "owner/repo@ref", "./path", "$/path" or "docker://image" → what it is and how firmly it is pinned.
  function ref(uses) {
    const u = String(uses || "").trim();
    if (u.startsWith("./") || u.startsWith("$/")) return { kind: "local", text: u, pin: "local" };
    if (/^docker:\/\//i.test(u)) return { kind: "docker", text: u, name: u.slice(9), pin: /@sha256:[0-9a-f]{64}$/i.test(u) ? "sha" : "tag" };
    const m = u.match(/^([^@\s]+)@(.+)$/);
    if (!m) return { kind: "action", text: u, name: u, pin: "none" };
    const at = m[2].trim();
    return { kind: "action", text: u, name: m[1], at, owner: m[1].split("/")[0],
      pin: /^[0-9a-f]{40}$/i.test(at) ? "sha" : BRANCHES.test(at) ? "branch" : /^v?\d+(?:\.\d+){0,2}(?:[-+][\w.-]+)?$/i.test(at) ? "tag" : "other" };
  }

  function describePermissions(p) {
    if (p === undefined) return null;
    if (p == null || (isMap(p) && !Object.keys(p).length)) return "none at all";
    if (typeof p === "string") return p;
    if (!isMap(p)) return "unreadable";
    return Object.entries(p).map(([k, v]) => `${k}: ${v}`).join(", ") + "; everything else none";
  }
  const writes = p => p === "write-all" || (isMap(p) && Object.values(p).some(v => String(v).toLowerCase() === "write"));

  function analyze(text) {
    const doc = parse(text);
    if (!isMap(doc)) throw new Error("This is not a workflow: expected a mapping with on: and jobs:.");
    const on = doc.on;
    if (!isMap(doc.jobs)) throw new Error(doc.runs ? "This looks like an action's action.yml (runs:), not a workflow. Paste a file from .github/workflows." : "No jobs: mapping found. Paste a workflow from .github/workflows.");
    const triggers = on == null ? [] : typeof on === "string" ? [on] : Array.isArray(on) ? on.map(String) : Object.keys(on);
    const findings = [];
    const add = (level, line, where, text, url) => findings.push({ level, line, where, text, url });
    const srcLines = text.split(/\r\n|\r|\n/);
    // The line where `needle` first appears at or after `from`: a ${{ }} inside a multi-line script.
    const find = (needle, from) => { for (let k = Math.max(0, from - 1); k < srcLines.length; k++) if (srcLines[k].includes(needle)) return k + 1; return from; };

    const prt = triggers.includes("pull_request_target"), wfr = triggers.includes("workflow_run");
    const prTriggered = prt || triggers.includes("pull_request");
    if (prt) add("warn", lineOf(doc, "on", 1), "on", "pull_request_target runs in the base repository with a read/write GITHUB_TOKEN and its secrets, even when a fork opened the pull request. GitHub: avoid it unless necessary, and never check out the pull request's code in it.", SRC.forks);
    // GitHub changelog, 2 November 2026: blocked by default in public repositories from 2 December unless an event policy allows it.
    if (prt) add("info", lineOf(doc, "on", 1), "on", "From 2 December 2026, GitHub Actions blocks pull_request_target by default in public repositories unless an Actions event policy explicitly allows it (brownouts on 9 and 16 November, 16:00–18:00 UTC, fail such runs with an error annotation). Private and internal repositories and GitHub Enterprise Server are not affected. If the workflow is needed, allow it in a policy; better, move to pull_request where it can.", SRC.prtBlock);

    const workflowPerms = doc.permissions;
    if (workflowPerms === "write-all") add("high", lineOf(doc, "permissions", 1), "permissions", "write-all gives every job's token write access to everything. GitHub: grant the minimum, read access to contents by default, and raise it per job.", SRC.permissions);

    const jobs = [], noPerms = [], pinned = { github: [], other: [] };
    for (const [id, job] of Object.entries(doc.jobs)) {
      const jl = lineOf(doc.jobs, id, 1);
      if (!isMap(job)) { add("high", jl, `job ${id}`, "This job is not a mapping, so GitHub will reject the workflow.", SRC.uses); continue; }
      const where = `job ${id}`;
      const perms = job.permissions !== undefined ? job.permissions : workflowPerms;
      if (job.permissions === undefined && workflowPerms === undefined) noPerms.push(id);
      if (job.permissions === "write-all") add("high", lineOf(job, "permissions", jl), where, "permissions: write-all gives this job's token write access to everything. Grant only the scopes the job needs.", SRC.permissions);
      if (prt && writes(perms)) add("warn", lineOf(job, "permissions", jl), where, "Write permissions in a pull_request_target workflow are granted for fork pull requests too.", SRC.forks);

      const runsOn = job["runs-on"];
      const labels = runsOn == null ? [] : Array.isArray(runsOn) ? runsOn.map(String) : isMap(runsOn) ? [].concat(runsOn.labels || [], runsOn.group ? [`group ${runsOn.group}`] : []).map(String) : [String(runsOn)];
      if (labels.some(l => /^self-hosted$/i.test(l)) || (isMap(runsOn) && runsOn.group))
        add(prTriggered ? "warn" : "info", lineOf(job, "runs-on", jl), where, `Runs on a self-hosted runner${prTriggered ? " in a workflow triggered by pull requests" : ""}. GitHub: self-hosted runners should almost never be used for public repositories, since anyone can open a pull request that runs code on them; prefer ephemeral runners.`, SRC.selfHosted);

      const entry = { id, name: job.name || null, line: jl, runsOn: labels.join(", ") || null, permissions: describePermissions(perms) ?? "repository default", steps: [], uses: null };

      const checkUses = (r, line, label, isWorkflow) => {
        if (r.kind === "local") return;
        if (r.kind === "docker") {
          if (r.pin !== "sha") add("info", line, label, `${r.name} is a Docker tag, which can be pushed again. Pin it by digest (@sha256:…) for a fixed image.`, SRC.uses);
          return;
        }
        if (r.pin === "none") { add("high", line, label, `${r.text} has no @ref; GitHub requires one.`, SRC.uses); return; }
        if (r.pin === "sha") return;
        const what = isWorkflow ? "reusable workflow" : "action";
        if (r.pin === "branch") add("high", line, label, `${r.name}@${r.at} follows a branch: each push to it changes the code this ${what} runs with your token and secrets. Pin a full-length commit SHA.`, isWorkflow ? SRC.workflows : SRC.pinning);
        else if (GITHUB_OWNED.test(r.name)) pinned.github.push(`${r.name}@${r.at}`);
        else pinned.other.push({ text: `${r.name}@${r.at}`, how: r.pin === "tag" ? "pinned to a tag" : "not pinned to a full-length commit SHA", line, label, isWorkflow });
      };

      if (job.uses != null) {
        const r = ref(job.uses);
        entry.uses = { text: r.text, pin: r.pin };
        checkUses(r, lineOf(job, "uses", jl), where, true);
        if (String(job.secrets).trim() === "inherit" && r.kind !== "local")
          add("warn", lineOf(job, "secrets", jl), where, `secrets: inherit passes every secret this workflow can read to ${r.name}. Pass only the secrets it declares.`, SRC.inherit);
      }

      const steps = Array.isArray(job.steps) ? job.steps : [];
      steps.forEach((step, k) => {
        const sl = (job.steps[LINE] && job.steps[LINE][k]) || jl;
        if (!isMap(step)) return;
        const label = `${where}, step ${step.name ? `"${cut(String(step.name), 50)}"` : k + 1}`;
        const r = step.uses != null ? ref(step.uses) : null;
        entry.steps.push({ line: sl, name: step.name || null, uses: r ? r.text : null, pin: r ? r.pin : null, run: step.run != null });
        if (r) checkUses(r, lineOf(step, "uses", sl), label, false);
        const withs = isMap(step.with) ? step.with : {};

        // Script injection: ${{ untrusted }} is pasted into the script before it runs.
        const scripts = [];
        if (step.run != null) scripts.push(["run", step.run, lineOf(step, "run", sl)]);
        if (r && /^actions\/github-script$/i.test(r.name) && withs.script != null) scripts.push(["script", withs.script, lineOf(withs, "script", sl)]);
        for (const [key, script, line] of scripts)
          for (const u of untrusted(script)) {
            // The repository's own name and default branch are set by its admins, not by whoever opens an issue.
            const own = /^github\.event\.(?:repository|organization|enterprise)\./.test(u.path);
            const input = /^(?:github\.event\.)?inputs\./.test(u.path);
            const who = own ? "a name with shell characters in it" : input ? "a value with shell characters in it, typed by whoever runs or calls the workflow,"
              : "text an outsider chose (a title, a branch name, a commit message)";
            const why = input ? "" : ` GitHub lists properties ending in "${u.path.split(".").pop()}" as untrusted.`;
            add(own || input ? "warn" : "high", find(u.expr, line), label, `${u.path} is written straight into the ${key === "run" ? "shell script" : "github-script code"}, so ${who} can run as code.${why} Set it as an environment variable (env:) and use "$VAR" in the script.`, key === "run" ? SRC.env : SRC.injection);
          }

        // Checking out the pull request's code in a privileged workflow.
        if ((prt || wfr) && r && /^actions\/checkout$/i.test(r.name) && [withs.ref, withs.repository].some(v => v != null && PR_HEAD.test(String(v))))
          add("high", lineOf(withs, withs.ref != null ? "ref" : "repository", sl), label, `Checks out the pull request's code in a ${prt ? "pull_request_target" : "workflow_run"} workflow, which has secrets and a write token. Any build script, test or dependency in that code runs with them. GitHub: these workflows must not check out untrusted code.`, SRC.checkout);
        if ((prt || wfr) && step.run != null && /\bgh\s+pr\s+checkout\b|\bpull\/[^\s/]+\/(?:head|merge)\b/.test(String(step.run)))
          add("high", lineOf(step, "run", sl), label, `Fetches the pull request's code in a ${prt ? "pull_request_target" : "workflow_run"} workflow, which has secrets and a write token. GitHub: these workflows must not check out untrusted code.`, SRC.checkout);

        if (r && /^azure\/login$/i.test(r.name) && withs.creds != null)
          add("warn", lineOf(withs, "creds", sl), label, "azure/login signs in with a stored service principal secret (creds). With OpenID Connect the repository keeps only client, tenant and subscription IDs: nothing to leak or rotate. The job needs id-token: write.", SRC.oidc);
      });
      jobs.push(entry);
    }

    if (workflowPerms === undefined && noPerms.length)
      add("warn", 1, "permissions", `No permissions: at the top${noPerms.length < jobs.length ? ` or on ${noPerms.length === 1 ? "job" : "jobs"} ${noPerms.join(", ")}` : " or on any job"}, so the token gets the repository's default, which can include write access. GitHub: set read access to contents as the default (permissions: contents: read) and raise it per job.`, SRC.permissions);
    if (pinned.github.length) add("info", 1, "actions", `${[...new Set(pinned.github)].join(", ")}: GitHub's own actions, not pinned to a commit SHA. A tag can be moved; a full-length commit SHA (or a workflow lockfile) cannot.`, SRC.pinning);
    for (const p of pinned.other)
      add("warn", p.line, p.label, `${p.text} is ${p.how}. A tag or branch can be moved to new code by anyone who gains access to that repository; GitHub: pin third-party ${p.isWorkflow ? "workflows" : "actions"} to a full-length commit SHA, or use a workflow lockfile, and audit the source.`, p.isWorkflow ? SRC.workflows : SRC.pinning);

    // Secrets written into the file. The redactor skips an empty quoted value, so "" stands in for what is not one:
    // each ${{ }} (padded, so lines hold; ${{ secrets.X }} is where a secret should come from), a permission
    // (id-token: write), secrets: inherit, and a key whose value is the mapping below it, which the redactor would
    // otherwise read the next line as.
    if (window.Redact) {
      const masked = text.replace(/\$\{\{[\s\S]*?\}\}/g, m => '""' + m.slice(2).replace(/[^\n]/g, " ")).split(/\r\n|\r|\n/)
        .map(l => l.replace(/^(\s*(?:-\s+)?[\w.-]+\s*:)\s*(?:(?:read|write|none|inherit)\s*)?(?:#.*)?$/, '$1 ""')).join("\n");
      for (const f of window.Redact.redact(masked).found)
        add("high", f.line, "secret", `${f.kind} written into the workflow (${f.length} characters). GitHub: never store sensitive data as plaintext in workflow files; use a secret, and rotate this one.`, SRC.secrets);
    }

    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level) || x.line - y.line);
    return { name: doc.name || null, triggers, permissions: describePermissions(workflowPerms) ?? "repository default", jobs, findings };
  }
  const LEVELS = ["high", "warn", "info"];

  // Every page this tool links, for `npm run links`: they are built here, not written into the page.
  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];

  return { parse, analyze, links, untrusted, ref, LIMIT, LINE };
})();
