// Explains an Azure shared access signature: what it grants, to what, until when, and how it
// would be revoked. It reads the token; it never verifies it. Verifying needs the account or
// rule key, and a key does not belong in a web page.
//
// Every table and rule here is from Microsoft Learn, not memory, because the letters mean
// different things in different kinds of SAS ("p" is Process on a queue but Permissions on a
// blob; "f" is Filter in an account SAS but Find in a service SAS):
//  - Create an account SAS, Create a service SAS, Create a user delegation SAS (Azure Storage);
//  - Service Bus access control with shared access signatures (also Event Hubs' format).
// Facts that drive the warnings, from the same pages:
//  - spr defaults to "https,http" when omitted, so a SAS without spr=https accepts plain HTTP;
//  - an account SAS cannot use a stored access policy, and a service SAS without one can only
//    be revoked by regenerating the account key;
//  - a user delegation SAS is revoked by revoking the user delegation key (or the principal's
//    role assignments), and that key lives at most seven days;
//  - a Service Bus token does not carry its rights: they belong to the rule named in skn, and
//    RootManageSharedAccessKey has Manage over the whole namespace. The token is valid for every
//    resource whose URI starts with sr.
window.SasTools = (() => {
  const LIMIT = 8192;
  const DAY = 864e5;

  // letter: [name, what it allows, risk]. Risk drives the summary, not the table.
  const P = (name, does, risk) => ({ name, does, risk });
  const ACCOUNT = {
    r: P("Read", "read resources of the allowed types"),
    w: P("Write", "create and update resources, including service properties", "write"),
    d: P("Delete", "delete containers, queues, tables, shares, blobs, files and entities", "delete"),
    x: P("Delete version", "delete blob versions", "delete"),
    y: P("Permanent delete", "permanently delete blob snapshots and versions", "delete"),
    l: P("List", "list containers, queues, tables, shares, blobs and files"),
    a: P("Add", "add queue messages, table entities and append-blob blocks", "write"),
    c: P("Create", "create new containers, blobs and files without overwriting", "write"),
    u: P("Update", "update queue messages and table entities", "write"),
    p: P("Process", "get and delete queue messages", "delete"),
    t: P("Tag", "read and write blob tags", "write"),
    f: P("Filter", "find blobs by tag"),
    i: P("Set immutability policy", "set or delete immutability policies and legal holds", "write"),
  };
  const BLOB = {
    r: P("Read", "read content, block list, properties and metadata; copy from it"),
    a: P("Add", "add a block to an append blob", "write"),
    c: P("Create", "write a new blob, snapshot it, or copy to a new blob", "write"),
    w: P("Write", "write content, properties, metadata and block lists; snapshot or lease", "write"),
    d: P("Delete", "delete a blob and break its lease", "delete"),
    x: P("Delete version", "delete a blob version", "delete"),
    y: P("Permanent delete", "permanently delete a blob snapshot or version", "delete"),
    l: P("List", "list blobs (not recursively)"),
    t: P("Tags", "read or write blob tags", "write"),
    f: P("Find", "find blobs by index tags"),
    m: P("Move", "move a blob, or a directory and its contents", "write"),
    e: P("Execute", "get system properties and, with a hierarchical namespace, the POSIX ACL"),
    o: P("Ownership", "set the owner or owning group (hierarchical namespace)", "write"),
    p: P("Permissions", "set permissions and POSIX ACLs (hierarchical namespace)", "write"),
    i: P("Set immutability policy", "set or delete an immutability policy or legal hold", "write"),
  };
  const FILE = {
    r: P("Read", "read content, properties and metadata; copy from it"),
    c: P("Create", "create a new file, or copy to a new file", "write"),
    w: P("Write", "write content, properties and metadata; resize", "write"),
    d: P("Delete", "delete files", "delete"),
    l: P("List", "list files and directories in the share"),
  };
  const QUEUE = {
    r: P("Read", "read metadata and properties; peek at messages"),
    a: P("Add", "add messages", "write"),
    u: P("Update", "update messages", "write"),
    p: P("Process", "get and delete messages", "delete"),
  };
  const TABLE = {
    r: P("Query", "get and query entities"),
    a: P("Add", "add entities", "write"),
    u: P("Update", "update entities", "write"),
    d: P("Delete", "delete entities", "delete"),
  };
  const SERVICES = { b: "Blob", q: "Queue", t: "Table", f: "Files" };
  const TYPES = { s: "Service (account-level operations)", c: "Container (containers, queues, tables, shares)",
                  o: "Object (blobs, messages, entities, files)" };
  const RESOURCES = { b: "a blob", bv: "a blob version", bs: "a blob snapshot", c: "a container",
                      d: "a directory", f: "a file", s: "a file share" };

  const days = ms => Math.round(ms / DAY);
  const span = ms => { const d = Math.abs(days(ms)); return d === 0 ? "less than a day" : d === 1 ? "1 day" : `${d} days`; };

  // Storage accepts YYYY-MM-DD, YYYY-MM-DDThh:mmZ and ...:ssZ with up to 7 fraction digits.
  // Date.parse is unreliable past 3 digits, so trim them first.
  function storageTime(value, label) {
    if (value == null) return null;
    const m = /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,7})?)?Z)?$/.exec(value);
    const t = m ? Date.parse(m[2] ? value.replace(/(\.\d{3})\d+Z$/, "$1Z") : `${m[1]}T00:00:00Z`) : NaN;
    if (!Number.isFinite(t) || Number(m[1].slice(0,4)) < 1 || new Date(t).toISOString().slice(0,10) !== m[1])
      throw new Error(`${label} is not a UTC time Azure Storage accepts. Check the calendar date and time.`);
    return t;
  }

  // Do not silently pick a first/last value or replace broken UTF-8 in a credential.
  function parameters(query, serviceBus = false) {
    const values = new Map();
    for (const part of query.split('&').filter(Boolean)) {
      const i = part.indexOf('=');
      if (serviceBus && i < 1) throw new Error('Each token field must be a key=value pair.');
      let key, value;
      try {
        const decode = raw => decodeURIComponent(serviceBus ? raw : raw.replace(/\+/g,' '));
        key = decode(i < 0 ? part : part.slice(0,i));
        value = decode(i < 0 ? '' : part.slice(i+1));
      } catch { throw new Error('A parameter has invalid percent-encoding or UTF-8. Paste the original token.'); }
      if (serviceBus) key = key.toLowerCase();
      if (values.has(key)) throw new Error('Duplicate parameters make this token ambiguous. Use a token with each parameter only once.');
      values.set(key,value);
    }
    return values;
  }

  function letters(sp, table, notes) {
    const out = [];
    for (const ch of sp || "") {
      const p = table && table[ch];
      out.push(p ? { letter: ch, ...p } : { letter: ch, name: "Unknown", does: table
        ? "not a permission Microsoft documents for this kind of SAS" : "depends on the service, which this SAS does not identify" });
    }
    const del = out.filter(p => p.risk === "delete").map(p => p.name), write = out.filter(p => p.risk === "write").map(p => p.name);
    if (del.length) notes.push({ level: "high", text: `Can delete or consume data: ${del.join(", ")}.` });
    if (write.length) notes.push({ level: "warn", text: `Can change data: ${write.join(", ")}.` });
    return out;
  }

  function lifetime(start, expiry, now, notes) {
    if (expiry == null) return;
    if (expiry <= now) { notes.push({ level: "info", text: `Expired ${span(now - expiry)} ago. It no longer grants anything.` }); return; }
    if (start != null && start > now) notes.push({ level: "info", text: `Not valid yet: starts in ${span(start - now)}.` });
    const total = expiry - Math.max(start ?? now, now);
    // 30 days is this page's judgement, not a Microsoft limit; their guidance is only "keep it short".
    if (total > 30 * DAY) notes.push({ level: "warn", text: `Still valid for ${span(total)}. Microsoft recommends keeping SAS lifetimes short.` });
  }

  function storage(text, now) {
    let url = null, query = text;
    if (/^https?:\/\//i.test(text)) { url = new URL(text); query = url.search; }
    const q = parameters(query.replace(/^\?/, ""));
    if (!q.has("sv") && !q.has("se") && !q.has("si"))
      throw new Error("This does not look like a SAS: there is no sv, se or si parameter.");
    const host = url ? url.hostname.toLowerCase() : "";
    const rows = [], notes = [];
    const sr = q.get("sr"), si = q.get("si");
    let kind, table;

    if (q.has("ss") || q.has("srt")) {
      kind = "Storage account SAS";
      table = ACCOUNT;
      rows.push(["Services", [...(q.get("ss") || "")].map(c => SERVICES[c] || `unknown "${c}"`).join(", ") || "none"],
                ["Resource types", [...(q.get("srt") || "")].map(c => TYPES[c] || `unknown "${c}"`).join("; ") || "none"]);
      notes.push({ level: "warn", text: "An account SAS covers every container, queue, table or share in the services it names, not one resource." });
    } else {
      const delegated = q.has("skoid");
      kind = delegated ? "Storage user delegation SAS" : "Storage service SAS";
      const service = /\.(blob|dfs)\.core\./.test(host) || ["b", "bv", "bs", "c", "d"].includes(sr) ? "blob"
        : /\.file\.core\./.test(host) || ["f", "s"].includes(sr) ? "file"
        : /\.queue\.core\./.test(host) ? "queue"
        : /\.table\.core\./.test(host) || q.has("tn") ? "table" : null;
      table = { blob: BLOB, file: FILE, queue: QUEUE, table: TABLE }[service] || null;
      if (sr) rows.push(["Grants access to", RESOURCES[sr] || `unknown resource "${sr}"`]);
      if (sr === "d" && q.has("sdd")) rows.push(["Directory depth", q.get("sdd")]);
      if (q.has("tn")) rows.push(["Table", q.get("tn")]);
      if (delegated) {
        rows.push(["Signed by", `Microsoft Entra principal ${q.get("skoid")} in tenant ${q.get("sktid") || "?"}`]);
        const keyEnd = storageTime(q.get("ske"), "Key expiry (ske)");
        if (keyEnd != null) rows.push(["Delegation key expires", new Date(keyEnd).toISOString()]);
      }
    }
    if (si) rows.push(["Stored access policy", si]);

    const start = storageTime(q.get("st"), "Start (st)"), expiry = storageTime(q.get("se"), "Expiry (se)");
    rows.push(["Starts", start == null ? "immediately" : new Date(start).toISOString()],
              ["Expires", expiry == null ? (si ? "set by the stored access policy" : "not stated") : new Date(expiry).toISOString()]);
    const sp = q.get("sp");
    if (!sp && si) notes.push({ level: "info", text: `Permissions are not in the token; they come from stored access policy "${si}".` });
    const perms = letters(sp, table, notes);

    const spr = q.get("spr");
    rows.push(["Protocol", spr === "https" ? "HTTPS only" : spr ? spr : "HTTPS and HTTP (the default when spr is omitted)"]);
    if (spr !== "https") notes.push({ level: "high", text: "Accepts plain HTTP, so the token can be read off the network. Issue it with spr=https." });
    rows.push(["IP range", q.get("sip") || "any address"]);
    if (q.has("ses")) rows.push(["Encryption scope", q.get("ses")]);
    rows.push(["Version", q.get("sv") || "not stated"]);
    rows.push(["Signature", q.get("sig") ? "present (not shown, not verified)" : "missing: redacted or incomplete"]);

    lifetime(start, expiry, now, notes);
    notes.push({ level: "info", text: kind === "Storage user delegation SAS"
      ? "Revoke it by revoking the account's user delegation keys, or by removing the principal's role assignments."
      : si ? `Revoke it by changing or deleting stored access policy "${si}". Re-creating a policy with the same name revives its tokens.`
      : "No stored access policy: the only way to revoke it early is to regenerate the account key that signed it." });

    return { kind, resource: url ? `${url.origin}${url.pathname}` : "(no URL; query string only)", rows, perms, notes, expiry };
  }

  function serviceBus(text, now) {
    const at = text.search(/SharedAccessSignature\s+(?=\S*=)/i);
    const token = text.slice(at).replace(/^SharedAccessSignature\s+/i, "").replace(/;.*$/, "");
    const fields = Object.fromEntries(parameters(token, true));
    for (const k of ["sr", "se", "skn"]) if (!fields[k]) throw new Error(`A Service Bus token needs ${k}=; it is missing.`);
    if (!/^\d{1,12}$/.test(fields.se)) throw new Error("se must be a Unix time in seconds.");
    const expiry = Number(fields.se) * 1000, notes = [];
    let scope = fields.sr;
    try { const u = new URL(fields.sr); scope = `${u.host}${u.pathname}`; if (u.pathname === "/" || u.pathname === "")
      notes.push({ level: "warn", text: "Scoped to the whole namespace: it works for every queue, topic and subscription in it." }); } catch {}
    if (/^RootManageSharedAccessKey$/i.test(fields.skn))
      notes.push({ level: "high", text: "Signed with RootManageSharedAccessKey, which has Manage rights over the whole namespace. Microsoft says to treat it as an admin account and not use it in applications." });
    else notes.push({ level: "info", text: `The token does not say what it may do. Its rights (Send, Listen, Manage) are those of rule "${fields.skn}".` });
    lifetime(null, expiry, now, notes);
    notes.push({ level: "info", text: `Revoke it by regenerating rule "${fields.skn}"'s key. Connections already open keep working until the token expires.` });
    return {
      kind: "Service Bus or Event Hubs SAS token",
      resource: fields.sr,
      rows: [["Valid for", `every resource whose URI starts with ${scope}`], ["Rule (skn)", fields.skn],
             ["Expires", new Date(expiry).toISOString()],
             ["Signature", fields.sig ? "present (not shown, not verified)" : "missing: redacted or incomplete"]],
      perms: [], notes, expiry,
    };
  }

  // → { kind, resource, rows: [[label, value]], perms: [{letter, name, does, risk}], notes: [{level, text}], expiry }
  // or throws an Error whose message is written for the reader.
  function explain(input, now = Date.now()) {
    const text = String(input ?? "").trim();
    if (!text) throw new Error("Paste a SAS URL, a SAS query string, or a Service Bus token.");
    if (text.length > LIMIT) throw new Error(`That is over ${LIMIT} characters, the limit for this tool. Input has not been shortened.`);
    if (/(^|;)\s*SharedAccessKey\s*=/i.test(text) || /AccountKey\s*=/i.test(text))
      throw new Error("This is a connection string containing the key itself, not a SAS. Anyone with it has every right " +
        "of that key with no expiry. Treat it as leaked if it was shared, and rotate the key.");
    if (/SharedAccessSignature\s+\S*(sr|skn)=/i.test(text)) return serviceBus(text, now);
    // A Storage connection string carries its SAS as SharedAccessSignature=sv=...;
    const inConnection = /(?:^|;)\s*SharedAccessSignature=([^;]+)/i.exec(text);
    try { return storage(inConnection ? inConnection[1] : text, now); }
    catch (e) { if (e instanceof TypeError) throw new Error("That URL could not be read."); throw e; }
  }

  return { explain };
})();
