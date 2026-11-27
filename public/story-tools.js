// Points a news story at the one site tool that checks the reader's own setup for it, when the headline clearly calls for
// it: a Node security release → the Node.js version pins, an OpenSSH flaw → the sshd_config checker. Matched on the title
// only, first rule wins, and most stories match nothing, which is the point: a link on every card would be noise.
// Each title must be the tool's own card title on tools.html (scripts/test-story-tools.mjs checks).
window.StoryTools = (() => {
  const RULES = [
    [/\bNode(?:\.js)?\b/, "node-tools.html", "Node.js versions"],
    [/\bOpenSSH\b/, "sshd-tools.html", "sshd_config checker"],
    [/\bDependabot\b/, "dependabot-tools.html", "dependabot.yml checker"],
    [/\bpull_request_target\b|\bGitHub Actions\b/, "actions-tools.html", "GitHub Actions workflows"],
    [/^Angular (CLI )?\d+\.\d+\.\d+|^@angular\/|\bAngular CVEs\b/, "ngversion-tools.html", "ng version checker"],
    // A minor or major release (22.3, 23), not a patch and not a pre-release: the time to look for deprecated APIs.
    [/^Angular (?:CLI )?\d+(?:\.\d+)?(?![.\d])(?!.*\b(?:rc|next|beta|alpha)\b)/i, "ngdep-tools.html", "Angular deprecated APIs"],
    [/\bService Bus\b.*\b(retir|SDKs?|SBMP|deprecat)/i, "servicebus-tools.html", "Service Bus entity checker"],
    [/\bWAF\b/, "waf-tools.html", "Front Door WAF policies"],
    [/\bAPI Management\b/, "apim-tools.html", "API Management policies"],
    [/^\.NET\b.*\b(servicing|security updates?)\b/, "runtime-tools.html", "Installed .NET runtimes"],
    [/\b(Azure OpenAI|Foundry)\b.*\b(retir|deprecat)/i, "aoai-tools.html", "Azure OpenAI deployments"],
    [/\bFunctions\b.*\bin-process\b|\bin-process\b.*\bFunctions\b/, "isolated-tools.html", "Functions in-process to isolated"]
  ];
  function forStory(story) {
    const title = String(story?.title ?? "");
    for (const [test, url, name] of RULES) if (test.test(title)) return { url, title: name };
    return null;
  }
  return { forStory, RULES };
})();
