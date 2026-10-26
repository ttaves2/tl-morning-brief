// Checks the SAS explainer. Run: node scripts/test-sas-tools.mjs
//
// The storage examples are Microsoft's own, from the Create an account SAS / service SAS /
// user delegation SAS pages, so the expected readings are theirs rather than mine.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/sas-tools.js", import.meta.url), "utf8"))();
const { explain } = globalThis.window.SasTools;

let failed = 0;
const ok = (cond, label, got) => { if (!cond) { failed++; console.error(`FAIL ${label}${got === undefined ? "" : `: ${JSON.stringify(got)}`}`); } };
const rejects = (input, pattern, label) => {
  try { explain(input); failed++; console.error(`FAIL ${label}: accepted`); }
  catch (e) { if (!pattern.test(e.message)) { failed++; console.error(`FAIL ${label}: "${e.message}"`); } }
};
const row = (r, label) => (r.rows.find(([l]) => l === label) || [])[1];
const has = (r, level, re) => r.notes.some(n => n.level === level && re.test(n.text));
const NOW = Date.parse("2023-05-24T05:00:00Z");      // inside the examples' validity windows

// Account SAS (Microsoft's example): blob service, all three resource types, rwlc, HTTPS only.
let r = explain("https://blobsamples.blob.core.windows.net/?sv=2022-11-02&ss=b&srt=sco&sp=rwlc&se=2023-05-24T09:51:36Z&st=2023-05-24T01:51:36Z&spr=https&sig=abc%3D", NOW);
ok(r.kind === "Storage account SAS", "account SAS is recognised", r.kind);
ok(r.perms.map(p => p.name).join() === "Read,Write,List,Create", "rwlc read with the ACCOUNT table", r.perms.map(p => p.name));
ok(row(r, "Services") === "Blob", "ss=b is Blob", row(r, "Services"));
ok(/Service.*Container.*Object/.test(row(r, "Resource types")), "srt=sco is all three types");
ok(row(r, "Protocol") === "HTTPS only", "spr=https");
ok(!has(r, "high", /plain HTTP/), "HTTPS only raises no HTTP warning");
ok(has(r, "warn", /every container/), "an account SAS is flagged as broad");
ok(has(r, "info", /regenerate the account key/), "no policy: only key rotation revokes it");
ok(row(r, "Signature") === "present (not shown, not verified)", "the signature is never echoed");

// Service SAS (Microsoft's example): a blob, read and write, an IP range.
r = explain("https://myaccount.blob.core.windows.net/sascontainer/blob1.txt?sp=rw&st=2023-05-24T01:13:55Z&se=2023-05-24T09:13:55Z&sip=198.51.100.10-198.51.100.20&spr=https&sv=2022-11-02&sr=b&sig=x", NOW);
ok(r.kind === "Storage service SAS", "service SAS is recognised", r.kind);
ok(row(r, "Grants access to") === "a blob", "sr=b");
ok(row(r, "IP range") === "198.51.100.10-198.51.100.20", "sip is shown");
ok(r.resource === "https://myaccount.blob.core.windows.net/sascontainer/blob1.txt", "resource is the URL without the token", r.resource);
ok(has(r, "warn", /Can change data: Write/), "write is flagged");

// The same letter means different things: p is Process on a queue, Permissions on a blob.
ok(explain("https://a.queue.core.windows.net/q?sv=2022-11-02&sp=raup&se=2030-01-01&sig=x", NOW).perms[3].name === "Process", "queue p = Process");
ok(explain("https://a.blob.core.windows.net/c?sv=2022-11-02&sr=c&sp=p&se=2030-01-01&sig=x", NOW).perms[0].name === "Permissions", "blob p = Permissions");
ok(explain("https://a.table.core.windows.net/T?sv=2022-11-02&tn=t&sp=r&se=2030-01-01&sig=x", NOW).perms[0].name === "Query", "table r = Query");
r = explain("https://a.blob.core.windows.net/c?sv=2022-11-02&sr=c&sp=rz&se=2030-01-01&sig=x", NOW);
ok(r.perms[1].name === "Unknown", "an undocumented letter is shown as unknown, not guessed");

// Omitted spr means HTTP is allowed (Microsoft: the default is https,http). Long life is flagged.
r = explain("sv=2022-11-02&sr=b&sp=rd&se=2030-01-01T00:00:00.1234567Z&sig=x", NOW);
ok(has(r, "high", /plain HTTP/), "no spr: HTTP is allowed");
ok(has(r, "high", /Delete/), "delete is high risk");
ok(has(r, "warn", /Still valid for 24\d\d days/), "seven-digit fractions parse; long lifetime flagged", r.notes);
ok(r.resource.startsWith("(no URL"), "a bare query string works");

// Stored access policy: permissions and expiry may live in the policy; revocation differs.
r = explain("https://a.blob.core.windows.net/c?sv=2022-11-02&sr=c&si=readers&sig=x", NOW);
ok(row(r, "Expires") === "set by the stored access policy", "si without se");
ok(has(r, "info", /stored access policy "readers"/), "permissions come from the policy");
ok(has(r, "info", /Revoke it by changing or deleting stored access policy "readers"/), "revocation names the policy");

// User delegation SAS (Microsoft's example shape).
r = explain("https://myaccount.blob.core.windows.net/sascontainer/blob1.txt?sp=rw&st=2023-05-24T01:13:55Z&se=2023-05-24T09:13:55Z&skoid=oid&sktid=tid&skt=2023-05-24T01:13:55Z&ske=2023-05-24T09:13:55Z&sks=b&skv=2022-11-02&spr=https&sv=2022-11-02&sr=b&sig=x", NOW);
ok(r.kind === "Storage user delegation SAS", "user delegation is recognised", r.kind);
ok(row(r, "Delegation key expires") === "2023-05-24T09:13:55.000Z", "ske is shown");
ok(has(r, "info", /user delegation keys/), "revocation is by user delegation key");

// Expired and not-yet-valid.
ok(has(explain("sv=2022-11-02&sr=b&sp=r&spr=https&se=2023-05-01&sig=x", NOW), "info", /Expired 23 days ago/), "expired");
ok(has(explain("sv=2022-11-02&sr=b&sp=r&spr=https&st=2023-05-26&se=2023-05-27&sig=x", NOW), "info", /Not valid yet/), "not yet valid");

// Service Bus / Event Hubs tokens, alone or inside a connection string.
const SB = "SharedAccessSignature sr=https%3A%2F%2Fcontoso.servicebus.windows.net%2Forders&sig=abc%2B%3D&se=1700000000&skn=SendOnly";
r = explain(SB, NOW);
ok(r.kind === "Service Bus or Event Hubs SAS token", "Service Bus token is recognised", r.kind);
ok(row(r, "Expires") === "2023-11-14T22:13:20.000Z", "se is Unix seconds", row(r, "Expires"));
ok(row(r, "Valid for") === "every resource whose URI starts with contoso.servicebus.windows.net/orders", "scope is a prefix");
ok(has(r, "info", /rule "SendOnly"/), "rights belong to the rule");
r = explain(`Endpoint=sb://contoso.servicebus.windows.net/;SharedAccessSignature=${SB.replace("SendOnly", "RootManageSharedAccessKey").replace("%2Forders", "%2F")};EntityPath=x`, NOW);
ok(has(r, "high", /RootManageSharedAccessKey/), "the root rule is high risk");
ok(has(r, "warn", /whole namespace/), "a namespace-wide scope is flagged");

// A Storage connection string that carries a SAS rather than a key.
r = explain("BlobEndpoint=https://a.blob.core.windows.net/;SharedAccessSignature=sv=2022-11-02&ss=b&srt=o&sp=r&spr=https&se=2023-06-01&sig=x", NOW);
ok(r.kind === "Storage account SAS" && row(r, "Version") === "2022-11-02", "the SAS inside a connection string is read", r.kind);

// Things that are not a SAS.
rejects("", /Paste a SAS/, "empty");
rejects("Endpoint=sb://x.servicebus.windows.net/;SharedAccessKeyName=a;SharedAccessKey=secret", /key itself/, "a key-bearing connection string");
rejects("DefaultEndpointsProtocol=https;AccountName=a;AccountKey=secret", /key itself/, "a storage account key");
rejects("https://example.com/?q=1", /does not look like a SAS/, "an ordinary URL");
rejects("sv=2022-11-02&se=tomorrow&sig=x", /not a UTC time/, "a bad expiry");
rejects("SharedAccessSignature sr=x&sig=y&skn=z", /needs se=/, "a token without expiry");
rejects("x".repeat(9000), /over 8192/, "oversized input");

rejects('sv=2022-11-02&sr=b&se=2026-02-30', /not a UTC time/, 'impossible calendar date');
rejects('sv=2022-11-02&sr=b&se=2026-10-26T24:00:00Z', /not a UTC time/, 'normalized next-day time');
rejects('sv=2022-11-02&sp=r&sp=d&se=2030-01-01', /Duplicate/, 'conflicting permissions');
rejects('sv=2022-11-02&sp=r&%73p=d&se=2030-01-01', /Duplicate/, 'encoded duplicate name');
rejects('sv=2022-11-02&sp=r&se=2030-01-01&sig=%ZZ', /percent-encoding/, 'malformed percent escape');
rejects('sv=2022-11-02&si=%C3%28', /percent-encoding/, 'invalid UTF-8');
rejects(SB+'&se=1924992000', /Duplicate/, 'ambiguous Service Bus expiry');
rejects(SB+'&SKN=OtherRule', /Duplicate/, 'case-folded duplicate rule');
ok(row(explain('sv=2022-11-02&sr=b&se=2028-02-29', NOW),'Expires') === '2028-02-29T00:00:00.000Z', 'valid leap day');

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("SAS explainer OK — account, service, user delegation and Service Bus tokens, per-service letters, HTTP default, revocation");
