// Reads a SQL Server connection string the way Microsoft.Data.SqlClient 7.1.1 does, then explains
// it. Ported from SqlClient's own SqlConnectionOptions (the tokenizer, keyword map, value converters
// and the cross-keyword checks in its constructor) and checked against the real library: building
// a SqlConnection and a SqlConnectionStringBuilder from the same string, on generated cases, must
// accept and reject exactly what this does and produce the same settings. See test-sql-tools.mjs.
//
// Never shows a password; never sends anything anywhere.
window.SqlTools = (() => {
  const LIMIT = 8000;

  // .NET's char.IsWhiteSpace and char.IsControl, which differ from JavaScript's \s (U+0085 is
  // whitespace in .NET, U+FEFF is not).
  const isWs = c => /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/.test(c);
  const isCtl = c => /[\u0000-\u001f\u007f-\u009f]/.test(c);
  const trimWs = s => { let a = 0, b = s.length; while (a < b && isWs(s[a])) a++; while (b > a && isWs(s[b - 1])) b--; return s.slice(a, b); };

  class ConnError extends Error {}
  const syntax = at => new ConnError(`The string is not well formed near character ${at + 1}: check quotes, = signs and semicolons.`);
  const invalid = key => new ConnError(`Invalid value for ${key}.`);

  // GetKeyValuePair, with useOdbcRules false. Returns [next position, key or null, value or null].
  function pair(s, pos) {
    let start = pos, state = "nothing", buf = "", key = null, value = null, c = "\0";
    const keyName = () => { let n = buf.length; while (n > 0 && isWs(buf[n - 1])) n--; return buf.slice(0, n).toLowerCase(); };
    loop: for (; pos < s.length; pos++) {
      c = s[pos];
      let append = true;
      switch (state) {
        case "nothing":
          if (c === ";" || isWs(c)) continue;
          if (c === "\0") { state = "nul"; continue; }
          if (isCtl(c)) throw syntax(start);
          start = pos;
          if (c !== "=") { state = "key"; break; }
          state = "keyequal"; continue;
        case "key":
          if (c === "=") { state = "keyequal"; continue; }
          if (!isWs(c) && isCtl(c)) throw syntax(start);
          break;
        case "keyequal":
          if (c === "=") { state = "key"; break; }   // "==" is a literal "=" in a key
          key = keyName();
          if (!key) throw syntax(start);
          buf = ""; state = "keyend";
          // falls through
        case "keyend":
          if (isWs(c)) continue;
          if (c === "'") { state = "single"; continue; }
          if (c === '"') { state = "double"; continue; }
          if (c === ";" || c === "\0") break loop;
          if (isCtl(c)) throw syntax(start);
          state = "unquoted"; break;
        case "unquoted":
          if (isWs(c)) break;
          if (isCtl(c) || c === ";") break loop;
          break;
        case "double":
          if (c === '"') { state = "doublequote"; continue; }
          if (c === "\0") throw syntax(start);
          break;
        case "doublequote":
          if (c === '"') { state = "double"; break; }
          value = buf; state = "quotedend";
          if (isWs(c)) continue;
          if (c === ";") break loop;
          if (c === "\0") { state = "nul"; continue; }
          throw syntax(start);
        case "single":
          if (c === "'") { state = "singlequote"; continue; }
          if (c === "\0") throw syntax(start);
          break;
        case "singlequote":
          if (c === "'") { state = "single"; break; }
          value = buf; state = "quotedend";
          if (isWs(c)) continue;
          if (c === ";") break loop;
          if (c === "\0") { state = "nul"; continue; }
          throw syntax(start);
        case "quotedend":
          if (isWs(c)) continue;
          if (c === ";") break loop;
          if (c === "\0") { state = "nul"; continue; }
          throw syntax(start);
        case "nul":
          if (c === "\0" || isWs(c)) continue;
          throw syntax(pos);
      }
      if (append) buf += c;
    }
    switch (state) {
      case "key": case "double": case "single": throw syntax(start);
      case "keyequal": key = keyName(); if (!key) throw syntax(start); break;
      case "unquoted": {
        value = trimWs(buf);
        if (value.endsWith("'") || value.endsWith('"')) throw syntax(start);
        break;
      }
      case "doublequote": case "singlequote": case "quotedend": value = buf; break;
    }
    if (c === ";" && pos < s.length) pos++;
    return [pos, key, value];
  }

  // Keyword → [type, meaning]. Types: s (string, optional max length), b (boolean), i (integer
  // with range), e (one of a list), plus a few special cases. Meanings follow Microsoft Learn's
  // SqlConnection.ConnectionString table.
  const K = {
    "Application Intent": ["e", "ReadOnly|ReadWrite", "ReadOnly sends the connection to a readable secondary of an Always On availability group."],
    "Application Name": ["s", 128, "Shown to the server as the client application, for example in sys.dm_exec_sessions."],
    "AttachDbFilename": ["attach", 0, "A database file to attach on a local server instance."],
    "Attestation Protocol": ["e", "AAS|HGS|None", "How the server's secure enclave is attested for Always Encrypted."],
    "Authentication": ["auth", 0, "How the client signs in. Without it, SQL Server authentication (User ID and Password) or Integrated Security is used."],
    "Column Encryption Setting": ["e", "Enabled|Disabled", "Turns on Always Encrypted for this connection."],
    "Command Timeout": ["i", [0, 2147483647], "Default seconds a command may run before it fails. 0 means wait forever. Default 30."],
    "Connect Retry Count": ["i", [0, 255], "Reconnection attempts after an idle connection breaks. 0 turns connection resiliency off."],
    "Connect Retry Interval": ["i", [1, 60], "Seconds between reconnection attempts, after the first. Default 10."],
    "Connect Timeout": ["i", [0, 2147483647], "Seconds to wait for a connection before failing. Default 15. 0 means wait forever."],
    "Connection Idle Timeout": ["i", [0, 2147483647], "Seconds an unused pooled connection is kept before it is closed. Default 300."],
    "Context Connection": ["context", 0, "SQL CLR in-process connection. Not supported by Microsoft.Data.SqlClient."],
    "Current Language": ["s", 128, "The language for server messages."],
    "Data Source": ["s", 128, "The server: a host name, optionally with an instance (host\\instance) or port (host,1433), and a tcp: or np: prefix."],
    "Enclave Attestation Url": ["s", 0, "The attestation service URL for Always Encrypted with secure enclaves."],
    "Encrypt": ["encrypt", 0, "Whether traffic to the server is encrypted with TLS, and how strictly."],
    "Enlist": ["b", 0, "Joins the connection to the current System.Transactions transaction. Default true."],
    "Failover Partner": ["s", 128, "The database mirroring partner to try when the server is unavailable."],
    "Failover Partner SPN": ["s", 0, "The Kerberos SPN for the failover partner."],
    "Host Name In Certificate": ["s", 0, "The name the server's certificate must carry, when it differs from Data Source."],
    "Initial Catalog": ["s", 128, "The database."],
    "Integrated Security": ["intsec", 0, "Sign in as the current Windows account; User ID and Password are then ignored."],
    "IP Address Preference": ["e", "IPv4First|IPv6First|UsePlatformDefault", "Which address family to try first. Default IPv4First."],
    "Load Balance Timeout": ["i", [0, 2147483647], "Maximum lifetime, in seconds, of a pooled connection. 0 means no limit."],
    "Max Pool Size": ["i", [1, 2147483647], "Most connections in the pool. Default 100."],
    "Min Pool Size": ["i", [0, 2147483647], "Connections the pool keeps open. Default 0."],
    "Multi Subnet Failover": ["b", 0, "Faster failover to an availability group listener or failover cluster instance across subnets."],
    "Multiple Active Result Sets": ["b", 0, "MARS: more than one open result set on one connection. Default false."],
    "Packet Size": ["i", [512, 32768], "Network packet size in bytes. Default 8000."],
    "Password": ["s", 128, "The SQL Server or Entra password. Shown here only as hidden."],
    "Persist Security Info": ["b", 0, "Whether the password can be read back from the connection once it has been opened. Default false."],
    "Pool Blocking Period": ["e", "Auto|AlwaysBlock|NeverBlock", "Whether new opens wait after a pooled connection failed. Default Auto."],
    "Pooling": ["b", 0, "Reuse connections through the pool. Default true."],
    "Replication": ["b", 0, "Marks the connection as used for replication."],
    "Server Certificate": ["s", 0, "Path to a certificate the server's must match exactly (pinning)."],
    "Server SPN": ["s", 0, "The Kerberos SPN for the server."],
    "Transaction Binding": ["tb", 0, "How the connection stays tied to a System.Transactions transaction."],
    "Trust Server Certificate": ["b", 0, "Skip validating the server's certificate. Default false."],
    "Type System Version": ["tsv", 0, "The SQL Server type system the application expects."],
    "User ID": ["s", 128, "The login: a SQL login, an Entra user, or a managed identity's client ID."],
    "User Instance": ["b", 0, "Starts a SQL Server Express user instance."],
    "Workstation ID": ["s", 128, "The client computer name shown to the server."],
  };
  // Synonyms, from SqlConnectionOptions' keyword map.
  const SYN = {
    applicationintent: "Application Intent", app: "Application Name", "extended properties": "AttachDbFilename",
    "initial file name": "AttachDbFilename", columnencryption: "Column Encryption Setting",
    connectretrycount: "Connect Retry Count", connectretryinterval: "Connect Retry Interval",
    "connection timeout": "Connect Timeout", connecttimeout: "Connect Timeout", timeout: "Connect Timeout",
    language: "Current Language", addr: "Data Source", address: "Data Source", "network address": "Data Source",
    server: "Data Source", failoverpartner: "Failover Partner", failoverpartnerspn: "Failover Partner SPN",
    hostnameincertificate: "Host Name In Certificate", database: "Initial Catalog", trusted_connection: "Integrated Security",
    ipaddresspreference: "IP Address Preference", "connection lifetime": "Load Balance Timeout",
    multipleactiveresultsets: "Multiple Active Result Sets", multisubnetfailover: "Multi Subnet Failover",
    packetsize: "Packet Size", pwd: "Password", persistsecurityinfo: "Persist Security Info",
    poolblockingperiod: "Pool Blocking Period", servercertificate: "Server Certificate", serverspn: "Server SPN",
    trustservercertificate: "Trust Server Certificate", uid: "User ID", user: "User ID", workstationid: "Workstation ID", wsid: "Workstation ID",
  };
  const CANON = new Map(Object.keys(K).map(k => [k.toLowerCase(), k]));
  for (const [s, k] of Object.entries(SYN)) CANON.set(s, k);
  // Keywords .NET Framework accepts and modern .NET refuses.
  const FRAMEWORK = new Set(["network library", "net", "network", "connection reset", "transparent network ip resolution", "transparentnetworkipresolution"]);

  const AUTH = [
    ["SqlPassword", "Sql Password"], ["ActiveDirectoryPassword", "Active Directory Password"],
    ["ActiveDirectoryIntegrated", "Active Directory Integrated"], ["ActiveDirectoryInteractive", "Active Directory Interactive"],
    ["ActiveDirectoryServicePrincipal", "Active Directory Service Principal"], ["ActiveDirectoryDeviceCodeFlow", "Active Directory Device Code Flow"],
    ["ActiveDirectoryManagedIdentity", "Active Directory Managed Identity"], ["ActiveDirectoryMSI", "Active Directory MSI"],
    ["ActiveDirectoryDefault", "Active Directory Default"], ["ActiveDirectoryWorkloadIdentity", "Active Directory Workload Identity"],
  ];
  // Exact match first, then after trimming whitespace: the order SqlClient's converters use.
  const either = (raw, test) => test(raw) ?? test(trimWs(raw));
  const lc = s => s.toLowerCase();

  function convert(key, raw) {
    const [type, arg] = K[key];
    switch (type) {
      case "s": case "attach": return raw;
      case "b": case "intsec": case "context": {
        const v = either(raw, x => ["true", "yes", ...(type === "intsec" ? ["sspi"] : [])].includes(lc(x)) ? "True" : ["false", "no"].includes(lc(x)) ? "False" : null);
        if (v === null) throw invalid(key);
        return v;
      }
      case "i": {
        const m = /^[\t\n\v\f\r ]*([+-]?)([0-9]+)[\t\n\v\f\r ]*$/.exec(raw);
        if (!m) throw invalid(key);
        const n = Number(m[1] + m[2]);
        if (n < -2147483648 || n > 2147483647 || n < arg[0] || n > arg[1]) throw invalid(key);
        return String(n);
      }
      case "e": {
        const v = either(raw, x => arg.split("|").find(o => lc(o) === lc(x)) ?? null);
        if (v === null) throw invalid(key);
        return v;
      }
      case "encrypt": {
        // Not trimmed, unlike the others: " true " in quotes is refused.
        const v = ({ true: "True", yes: "True", mandatory: "True", false: "False", no: "False", optional: "False", strict: "Strict" })[lc(raw)] ?? null;
        if (v === null) throw invalid(key);
        return v;
      }
      case "auth": {
        const v = either(raw, x => AUTH.find(([name, spaced]) => lc(x) === lc(name) || lc(x) === lc(spaced))?.[0] ?? null);
        if (v === null) throw invalid(key);
        return v;
      }
      // Compared untrimmed, and an empty value means the default.
      case "tsv": if (raw && !["latest", "sql server 2005", "sql server 2008", "sql server 2012"].includes(lc(raw))) throw invalid(key); return raw;
      case "tb": if (raw && !["implicit unbind", "explicit unbind"].includes(lc(raw))) throw invalid(key); return raw;
    }
  }

  // → { settings: Map(canonical → value), present: Set(canonical) }, or throws ConnError.
  function parse(text) {
    if (text.length > LIMIT) throw new ConnError(`Connection string is over ${LIMIT} characters.`);
    const table = new Map();        // last value wins; a key with no value still counts as present
    for (let pos = 0; pos < text.length;) {
      const [next, key, value] = pair(text, pos);
      pos = next;
      if (!key) break;
      if (FRAMEWORK.has(key)) throw new ConnError(`'${key}' works only on .NET Framework; modern .NET refuses it.`);
      const canon = CANON.get(key);
      if (!canon) throw new ConnError(`Keyword not supported: '${key}'.`);
      table.delete(canon);          // re-insert, so display order is where the winning value was written
      table.set(canon, value);
    }
    const raw = k => table.get(k) ?? null;
    // "Key=" with nothing after it means "use the default" for most keywords, but SqlClient 7.1.1
    // crashes on it (NullReferenceException) for the true/false ones and two enums, so the app fails.
    for (const [k, v] of table)
      if (v === null && (["b", "context"].includes(K[k][0]) || k === "Application Intent" || k === "Pool Blocking Period"))
        throw new ConnError(`${k} has no value. SqlClient fails on that instead of using the default: give a value or remove it.`);
    const settings = new Map();
    for (const [k, v] of table) if (v !== null) settings.set(k, convert(k, v));
    const get = k => settings.get(k);

    // SqlConnectionOptions' constructor checks, in its order.
    if (get("Context Connection") === "True") throw new ConnError("Context Connection is not supported by Microsoft.Data.SqlClient.");
    settings.delete("Context Connection");   // false is accepted and means nothing
    if (Number(get("Max Pool Size") ?? 100) < Number(get("Min Pool Size") ?? 0)) throw new ConnError("Min Pool Size cannot be greater than Max Pool Size.");
    for (const k of ["Application Name", "Current Language", "Data Source", "Failover Partner", "Initial Catalog", "Password", "User ID", "Workstation ID"])
      if ((raw(k) ?? "").length > K[k][1]) throw new ConnError(`${k} is longer than ${K[k][1]} characters.`);
    const partner = raw("Failover Partner") ?? "";
    if (partner !== "") {
      if (get("Multi Subnet Failover") === "True") throw new ConnError("Failover Partner (database mirroring) cannot be combined with Multi Subnet Failover.");
      if ((raw("Initial Catalog") ?? "") === "") throw new ConnError("Failover Partner requires Initial Catalog.");
    }
    const attach = raw("AttachDbFilename");
    // |DataDirectory| expands to a folder of the running app, and SqlClient then insists on a local
    // server: neither can be known here, so only the parts that do not depend on the machine are checked.
    if (attach !== null && !/^\|datadirectory\|/i.test(attach)) {
      if (attach.includes("|")) throw invalid("AttachDbFilename");
      if (attach.length > 260) throw new ConnError("AttachDbFilename is longer than 260 characters.");
    }
    if (get("User Instance") === "True" && partner !== "") throw new ConnError("User Instance cannot be combined with Failover Partner.");
    if (get("Application Intent") === "ReadOnly" && partner !== "") throw new ConnError("Application Intent=ReadOnly cannot be combined with Failover Partner.");
    const auth = get("Authentication"), password = table.has("Password"), user = table.has("User ID");
    if (auth && get("Integrated Security") === "True") throw new ConnError("Authentication cannot be combined with Integrated Security.");
    const spaced = auth && AUTH.find(([n]) => n === auth)[1];
    if (["ActiveDirectoryIntegrated", "ActiveDirectoryInteractive", "ActiveDirectoryManagedIdentity", "ActiveDirectoryMSI",
         "ActiveDirectoryDefault", "ActiveDirectoryWorkloadIdentity"].includes(auth) && password)
      throw new ConnError(`Authentication=${spaced} cannot be combined with Password.`);
    if (auth === "ActiveDirectoryDeviceCodeFlow" && (password || user))
      throw new ConnError(`Authentication=${spaced} cannot be combined with User ID or Password.`);
    return { settings, present: new Set(table.keys()) };
  }

  const AZURE_SQL = /(^|[:.])[^,\\]*\.database\.(windows\.net|azure\.com|cloudapi\.de|usgovcloudapi\.net|chinacloudapi\.cn|fabric\.microsoft\.com)(,|\\|$)/i;

  // → { rows: [{key, value, meaning}], findings: [{level, text}] }
  function explain(text) {
    const { settings, present } = parse(text);
    const get = k => settings.get(k);
    const rows = [...settings].map(([key, value]) => ({
      key, value: key === "Password" ? "(hidden)" : value, meaning: K[key][2] }));
    const findings = [];
    const add = (level, t) => findings.push({ level, text: t });
    const encrypt = get("Encrypt"), trust = get("Trust Server Certificate") === "True", auth = get("Authentication");
    const integrated = get("Integrated Security") === "True";

    if (get("Password")) {
      if (integrated) add("info", "Integrated Security is on, so the User ID and Password are ignored. Remove them: they are still a secret in your configuration.");
      else add("high", "This string carries a password. Anyone who can read your configuration can sign in with it, and it has to be rotated by hand. Microsoft Learn recommends Integrated Security on Windows; on Azure, Authentication=Active Directory Managed Identity (or Active Directory Default) signs in without a secret. If this string is real, rotate the password: you have shown it to this page, which kept it in this tab only.");
    }
    if (encrypt === "Strict") add("ok", "Encrypt=Strict: TDS 8.0, with TLS before anything else is sent, and the server's certificate is always validated." + (trust ? " Trust Server Certificate is ignored." : ""));
    else if (encrypt === "False") add(trust ? "high" : "warn", "Encrypt is off (False or Optional): the traffic is encrypted only if the server insists on it." + (trust ? " With Trust Server Certificate on as well, it is not validated even then." : ""));
    else if (encrypt === undefined) add("info", "Encrypt is not set. Microsoft.Data.SqlClient 4.0 and later default to true; System.Data.SqlClient and Microsoft.Data.SqlClient 3.x and earlier default to false, so the same string is unencrypted there.");
    if (trust && encrypt !== "Strict" && encrypt !== "False")
      add("high", "Trust Server Certificate is on: the connection is encrypted but the server's certificate is not checked, so anything between you and the server can pose as it. Install a certificate the client trusts, or name it with Host Name In Certificate, and turn this off.");
    if (get("Persist Security Info") === "True")
      add("warn", "Persist Security Info is on: the password can be read back from the open connection, which Microsoft Learn warns risks it being logged or traced. Leave it at the default, false.");
    if (auth === "ActiveDirectoryManagedIdentity" || auth === "ActiveDirectoryMSI" || auth === "ActiveDirectoryWorkloadIdentity")
      add("ok", `Signs in with a managed identity: no secret in the string.${get("User ID") ? " User ID is the user-assigned identity's client ID." : " No User ID, so the system-assigned identity is used."}`);
    else if (auth === "ActiveDirectoryDefault")
      add("ok", "Active Directory Default tries non-interactive credentials in turn (environment, workload identity, managed identity, developer tools), so the same string works on a laptop and in Azure without a secret.");
    else if (auth === "ActiveDirectoryServicePrincipal" && get("Password"))
      add("info", "Service principal sign-in: User ID is the application (client) ID and Password is its client secret.");
    const server = get("Data Source") ?? "";
    if (AZURE_SQL.test(server)) {
      const t = get("Connect Timeout");
      if (t === undefined || (Number(t) > 0 && Number(t) < 30))
        add("info", `Azure SQL: Microsoft Learn recommends Connect Timeout=30 (this string uses ${t ?? "the default, 15"}).`);
    }
    if (!present.has("Data Source")) add("info", "No Data Source: SqlClient connects to the default instance on this computer.");
    return { rows, findings };
  }

  // Strings from other drivers, recognised by a first keyword SqlClient refuses.
  function hint(text) {
    if (/(^|;)\s*driver\s*=/i.test(text)) return "This looks like an ODBC connection string (Driver=). This page reads Microsoft.Data.SqlClient strings.";
    if (/(^|;)\s*provider\s*=/i.test(text)) return "This looks like an OLE DB connection string (Provider=). Microsoft.Data.SqlClient does not use Provider.";
    if (/(^|;)\s*metadata\s*=/i.test(text)) return "This looks like an Entity Framework 6 string: the SqlClient part is the value of 'provider connection string'.";
    if (/(^|;)\s*(endpoint\s*=\s*sb:|accountname\s*=|sharedaccess)/i.test(text)) return "This looks like an Azure Storage or Service Bus connection string. The SAS explainer reads those.";
    return null;
  }

  return { parse, explain, hint, ConnError, LIMIT };
})();
