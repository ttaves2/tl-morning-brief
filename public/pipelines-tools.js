// Azure Pipelines YAML checker: hosted images that are retired or about to be, secrets written into the YAML, secrets and
// push-controlled values pasted into scripts by $(…) macros, credentials left in the Git config, and service principal
// details handed to scripts. Sources, read 2026-11-20 on Microsoft Learn: Microsoft-hosted agents (updated that day) and the
// hosted image deprecation schedule (2026-10-30), "Securely use pipeline variables and parameters" (2026-08-17), "Protect
// secrets in Azure Pipelines" (2026-03-24), "Set secret variables" (2026-01-14), the steps.checkout schema and the AzureCLI@2
// task reference. YAML is read by the GitHub Actions checker's parser (actions-tools.js, ActionsWorkflow.parse).
window.AzurePipelines = (() => {
  const B = "https://learn.microsoft.com/en-us/azure/devops/pipelines/";
  const SRC = {
    hosted: B + "agents/hosted#software",
    schedule: B + "agents/hosted-deprecation-schedule#deprecation-schedules",
    secrets: B + "security/secrets#use-secret-variables",
    logging: B + "process/set-secret-variables",
    inputs: B + "security/inputs#variables",
    checkout: "https://learn.microsoft.com/en-us/azure/devops/pipelines/yaml-schema/steps-checkout#properties",
    spn: B + "tasks/reference/azure-cli-v2#inputs"
  };
  // Microsoft-hosted image labels (lower case). Current ones need no entry; deprecated ones have a removal date; retired
  // ones have the date Learn gives, or none where it says only "retired" or no longer lists the label.
  const IMAGES = {
    "windows-latest": "ok", "windows-2025-vs2026": "ok", "windows-2025": "ok", "windows-2022": "ok",
    "ubuntu-latest": "ok", "ubuntu-26.04": "ok", "ubuntu-24.04": "ok",
    "macos-latest": "ok", "macos-26": "ok", "macos-15": "ok",
    "ubuntu-22.04": { removal: "2027-04-17", brownouts: "23 March to 14 April 2027", to: "ubuntu-latest, ubuntu-24.04 or ubuntu-26.04" },
    "macos-14": { removal: "2026-11-23", brownouts: "5 October to 20 November 2026", to: "macos-latest or macos-15" },
    "windows-2019": { retired: "2025-12-31", to: "windows-latest, windows-2025 or windows-2022" },
    "macos-13": { retired: "2025-12-04", to: "macos-latest or macos-15" },
    "ubuntu-20.04": { retired: "", to: "ubuntu-latest or ubuntu-24.04" }
  };
  const OLD = /^(ubuntu-1[68]\.04|vs201[57]-win201[26](r2)?|windows-2016|win1803|macos-1[012](\.\d+)?|macos-10\.\d+)$/;
  // Set by whoever pushes the commit or opens the pull request: commit message, branch names, author.
  const UNTRUSTED = ["Build.SourceVersionMessage", "Build.SourceBranch", "Build.SourceBranchName", "Build.SourceVersionAuthor",
    "Build.RequestedFor", "Build.RequestedForEmail", "System.PullRequest.SourceBranch", "System.PullRequest.SourceBranchName"];
  const SECRET_NAME = /pass(word|wd)|pwd|secret|api[-_.]?key|access[-_.]?key|account[-_.]?key|private[-_.]?key|client[-_.]?key|token|(^|[-_.])pat($|[-_.])|connection[-_.]?string|credential/i;
  const ABOUT = /(name|names|header|url|uri|path|file|endpoint|id|type|mode|format|scope|expir\w*|lifetime|length|enabled|required|version|variable|group|filter|credentials|connection|files)$/i;
  const SCRIPT_KEYS = ["script", "bash", "powershell", "pwsh"];
  const SCRIPT_INPUTS = /^(script|inlinescript|inline|arguments|scriptarguments|args)$/i;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const day = iso => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const literal = v => typeof v === "string" && !/\$\(|\$\{\{|\$\[|#\{|__\w+__|<[^<>]+>|variables\[/.test(v);
  const looksSecret = v => { const s = String(v).trim(); return s.length >= 8 && !/\s/.test(s) && (/\d/.test(s) || s.length >= 16) && !/^(true|false|\d+)$/i.test(s) && !/^https?:\/\/[^@]*$/i.test(s) && !/your|placeholder|changeme|x{4,}|\*{3,}/i.test(s); };
  // A connection string is only a secret when it carries one (RunAs=Developer;DeveloperTool=AzureCli does not).
  const SECRET_PART = /(?:^|;)\s*(password|pwd|accountkey|sharedaccesskey|appkey|clientsecret)\s*=\s*[^;\s]/i;
  const secretValue = (name, v) => /connection[-_.]?string/i.test(name) ? SECRET_PART.test(v) : looksSecret(v);

  function analyze(text, now = Date.now()) {
    const input = String(text ?? "");
    if (!input.trim()) throw new Error("Paste an azure-pipelines.yml or a template.");
    let doc;
    try { doc = window.ActionsWorkflow.parse(input); }
    catch (e) { throw new Error(e.message.replace(/workflows?/g, "pipeline").replace("GitHub Actions supports", "this parser supports")); }
    if (!isObj(doc)) throw new Error("This YAML is not a mapping. A pipeline starts with keys such as trigger:, pool:, stages:, jobs: or steps:.");
    const L = window.ActionsWorkflow.LINE;
    const findings = [], images = new Map();
    let steps = 0, tasks = 0;
    const add = (level, line, where, msg, url) => findings.push({ level, line, where, text: msg, url });
    const lineOf = (o, k, fallback) => (o && o[L] && o[L][k]) || fallback;

    // A script body: macros of secrets, of push-controlled values, and secret-setting logging commands with literal values.
    function scriptText(body, line, where) {
      if (typeof body !== "string") return;
      const macros = [...body.matchAll(/\$\(([A-Za-z_][\w.]*)\)/g)].map(m => m[1]);
      const untrusted = [...new Set(macros.filter(m => UNTRUSTED.some(u => u.toLowerCase() === m.toLowerCase())))];
      if (untrusted.length)
        add("warn", line, where, `$(${untrusted.join("), $(")}) ${untrusted.length === 1 ? "is" : "are"} written by whoever pushes the commit or opens the pull request, and a $(…) macro pastes the text into the script before it runs: a branch name or commit message containing ;, | or $( ) runs as a command. Map it into env: and quote the variable.`, SRC.inputs);
      // $(pwd) in a bash script is the shell's own command substitution, not a pipeline variable.
      const secrets = [...new Set(macros.filter(m => /^System\.AccessToken$/i.test(m) || (SECRET_NAME.test(m) && !ABOUT.test(m) && m !== "pwd")))];
      if (secrets.length)
        add("warn", line, where, `$(${secrets.join("), $(")}) puts a secret into the script's text and its command line. Learn: don't pass secrets on the command line; map them into environment variables (env:).`, SRC.secrets);
      for (const m of body.matchAll(/##vso\[task\.setvariable\b[^\]]*issecret=true[^\]]*\]([^\r\n"']*)/gi))
        if (m[1].trim() && !/^[$%`(]/.test(m[1].trim()) && looksSecret(m[1]))
          add("high", line, where, `A logging command sets a secret variable to a value written in the pipeline (not shown). Learn calls this the least secure way to set a secret: anyone who can read the pipeline sees it. Use a secret variable, a variable group or Key Vault.`, SRC.logging);
    }

    function walk(v, path, line) {
      if (Array.isArray(v)) { v.forEach((x, i) => walk(x, `${path}[${i}]`, (v[L] && v[L][i]) || line)); return; }
      if (!isObj(v)) return;
      const keys = Object.keys(v);
      // Steps.
      const scriptKey = SCRIPT_KEYS.find(k => k in v);
      if (scriptKey) { steps++; scriptText(v[scriptKey], lineOf(v, scriptKey, line), `${path}.${scriptKey}`); }
      if (typeof v.task === "string") {
        steps++; tasks++;
        const name = v.task.trim(), inputs = isObj(v.inputs) ? v.inputs : {};
        for (const [k, x] of Object.entries(inputs)) if (SCRIPT_INPUTS.test(k)) scriptText(x, lineOf(inputs, k, line), `${path} ${name} inputs.${k}`);
        if (/^AzureCLI@/i.test(name) && /^true$/i.test(String(inputs.addSpnToEnvironment ?? "").trim()))
          add("info", lineOf(inputs, "addSpnToEnvironment", line), `${path} ${name}`, `addSpnToEnvironment: true gives the script the service connection's service principal ID, key or federation token and tenant as environment variables. Keep it to scripts that need them.`, SRC.spn);
      }
      if ("checkout" in v) {
        steps++;
        if (/^true$/i.test(String(v.persistCredentials ?? "").trim()))
          add("warn", lineOf(v, "persistCredentials", line), `${path} checkout: ${v.checkout}`, `persistCredentials: true leaves the job's OAuth token in the Git config, where every later step, and anything it runs, can use it to push. Leave it off unless a step pushes, and put that step right after.`, SRC.checkout);
      }
      // Hosted images.
      if (typeof v.vmImage === "string") {
        const label = v.vmImage.trim(), key = label.toLowerCase(), ln = lineOf(v, "vmImage", line);
        if (literal(label)) {
          images.set(label, (images.get(label) || 0) + 1);
          const info = IMAGES[key];
          if (info && typeof info === "object" && info.removal) {
            const days = window.Deadlines ? Deadlines.daysLeft(info.removal, now) : 1;
            if (days <= 0) add("high", ln, `${path}.vmImage`, `${label} was removed on ${day(info.removal)}: jobs that ask for it fail. Use ${info.to}.`, SRC.schedule);
            else add(days <= 90 ? "high" : "warn", ln, `${path}.vmImage`, `${label} is deprecated and will be removed on ${day(info.removal)}, in ${days} day${days === 1 ? "" : "s"}; brownouts that fail jobs run ${info.brownouts}. Move to ${info.to}.`, SRC.schedule);
          } else if (info && typeof info === "object" && "retired" in info)
            add("high", ln, `${path}.vmImage`, `${label} is retired${info.retired ? ` (since ${day(info.retired)})` : ""}: jobs that ask for it fail. Use ${info.to}.`, SRC.hosted);
          else if (OLD.test(key))
            add("high", ln, `${path}.vmImage`, `${label} is not among Microsoft's hosted images any more: jobs that ask for it fail. Pick a current image from the hosted agents page.`, SRC.hosted);
        }
      }
      // Secrets written into the YAML: name: value pairs, and the list form { name, value }.
      for (const k of keys) {
        const x = v[k];
        if (typeof x === "string" && SECRET_NAME.test(k) && !ABOUT.test(k) && !SCRIPT_INPUTS.test(k) && literal(x) && secretValue(k, x))
          add("high", lineOf(v, k, line), `${path}.${k}`, `"${k}" holds a value written into the YAML (not shown). Learn: never store sensitive values as plain text in a pipeline file; use a secret variable, a variable group or Azure Key Vault.`, SRC.secrets);
      }
      if (typeof v.name === "string" && typeof v.value === "string" && SECRET_NAME.test(v.name) && !ABOUT.test(v.name) && literal(v.value) && secretValue(v.name, v.value))
        add("high", lineOf(v, "value", line), `${path} ${v.name}`, `Variable "${v.name}" is set to a value written into the YAML (not shown). Learn: never store sensitive values as plain text in a pipeline file; use a secret variable, a variable group or Azure Key Vault.`, SRC.secrets);
      for (const k of keys) walk(v[k], path ? `${path}.${k}` : k, lineOf(v, k, line));
    }
    walk(doc, "", 1);

    const order = { high: 0, warn: 1, info: 2 };
    findings.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
    const facts = [["Steps", `${steps} (${tasks} task${tasks === 1 ? "" : "s"})`]];
    if (images.size) facts.push(["Hosted images", [...images].map(([k, n]) => n > 1 ? `${k} ×${n}` : k).join(", ")]);
    return { findings, facts };
  }

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { analyze, links, SRC, IMAGES };
})();
