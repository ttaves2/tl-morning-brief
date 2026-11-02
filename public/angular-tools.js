// Angular security scan: pasted component code (TypeScript, a template, or both) searched for the places that step
// around Angular's XSS protection, as angular.dev's security guide describes them: bypassSecurityTrust calls, direct
// DOM writes, sanitize(SecurityContext.NONE), [innerHTML] through a "safe" pipe, templates built from strings, and
// XSRF protection switched off. It reads text with patterns, line by line; it does not compile or run anything.
window.AngularScan = (() => {
  const LIMIT = 300000;
  const G = "https://angular.dev/best-practices/security";
  const SRC = {
    trust: G + "#trusting-safe-values", dom: G + "#direct-use-of-the-dom-apis-and-explicit-sanitization-calls",
    contexts: G + "#sanitization-and-security-contexts", templates: G + "#angulars-cross-site-scripting-security-model",
    aot: G + "#use-the-aot-template-compiler", xsrf: G + "#disabling-xsrf-protection", trustedTypes: G + "#enforcing-trusted-types"
  };
  // A fixed string you wrote: quotes or a backtick literal with no ${…} in it.
  const LITERAL = /^\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\$]|\\.|\$(?!\{))*`)\s*\)/;
  // The same, as a whole value: a string literal ending the statement or the call.
  const FIXED = /^\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\$]|\\.|\$(?!\{))*`)\s*(?:[;)]|$)/;

  const mask = s => s.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, m => m[0] + "x".repeat(m.length - 2) + m[m.length - 1]);

  function scan(text) {
    if (text.length > LIMIT) throw new Error("Paste under 300,000 characters.");
    if (!text.trim()) throw new Error("Paste a component, a service or a template.");
    const findings = [], counts = { bypass: 0, dom: 0, innerHtml: 0 };
    const add = (level, line, what, text, url) => findings.push({ level, line, what, text, url });
    const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
    let inBlock = false;

    lines.forEach((raw, k) => {
      const n = k + 1;
      // Comments are skipped: a line that only continues a /* */ or <!-- --> block, or starts with //.
      // Quoted text is masked (same length) while looking for comments, so accept="image/*" or a URL is not one.
      let line = raw;
      if (inBlock) { const end = /\*\/|-->/.exec(mask(line)); if (!end) return; const to = end.index + end[0].length; line = " ".repeat(to) + line.slice(to); inBlock = false; }
      for (let m; (m = /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/.exec(mask(line))); ) line = line.slice(0, m.index) + " ".repeat(m[0].length) + line.slice(m.index + m[0].length);
      const masked = mask(line), open = masked.search(/\/\*|<!--|\/\//);
      if (open >= 0) { if (masked[open + 1] !== "/") inBlock = true; line = line.slice(0, open); }
      if (!line.trim()) return;

      for (const m of line.matchAll(/\bbypassSecurityTrust(Html|Script|Style|Url|ResourceUrl)\s*\(/g)) {
        counts.bypass++;
        const fixed = LITERAL.test(line.slice(m.index + m[0].length));
        const kind = { Html: "an HTML value", Script: "a script", Style: "a style value", Url: "a URL", ResourceUrl: "a resource URL (loaded and run as code, which Angular can never sanitize)" }[m[1]];
        add(fixed ? "info" : "high", n, `bypassSecurityTrust${m[1]}`, fixed
          ? `Marks ${kind.replace(/^an? /, "a fixed ")} you wrote as trusted. Safe while it stays a literal; Trusted Types enforcement needs the angular#unsafe-bypass policy for it.`
          : `Marks ${kind} as trusted, so Angular stops sanitizing it. If any part of it can come from a user, a URL or an API, this is an XSS hole: angular.dev warns that trusting a value that might be malicious introduces a vulnerability. Sanitize it, or build it from fixed parts.`, fixed ? SRC.trustedTypes : SRC.trust);
      }
      for (const m of line.matchAll(/\.(innerHTML|outerHTML)\s*(?:\+?=)(?!=)|\binsertAdjacentHTML\s*\(|\bdocument\s*\.\s*write(?:ln)?\s*\(|\bcreateContextualFragment\s*\(/g)) {
        counts.dom++;
        const what = m[1] ? `.${m[1]} =` : m[0].replace(/\s+/g, "").replace(/\($/, "()");
        // A fixed string written here (innerHTML = '', a loading message) carries nothing a user chose. For
        // insertAdjacentHTML the HTML is the second argument.
        const value = line.slice(m.index + m[0].length).replace(/^\s*(['"])[\w-]*\1\s*,/, m[0].startsWith("insertAdjacentHTML") ? "" : "$&");
        if (FIXED.test(value)) continue;
        add("high", n, what, `Writes HTML through the DOM directly, outside Angular's templates, so nothing sanitizes it. angular.dev: the browser's DOM APIs don't protect you; use a template binding, or DomSanitizer.sanitize(SecurityContext.HTML, value) first.`, SRC.dom);
      }
      for (const m of line.matchAll(/\bsetProperty\s*\([^,]+,\s*['"](innerHTML|outerHTML)['"]/g)) {
        counts.dom++;
        add("high", n, `Renderer2.setProperty(…, '${m[1]}')`, "Sets HTML through Renderer2, which does not sanitize. Bind [innerHTML] in the template instead, where Angular sanitizes the value.", SRC.dom);
      }
      if (/\bsanitize\s*\(\s*SecurityContext\s*\.\s*NONE\b/.test(line))
        add("high", n, "sanitize(SecurityContext.NONE)", "SecurityContext.NONE returns the value unchanged: nothing is sanitized. Pass the context the value is used in (HTML, STYLE, URL).", SRC.dom);
      for (const m of line.matchAll(/\[(innerHTML|outerHTML)\]\s*=\s*(["'])(.*?)\2/g)) {
        counts.innerHtml++;
        const pipe = /\|\s*(\w*(?:safe|trust|bypass|unsafe|sanitiz)\w*)/i.exec(m[3]);
        if (pipe) add("warn", n, `[${m[1]}] | ${pipe[1]}`, `Binds [${m[1]}] through a pipe named ${pipe[1]}, which usually calls bypassSecurityTrustHtml: then Angular does not sanitize the value at all. Check what the pipe does and where the value comes from.`, SRC.trust);
      }
      if (/\btemplate\s*:\s*(?:[^,{}]*\+\s*[\w(]|`[^`]*\$\{)/.test(line))
        add("high", n, "template built from a string", "The component's template is built from strings or ${…} at runtime. Angular treats templates as trusted code; angular.dev: never create templates by concatenating user input and template syntax. Bind the value instead.", SRC.templates);
      if (/\bcompileModule(?:AndAllComponents)?(?:Sync|Async)\s*\(|\bnew\s+JitCompilerFactory\b/.test(line))
        add("warn", n, "runtime (JIT) compilation", "Compiles at runtime. angular.dev: dynamically generating and compiling templates, especially with user data, circumvents Angular's protections; use the AOT compiler.", SRC.aot);
      if (/\bwithNoXsrfProtection\s*\(|\bHttpClientXsrfModule\s*\.\s*disable\s*\(/.test(line))
        add("warn", n, "XSRF protection off", "Turns off HttpClient's XSRF token. That is only safe if the API does not authenticate with cookies (a bearer token in a header, for example) or has its own CSRF defence.", SRC.xsrf);
    });
    findings.sort((x, y) => LEVELS.indexOf(x.level) - LEVELS.indexOf(y.level) || x.line - y.line);
    return { findings, counts, lines: lines.length };
  }
  const LEVELS = ["high", "warn", "info"];

  const links = () => [...new Set(Object.values(SRC).map(u => u.split("#")[0]))];
  return { scan, links, LIMIT };
})();
