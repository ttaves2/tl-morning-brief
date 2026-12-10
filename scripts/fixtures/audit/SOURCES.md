# Vulnerable packages fixtures

Made for this site on 5 November 2026 in a throwaway project, not copied from anyone's repository: a .NET 10 project referencing
Newtonsoft.Json 12.0.1, System.Text.Json 8.0.0 and Microsoft.Data.SqlClient 5.1.0, restored against nuget.org, and `npm audit` on a
lock-file-only install (`--ignore-scripts`). Local paths are replaced (`C:\src\VulnDemo`).

| File | Command |
|---|---|
| `dotnet-list.json` | `dotnet list package --vulnerable --include-transitive --format json` |
| `dotnet-list.txt` | the same, as a table |
| `restore-warnings.txt` | `dotnet restore` (NU1901 to NU1904 warnings) |
| `npm-audit.json` | `npm audit --json` |

Advisory titles and links in them come from the GitHub Advisory Database (CC BY 4.0). Used by `scripts/test-audit-tools.mjs`.
