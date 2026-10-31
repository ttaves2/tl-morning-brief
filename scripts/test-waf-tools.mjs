// Checks the Front Door WAF policy explainer. Run: node scripts/test-waf-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = {};
for (const f of ["item-links.js", "waf-tools.js"]) new Function(readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8"))();
const { analyze, links, LIMIT } = window.WafPolicy;
const J = o => JSON.stringify(o);
const where = (r, w) => r.findings.filter(f => f.where === w).map(f => f.level);
const rule = (name, priority, action, conds, extra = {}) => ({ name, priority, ruleType: "MatchRule", action, matchConditions: conds, ...extra });
const cond = (matchVariable, operator, matchValue = [], extra = {}) => ({ matchVariable, operator, matchValue, ...extra });
const policy = (props, sku = "Premium_AzureFrontDoor") => ({ type: "Microsoft.Network/FrontDoorWebApplicationFirewallPolicies", name: "p", sku: { name: sku }, properties: props });
const drs = (v = "2.2", extra = {}) => ({ ruleSetType: "Microsoft_DefaultRuleSet", ruleSetVersion: v, ruleSetAction: "Block", ...extra });
const bots = { ruleSetType: "Microsoft_BotManagerRuleSet", ruleSetVersion: "1.1" };
const good = { policySettings: { enabledState: "Enabled", mode: "Prevention", requestBodyCheck: "Enabled" }, managedRules: { managedRuleSets: [drs(), bots] } };

// Learn's own examples read as written, in priority order; a clean policy has no findings.
const learn = analyze(J(policy({ ...good, customRules: { rules: [
  rule("BlockPUT", 2, "Block", [cond("RequestMethod", "Equal", ["PUT"], { selector: null })]),
  rule("AllowFromTrustedSites", 1, "Allow", [cond("RequestHeader", "Equal", ["www.mytrustedsites.com/referpage.html"], { selector: "Referer" }), cond("QueryString", "Contains", ["password"], { negateCondition: true })])
] } })));
assert.deepEqual(learn.rules.map(r => r.name), ["AllowFromTrustedSites", "BlockPUT"]);
assert.equal(learn.rules[0].when, "header Referer equals www.mytrustedsites.com/referpage.html AND query string does not contain password");
assert.match(learn.rules[0].then, /^Allow: no later custom rule or managed rule set/);
assert.deepEqual(learn.findings.map(f => f.level), ["info"], "only the note that an Allow skips managed rules");
assert.deepEqual(analyze(J(policy({ ...good, customRules: { rules: [rule("BlockPUT", 2, "Block", [cond("RequestMethod", "Equal", ["PUT"])])] } }))).findings, []);

// Shapes: an ARM template, the bare properties (az/REST), a rules array, a single rule, PascalCase.
const template = { $schema: "x", resources: [{ type: "Microsoft.Network/frontdoors" }, policy(good)] };
assert.equal(analyze(J(template)).settings.mode, "Prevention");
assert.equal(analyze(J(good)).settings.mode, "Prevention");
assert.equal(analyze(J([rule("a", 1, "Block", [cond("RequestUri", "Contains", ["/x"])])])).onlyRules, true);
assert.equal(analyze(J(rule("a", 1, "Block", [cond("RequestUri", "Contains", ["/x"])]))).rules.length, 1);
assert.equal(analyze(J({ Properties: { PolicySettings: { Mode: "Detection" }, ManagedRules: { ManagedRuleSets: [drs()] } } })).settings.mode, "Detection");
assert.throws(() => analyze("{"), /Not valid JSON/);
assert.throws(() => analyze(J({ resources: [{ type: "Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies" }] })), /Application Gateway/);
assert.throws(() => analyze(J({ hello: 1 })), /No customRules/);
assert.throws(() => analyze(" ".repeat(LIMIT + 1)), /under 500,000/);

// Policy settings.
const settings = analyze(J(policy({ policySettings: { enabledState: "Disabled", mode: "Detection", requestBodyCheck: "Disabled", customBlockResponseStatusCode: 418 }, managedRules: { managedRuleSets: [] } }, "Classic_AzureFrontDoor")));
assert.deepEqual(where(settings, "policy"), ["high", "warn", "warn", "warn", "warn"]);
const classic = settings.findings.find(f => /classic/.test(f.text));
assert.equal(classic.url, window.ItemLinks.href("radar", { name: "Front Door (classic)" }), "the classic finding links the radar row");
assert.deepEqual(where(settings, "managed rules"), ["warn", "info"]);

// RemoteAddr: granting access by it is a risk; blocking by it can be dodged.
const remote = analyze(J(policy({ ...good, customRules: { rules: [
  rule("AllowOffice", 1, "Allow", [cond("RemoteAddr", "IPMatch", ["203.0.113.0/24"])]),
  rule("BlockUnlessOffice", 2, "Block", [cond("RemoteAddr", "IPMatch", ["203.0.113.0/24"], { negateCondition: true })]),
  rule("BlockBadNet", 3, "Block", [cond("RemoteAddr", "IPMatch", ["198.51.100.0/24"])]),
  rule("AllowMonitor", 4, "Allow", [cond("SocketAddr", "ServiceTagMatch", ["AzureMonitor"])])
] } })));
assert.deepEqual(where(remote, "rule AllowOffice"), ["high", "info"]);
assert.deepEqual(where(remote, "rule BlockUnlessOffice"), ["high"]);
assert.deepEqual(where(remote, "rule BlockBadNet"), ["warn"]);
assert.deepEqual(where(remote, "rule AllowMonitor"), ["info"], "SocketAddr with a narrow tag is the recommended shape");
assert.equal(remote.rules[1].when, "client IP from X-Forwarded-For (RemoteAddr) is not in 203.0.113.0/24");

// Order: duplicate priorities, a match-all Allow makes later rules unreachable, Log does not stop, disabled rules are noted.
const order = analyze(J(policy({ ...good, customRules: { rules: [
  rule("LogAll", 1, "Log", [cond("RequestUri", "Any")]),
  rule("AllowAll", 2, "Allow", [cond("RequestUri", "Any")]),
  rule("Late", 3, "Block", [cond("RequestMethod", "Equal", ["TRACE"])]),
  rule("Twin", 3, "Block", [cond("RequestMethod", "Equal", ["TRACK"])], { enabledState: "Disabled" }),
  rule("Wide", 4, "Allow", [cond("SocketAddr", "ServiceTagMatch", ["AzureCloud"])]),
  rule("Bounce", 5, "Redirect", [cond("RequestUri", "Contains", ["/old"])])
] } })));
assert.deepEqual(where(order, "rule LogAll"), [], "a Log rule matching everything stops nothing");
assert.deepEqual(where(order, "rule AllowAll"), ["high"]);
assert.deepEqual(where(order, "rule Late"), ["warn"]);
assert.deepEqual(where(order, "rule Twin"), ["high", "info"], "a duplicate priority; disabled, so not counted as unreachable");
assert.deepEqual(where(order, "rule Wide"), ["warn", "warn", "info"]);
assert.deepEqual(where(order, "rule Bounce"), ["high", "warn"], "Redirect with no redirectUrl, and unreachable");
assert.equal(order.rules[0].when, "URL matches every request");

// Rate limits and regex.
const rate = analyze(J(policy({ ...good, customRules: { rules: [
  rule("TooSlow", 1, "Block", [cond("RequestUri", "Contains", ["/"])], { ruleType: "RateLimitRule", rateLimitDurationInMinutes: 2, rateLimitThreshold: 1000 }),
  rule("Low", 2, "Block", [cond("RequestUri", "Contains", ["/login"])], { ruleType: "RateLimitRule", rateLimitDurationInMinutes: 1, rateLimitThreshold: 50 }),
  rule("ByJa4", 3, "JSChallenge", [cond("RequestUri", "Contains", ["/"])], { ruleType: "RateLimitRule", rateLimitDurationInMinutes: 5, rateLimitThreshold: 5000, groupBy: [{ variableName: "Ja4" }] }),
  rule("Look", 4, "Block", [cond("RequestHeader", "RegEx", ["(?<=x)bot", "^curl/[0-9.]+$"], { selector: "User-Agent", transforms: ["Lowercase"] })])
] } })));
assert.deepEqual(where(rate, "rule TooSlow"), ["warn"]);
assert.deepEqual(where(rate, "rule Low"), ["info"]);
assert.deepEqual(where(rate, "rule ByJa4"), ["info"]);
assert.match(rate.rules[2].when, /^more than 5000 requests per 5 minutes, counted per Ja4, among requests where URL contains \/$/);
assert.deepEqual(where(rate, "rule Look"), ["warn"], "only the lookbehind pattern is unsupported");
assert.match(rate.rules[3].when, /header User-Agent matches regex .* \(after Lowercase\)$/);

// Managed rule sets: old DRS, Log action, broad exclusions; template expressions are noted.
const managed = analyze(J(policy({ policySettings: { mode: "Prevention" }, customRules: { rules: [rule("T", 1, "Block", [cond("SocketAddr", "IPMatch", ["[parameters('blocked')]"])])] },
  managedRules: { managedRuleSets: [drs("1.1", { exclusions: [{ matchVariable: "RequestHeaderNames", selectorMatchOperator: "EqualsAny", selector: "*" }] }),
    drs("2.1", { ruleSetAction: "Log", ruleGroupOverrides: [{ ruleGroupName: "SQLI", rules: [{ ruleId: "942100", enabledState: "Disabled", exclusions: [{ matchVariable: "QueryStringArgNames", selectorMatchOperator: "EqualsAny", selector: "*" }] }] }] })] } })));
assert.deepEqual(where(managed, "Microsoft_DefaultRuleSet 1.1"), ["warn", "warn", "info"]);
assert.deepEqual(where(managed, "Microsoft_DefaultRuleSet 2.1"), ["warn", "warn"], "Log action, and the per-rule EqualsAny exclusion");
assert.equal(managed.sets[1].disabled, 1);
assert.deepEqual(where(managed, "rule T"), ["info"]);

// npm run links checks the Learn pages this tool builds.
assert.ok(links().length >= 7 && links().every(u => u.startsWith("https://learn.microsoft.com/") && !u.includes("#")));
const html = readFileSync(new URL("../public/waf-tools.html", import.meta.url), "utf8");
assert.match(html, /waf-tools\.js\?v=/);
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="waf-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/waf +\/waf-tools +302$/m);

console.log("Front Door WAF OK — accepted shapes, rules in words and order, RemoteAddr, Allow and unreachable rules, rate limits, regex, managed sets and exclusions.");
