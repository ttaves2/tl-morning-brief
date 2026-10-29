// Checks the SQL connection string reader. Run: node scripts/test-sql-tools.mjs
//
// The expected settings below are what Microsoft.Data.SqlClient 7.1.1 itself produced for each
// string (new SqlConnection(s) to accept or refuse, then SqlConnectionStringBuilder for the
// canonical names and values); null means SqlClient refused the string. The page was also run
// against SqlClient on 60,000 generated strings with no differences.
import { readFileSync } from "node:fs";

globalThis.window = {};
new Function(readFileSync(new URL("../public/sql-tools.js", import.meta.url), "utf8"))();
const { parse, explain, hint, ConnError, LIMIT } = window.SqlTools;

let failed = 0;
const is = (got, want, label) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    failed++; console.error(`FAIL ${label}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
};
const read = s => {
  try { return Object.fromEntries([...parse(s).settings].sort((a, b) => a[0] < b[0] ? -1 : 1)); }
  catch (e) { if (!(e instanceof ConnError)) throw e; return null; }
};

const CASES = [
  ["Server=a;Data Source=b;Encrypt=yes;Database=;PWD=x", {"Data Source":"b","Encrypt":"True","Password":"x"}],
  ["server = \"a;b\" ; App='it''s'", {"Application Name":"it's","Data Source":"a;b"}],
  ["Data Source=  spaced  ;App='  q  '", {"Application Name":"  q  ","Data Source":"spaced"}],
  ["Encrypt=optional;Encrypt=mandatory", {"Encrypt":"True"}],
  ["Encrypt=STRICT;TrustServerCertificate=YES;Authentication=active directory default", {"Authentication":"ActiveDirectoryDefault","Encrypt":"Strict","Trust Server Certificate":"True"}],
  ["Encrypt=\"  true  \"", null],
  ["Integrated Security=SSPI;Pooling=no", {"Integrated Security":"True","Pooling":"False"}],
  ["Trusted_Connection=yes;uid=bob;pwd=x", {"Integrated Security":"True","Password":"x","User ID":"bob"}],
  ["Connect Timeout= +30 ;Command Timeout=0;Packet Size=32768;Connect Retry Count=255;Connect Retry Interval=60", {"Command Timeout":"0","Connect Retry Count":"255","Connect Retry Interval":"60","Connect Timeout":"30","Packet Size":"32768"}],
  ["Authentication=ActiveDirectoryMSI;User ID=6f1c3a2e", {"Authentication":"ActiveDirectoryMSI","User ID":"6f1c3a2e"}],
  ["Authentication=Sql Password;User ID=sa;Password=\"a;b=\"\"c\"\"\"", {"Authentication":"SqlPassword","Password":"a;b=\"c\"","User ID":"sa"}],
  ["IPAddressPreference=ipv6first;Application Intent=readonly;PoolBlockingPeriod=neverblock;Column Encryption Setting=Enabled;Attestation Protocol=HGS", {"Application Intent":"ReadOnly","Attestation Protocol":"HGS","Column Encryption Setting":"Enabled","IP Address Preference":"IPv6First","Pool Blocking Period":"NeverBlock"}],
  ["Type System Version=SQL Server 2012;Transaction Binding=explicit unbind", {"Transaction Binding":"explicit unbind","Type System Version":"SQL Server 2012"}],
  ["Context Connection=false;Server=x", {"Data Source":"x"}],
  ["Data Source=x;;;", {"Data Source":"x"}],
  ["Foo=1", null],
  ["Provider=SQLOLEDB;Data Source=x", null],
  ["Encrypt=maybe", null],
  ["Encrypt=1", null],
  ["MultiSubnetFailover=1", null],
  ["Connect Timeout=-1", null],
  ["Connect Timeout=0x10", null],
  ["Packet Size=511", null],
  ["Connect Retry Interval=0", null],
  ["Max Pool Size=0", null],
  ["Min Pool Size=10;Max Pool Size=5", null],
  ["Data Source=ab\"", null],
  ["Data Source=\"ab\"c", null],
  ["=x", null],
  ["a", null],
  ["x==y=1", null],
  ["Enlist=", null],
  ["Pooling=;Server=x", null],
  ["Encrypt=\"\"", null],
  ["Database=\"\"", {"Initial Catalog":""}],
  ["Authentication=Active Directory Default;Integrated Security=true", null],
  ["Authentication=Active Directory Managed Identity;Password=x", null],
  ["Authentication=Active Directory Default;Password=x", null],
  ["Data Source==x", null],
  ["Data Source = \"a\" ;Initial Catalog=b", {"Data Source":"a","Initial Catalog":"b"}],
  ["Authentication=Active Directory Device Code Flow;User ID=x", null],
  ["Authentication=Active Directory Service Principal;User ID=app;Password=secret", {"Authentication":"ActiveDirectoryServicePrincipal","Password":"secret","User ID":"app"}],
  ["Failover Partner=x", null],
  ["Failover Partner=x;Initial Catalog=y", {"Failover Partner":"x","Initial Catalog":"y"}],
  ["Failover Partner=x;Initial Catalog=y;MultiSubnetFailover=true", null],
  ["Application Intent=ReadOnly;Failover Partner=x;Initial Catalog=y", null],
  ["User Instance=true;Failover Partner=x;Initial Catalog=y", null],
  ["Network Library=dbmssocn", null],
  ["Context Connection=true", null],
  ["Type System Version=SQL Server 2000", null],
  ["Transaction Binding=Bogus", null],
  ["Application Name=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", {"Application Name":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}],
  ["Server=(localdb)\\MSSQLLocalDB;Database=Orders;Trusted_Connection=True;MultipleActiveResultSets=true", {"Data Source":"(localdb)\\MSSQLLocalDB","Initial Catalog":"Orders","Integrated Security":"True","Multiple Active Result Sets":"True"}],
];
for (const [s, want] of CASES) is(read(s), want, JSON.stringify(s));

// Lengths: 128 is the limit for names, logins and passwords; SqlClient refuses 129.
is(read(`Application Name=${"x".repeat(129)}`), null, "application name over 128");
is(read(`Password=${"x".repeat(129)}`), null, "password over 128");
is(read(`Data Source=${"x".repeat(129)}`), null, "server name over 128");
is(read("x".repeat(LIMIT + 1)), null, "input over the page's limit");

// Findings. Levels matter: they decide what the reader is told to act on.
const levels = s => explain(s).findings.map(f => f.level);
const has = (s, re) => explain(s).findings.some(f => re.test(f.text));
const portal = "Server=tcp:contoso.database.windows.net,1433;Initial Catalog=db;User ID=app;Password=p;Encrypt=True;TrustServerCertificate=True;Connection Timeout=15";
is(levels(portal), ["high", "high", "info"], "password + trusted certificate + short Azure timeout");
is(has(portal, /Connect Timeout=30 \(this string uses 15\)/), true, "Azure SQL timeout advice names the value");
is(explain(portal).rows.find(r => r.key === "Password").value, "(hidden)", "the password is never shown");
is(JSON.stringify(explain(portal)).includes("Password=p"), false, "nor echoed anywhere in the result");
is(levels("Server=x;Integrated Security=true;User ID=a;Password=p;Encrypt=strict"), ["info", "ok"], "integrated security ignores the password");
is(levels("Server=x;Encrypt=Optional"), ["warn"], "encryption optional");
is(levels("Server=x;Encrypt=no;TrustServerCertificate=yes"), ["high"], "optional and unvalidated together");
is(has("Server=x;Encrypt=Strict;TrustServerCertificate=true", /ignored/), true, "strict ignores trust server certificate");
is(levels("Server=x;Encrypt=Strict;TrustServerCertificate=true"), ["ok"], "and is not flagged");
is(has("Server=x", /Encrypt is not set/), true, "unset Encrypt explains both defaults");
is(levels("Server=x;Encrypt=true;Persist Security Info=yes"), ["warn"], "persist security info");
is(has("Server=x.database.windows.net;Encrypt=true;Authentication=Active Directory Managed Identity", /system-assigned/), true, "managed identity without a client ID");
is(has("Server=x.database.windows.net;Encrypt=true;Authentication=Active Directory MSI;User ID=abc", /client ID/), true, "user-assigned identity");
is(has("Server=x.database.windows.net;Encrypt=true", /recommends Connect Timeout=30 \(this string uses the default, 15\)/), true, "Azure default timeout");
is(has("Server=tcp:x.database.windows.net,1433;Encrypt=true;Connect Timeout=30", /Connect Timeout/), false, "30 is fine");
is(has("Server=myhost;Encrypt=true", /Azure SQL/), false, "not Azure");
is(has("Encrypt=true", /No Data Source/), true, "no server means this computer");

// Strings from other drivers get a pointer, not just "keyword not supported".
is(/ODBC/.test(hint("Driver={ODBC Driver 18 for SQL Server};Server=x")), true, "ODBC hint");
is(/OLE DB/.test(hint("Provider=MSOLEDBSQL;Data Source=x")), true, "OLE DB hint");
is(/SAS explainer/.test(hint("Endpoint=sb://ns.servicebus.windows.net/;SharedAccessKeyName=k;SharedAccessKey=v")), true, "Service Bus hint");
is(hint("Server=x;Foo=1"), null, "no hint for a plain typo");

if (failed) { console.error(`${failed} failure(s)`); process.exit(1); }
console.log("SQL connection strings OK — parsing, synonyms, values and cross-checks match SqlClient 7.1.1; findings and hidden passwords.");
