// Checks the pip requirements checker. Run: node scripts/test-pip-tools.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

globalThis.window = globalThis;
new Function(readFileSync(new URL("../public/pip-tools.js", import.meta.url), "utf8"))();
const { analyze, logical, links } = PipRequirements;
const fixture = f => readFileSync(new URL(`./fixtures/pip/${f}`, import.meta.url), "utf8");
const has = (r, level, re) => r.findings.some(f => f.level === level && re.test(f.text));
const levels = r => r.findings.map(f => `${f.level} ${f.line} ${f.where}`);

// pip's line handling (req_file.py): joined continuations, comments only at the start or after whitespace.
assert.deepEqual(logical("a==1 \\\n  --hash=sha256:ab\nb==2 # pinned\nurl#frag\n# whole line\nc \\\n# comment ends the join\nd"),
  [{ line: 1, text: "a==1   --hash=sha256:ab" }, { line: 3, text: "b==2" }, { line: 4, text: "url#frag" }, { line: 6, text: "c" }, { line: 8, text: "d" }]);
assert.deepEqual(logical("\\\\x==1\\\\\n"), [{ line: 1, text: "x==1" }], "strip('\\\\') removes every backslash at both ends");
assert.equal(logical(String.fromCharCode(0xFEFF) + "x==1")[0].text, "x==1");

// The written AI app: every main rule, and the password never shown.
const agent = analyze(fixture("orders-agent.requirements.txt"));
assert.deepEqual(levels(agent), ["high 3 --extra-index-url", "high 8 hash-checking mode", "high 8 hash-checking mode",
  "warn 3 --extra-index-url", "warn 4 --trusted-host", "warn 9 --hash", "warn 11 orders-prompts"]);
assert.ok(has(agent, "high", /carries a password in the file \(not shown\)/));
assert.ok(!JSON.stringify(agent).includes("x7Kp2mQ9vR4tL8wN"), "the password never reaches the output");
assert.ok(has(agent, "high", /^2 requirements have --hash, which turns on hash-checking mode for all; pip will refuse to install 4 without one \(azure-identity, contoso-orders-tools, orders-prompts, pydantic\)/));
assert.ok(has(agent, "high", /needs every requirement pinned with ==; azure-identity \(>=1\.19\), pydantic \(~=2\.11\) are not/));
assert.ok(has(agent, "warn", /^@main is a branch or tag/));
assert.deepEqual(agent.rows.map(r => [r.name, r.pin, r.source, r.hashes.join()]), [
  ["openai", "2.3.0", "index", "sha256"], ["azure-identity", ">=1.19", "index", ""], ["azure-ai-projects", "1.1.0", "index", "md5"],
  ["contoso-orders-tools", "0.9.4", "index", ""], ["orders-prompts", "main", "git", ""], ["pydantic", "~=2.11", "index", ""]]);

// Real files: a PyTorch extra index with five unpinned packages, and a clean, fully hashed file.
const torch = analyze(fixture("figure.windows_requirements.txt"));
assert.deepEqual(levels(torch), ["warn 24 --extra-index-url", "info 1 hash-checking mode", "info 29 pins"]);
assert.ok(has(torch, "info", /^5 of 22 requirements are not pinned with == \(torch_geometric, torch_scatter, torch_sparse, torch_cluster, torch_spline_conv\)/));
assert.deepEqual(analyze(fixture("roboarc.client-requirements.txt")).findings, []);

// Hash-checking mode: all or nothing, --require-hashes alone, and pip 26.2's --no-require-hashes.
const H = "--hash=sha256:" + "a".repeat(64);
assert.deepEqual(analyze(`a==1 ${H}\nb==2 ${H}`).findings, []);
assert.ok(has(analyze(`--require-hashes\na==1`), "high", /^--require-hashes is set; pip will refuse to install a\./));
assert.equal(analyze(`--no-require-hashes\na==1 ${H}\nb==2`).findings.filter(f => f.level === "high").length, 0);
assert.ok(has(analyze(`a>=1 ${H}`), "high", /a \(>=1\) is not/));
assert.deepEqual(analyze(`./local-pkg ${H}\nb==2 ${H}`).findings, [], "a path counts as pinned");
assert.ok(has(analyze("a==1 --hash=sha1:da39a3ee5e6b4b0d3255bfef95601890afd80709"), "warn", /md5, sha1 and sha224/));

// Pins: == and === are pinned; ==1.* is not; markers do not matter.
const pinsOf = t => analyze(t).findings.find(f => f.where === "pins")?.text ?? "";
assert.equal(pinsOf("a==1.2\nb===2.0\nc==3.0 ; python_version < '3.12'"), "");
assert.match(pinsOf("a==1.*\nb\nc[extra]>=2"), /^3 of 3 requirements are not pinned with == \(a, b, c\)/);

// Indexes and hosts.
assert.ok(has(analyze("--index-url http://mirror.example/simple\na==1"), "high", /plain HTTP/));
assert.equal(analyze("-i http://localhost:8080/simple\na==1").findings.filter(f => f.level === "high").length, 0, "localhost is fine");
assert.ok(has(analyze("-f http://downloads.example/wheels/\na==1"), "high", /plain HTTP/));
assert.ok(has(analyze("--trusted-host pypi.org\na==1"), "warn", /does not have valid or any HTTPS/));
assert.ok(has(analyze("--extra-index-url https://download.pytorch.org/whl/cu121\ntorch==2.5.1"), "warn", /dependency confusion/));

// Credentials: literal passwords and token-like user names, never ${VAR}.
assert.ok(has(analyze("-i https://user:s3cret@pkgs.example/simple\na==1"), "high", /a password/));
assert.ok(has(analyze("a @ git+https://ghp_abcdefghij0123456789KLMNOP@github.com/o/a.git@" + "b".repeat(40)), "high", /a token as the user name/));
assert.equal(analyze("-i https://${PIP_USER}:${PIP_TOKEN}@pkgs.example/simple\na==1").findings.filter(f => f.level === "high").length, 0);
assert.equal(analyze("a @ git+ssh://git@github.com/o/a.git@" + "c".repeat(40)).findings.filter(f => f.level !== "info").length, 0, "git@ over ssh is not a credential");

// VCS: insecure schemes, refs.
assert.ok(has(analyze("git+git://github.com/o/a.git#egg=a"), "high", /Git protocol/));
assert.ok(has(analyze("a @ git+http://git.example/a.git@" + "d".repeat(40)), "high", /plain HTTP/));
assert.ok(has(analyze("-e git+https://github.com/o/a.git#egg=a"), "warn", /default branch/));
assert.ok(has(analyze("a @ git+https://github.com/o/a.git@v1.0"), "warn", /@v1\.0 is a branch or tag/));
assert.ok(has(analyze("a @ git+https://github.com/o/a.git@1a2b3c4"), "info", /short commit hash/));
assert.equal(analyze("a @ git+https://github.com/o/a.git@" + "e".repeat(40)).findings.filter(f => f.level !== "info").length, 0);
assert.equal(analyze("-e git+https://github.com/o/a.git#egg=a").rows[0].source, "git (editable)");

// Duplicates, includes, refusals.
assert.ok(has(analyze("zope.interface[test]==6.0\nZope_Interface==6.0"), "info", /listed twice \(also line 1\)/), "names normalise as pip does");
// Found against pip's own parser on 537 real files: lines pip cannot read, paths without a leading dot, quoted -e values.
assert.ok(has(analyze("torch==1.13.0+cu116 torchvision==0.14.0+cu116"), "warn", /not a requirement pip can read/));
assert.ok(has(analyze("pip install numpy==1.19.5"), "warn", /not a requirement pip can read/));
assert.ok(has(analyze("torch=={{cookiecutter.version}}"), "warn", /not a requirement pip can read/));
assert.equal(analyze("submodules/simple-knn").rows[0].source, "path");
assert.equal(analyze('-e "doctr[viz] @ git+https://github.com/mindee/doctr.git@' + "f".repeat(40) + '"').rows[0].name, "doctr");
assert.deepEqual(analyze("foo (>=1.0,<2)").findings.filter(f => f.level === "warn"), [], "the parenthesised specifier form");
assert.ok(has(analyze("-r dev.txt\n-c constraints.txt\na==1"), "info", /constraints\.txt is a constraints file/));
assert.ok(has(analyze("(s)witch, (i)gnore"), "warn", /cannot read this line/));
assert.throws(() => analyze("  \n"), /Paste a requirements\.txt/);

// Wiring.
const page = readFileSync(new URL("../public/pip-tools.html", import.meta.url), "utf8");
for (const { file } of Object.values(JSON.parse(fixture("examples.json"))))
  assert.ok(page.includes(JSON.stringify(fixture(file)).replace(/[\x7f-\uffff]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")).replace(/<\//g, "<\\/")), `${file} is embedded as is`);
assert.ok(links().every(u => u.startsWith("https://pip.pypa.io/en/stable/")));
assert.match(readFileSync(new URL("../public/tools.html", import.meta.url), "utf8"), /href="pip-tools\.html"/);
assert.match(readFileSync(new URL("../public/_redirects", import.meta.url), "utf8"), /^\/pip +\/pip-tools +302$/m);

console.log("pip requirements OK — pip's line handling, hash-checking mode, pins, indexes and trusted hosts, credentials, VCS refs and schemes, duplicates and includes.");
