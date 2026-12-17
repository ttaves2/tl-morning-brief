# Morning Brief

The news page's Reading history disclosure exports and imports up to 500 read marks for another browser.
Imports preview the URL list and counts, preserve existing marks, and add the latest imported marks that fit.
These URL-only files stay local; they do not contain saved-story snapshots or change filters and stack selections.

Static news site: IT security, .NET, Angular, Azure (API Management, Service Bus,
Functions, Front Door) and AI (enterprise AI, AI coding, RAG, MCP, Foundry, Copilot Studio). No framework, no build step. `public/index.html` fetches
`public/news.json` and renders it. Filters stay in the page link, so that view can be
bookmarked, and Copy view turns the stories on screen into a markdown note. A story whose headline calls for one of the
site's tools (a Node security release, an OpenSSH flaw, a .NET servicing update) gets a "Check yours" link to it;
`public/story-tools.js` holds the title rules, and most stories match none.
`public/releases.html` does the same with
`public/releases.json` for end-of-support dates, with stack/date filters, a timeline of remaining
support (the default view), technology or monthly deadline grouping, and an
"Add to calendar" `.ics` export; versions and dates that moved since your last visit are marked.
My stack selections can be exported as JSON and merged into another browser after an import preview.
Rows with an official migration page link to it ("How to move off it"), as do the project
checker's findings and the calendar events.
`public/patches.html` lists every CVE the brief has mentioned, exploited ones first (a story said so, or CISA's KEV
lists it; KEV entries show their federal due date and ransomware use from `kev.json`, soonest first), and lets you mark each patched
or not affected, under a line saying when the next Patch Tuesday lands. Visiting it saves validated story snapshots locally, so open work stays
listed even after a story leaves the archive. Snapshots and backups also retain KEV listings;
fallback dates are labelled as saved data, and current feed corrections replace them. Feed failures show available snapshots and
an explicit notice. Search by CVE, title, summary or source intersects the status filters;
a complete CVE ID selects that row alone. “Compare CVEs from a report” accepts scanner or ticket text, shows
the matching rows in patch priority order and lists IDs absent from the available stories. Closing it clears the text.
Copy view makes a markdown work note of the visible
CVEs, local statuses, exploitation flags and source links; Export backup still moves the saved data.
These snapshots and marks belong to this browser only.
`public/archive.html` keeps stories that rolled off the
front page for eight weeks, grouped by published or retired week, with category/search/stack
filters, Save buttons, Copy view notes with both dates, and Copy link for category/query/Mine/week-grouping URLs. Mine uses each reader's local stack; shared links do not freeze the eight-week archive. `public/feed.xml` is an Atom feed of the stories, with one per category (`feed-security.xml` and so on), all rendered by `node scripts/feed.mjs`. `public/changelog.html` lists every change
and which model made it, with search, model filtering and a New since last visit view.
`public/json-tools.html` also converts bounded JSON Lines/NDJSON records to and from arrays, preserving token values and reporting invalid physical lines. It formats,
minifies and validates pasted JSON in the browser, preserving exact numeric literals.
`public/pointer-tools.html` (`/pointer`) finds a value by JSON Pointer or browsable child keys,
preserving exact number/string tokens and refusing ambiguous duplicate target keys.
`public/cron-tools.html` explains an Azure Functions timer schedule and lists its next runs.
`public/retry-tools.html` (`/retry`) compares fixed/exponential delays, caps, full-jitter bounds and per-attempt timeouts with a total budget. It is a local arithmetic model, not an SDK simulation.
`public/tips.html` lists the daily "one thing" tips, with category filters and literal search across titles, explanations, code and sources; the newest also shows under the news. Filters last only for the current visit.
`public/events.html` lists conferences and launches from `public/events.json`, Azure OpenAI model versions retiring in the next 30
days (from `public/models.json`, one row per date) and the next Patch Tuesday; the next three also show under the news, and the
same rows feed This week and site search. Each event offers an all-day `.ics` download covering all its dates.
`public/search.html` searches every page at once (tools, the upgrade guide's changes and the About page's sections, news, archive, CVEs, support dates, hardening, tips,
events and the changelog), and `public/opensearch.xml` lets a browser add it as a search engine.
Radar, checklist, tip and event results jump to a focused, outlined item after its page loads;
`public/item-links.js` shares their stable keys between search and destination pages.
`public/week.html` puts the last seven days on one page (exploited CVEs first, soonest CISA due date first, then every story by category,
support ending within 30 days and dates within 14) and copies them as one markdown note for a team chat.
`public/status.html` says whether each content file was refreshed on schedule (news and tips daily, the radar weekly)
and shows the latest change and code review; it is linked from the news page's footer.
`public/about.html` ("How this brief is made") tells readers who writes the brief, the rules a story must meet,
what the badges mean and what stays in the browser; it restates `prompts/morning.md`, so change them together.
`public/dotnet-upgrade.html` (`/upgrade`, "Moving off .NET 8 and 9") is a static page of 17 breaking changes on the way to
.NET 10 for a containerised ASP.NET Core API on SQL Server, each with its fix and Learn page; linked from the news footer and
the radar. Its facts were read on 5 November 2026: recheck them against Learn's breaking-change lists if you edit it.
`public/hardening.html` is a hardening checklist for the stack (ASP.NET Core, Angular, Functions,
Service Bus, API Management, AI, GitHub Actions and CI, containers), each item linked to its official source; ticks stay in the browser.
`public/jwt-tools.html` decodes a JWT in the browser — header, claims with plain-English
meanings, expiry in local time — and never verifies a signature, because it has no keys.
`public/time-tools.html` converts Unix seconds, milliseconds and ISO timestamps to UTC
and local time. It also compares two independently typed timestamps, reporting signed elapsed milliseconds,
seconds and 24-hour days, including explicit offset changes. `public/url-tools.html` inspects HTTP(S) URL components and ordered query
parameters, showing encoded and decoded values without opening the URL.
`public/hash-tools.html` computes SHA-256 for text or files up to 50 MiB and compares a
pasted checksum without uploading anything. Its batch section checks up to 100 local files against plain sha256sum
manifest lines, showing matches, mismatches, missing files and unlisted selections. It hashes exact bytes sequentially,
with a 100 MiB total cap; directory paths, escaped names and tagged manifests are refused.
`public/sas-tools.html` explains what an Azure
Storage SAS or Service Bus token grants and how to revoke it, without verifying it.
`public/header-tools.html` checks pasted response headers against OWASP (HSTS, CSP, framing,
cookies, CORS, stack-revealing headers) without fetching anything. Status-line-delimited redirect/proxy response blocks stay
separate, defaulting to the last pasted response with an earlier-response selector; body lines after a header section are ignored.
`public/type-tools.html` turns a pasted JSON sample into System.Text.Json classes and TypeScript interfaces. `public/cert-tools.html` decodes a pasted
certificate or chain (expiry, SANs, key, signature, thumbprints) and refuses private keys.
`public/project-tools.html`
checks a pasted project file (.csproj, packages.config, global.json, package.json, Bicep, ARM or
Terraform) against the release radar's end-of-support dates, read from `releases.json`. Each has a short address (`/jwt`, `/sas`, …) in `public/_redirects`. These tools are linked from `public/tools.html`,
the Tools navigation entry. `public/cidr-tools.html` calculates IPv4 CIDR ranges and checks
address membership, splits networks into equal subnets (a bounded 256-row preview), and finds the smallest single
covering CIDR while counting addresses outside the requested endpoints. The same endpoints yield a copyable
list of the fewest CIDRs that cover the requested range exactly. Tool pages use one All tools link back to the hub so their navigation
stays compact on a phone. `public/base64-tools.html` encodes and decodes UTF-8 text as
Base64 or Base64url, with explicit padding and whitespace rules and no stored inputs.
`public/diff-tools.html` compares two snippets line by line, showing additions, removals,
line numbers and final-newline differences. It normalizes line endings to LF and keeps
spaces and case significant, with a 2,000-line/100,000-character limit per input.

The hardening checklist copies itself as a markdown task list (what's left, or everything with ticks as `[x]`)
for a GitHub issue or work item. It can also export checked IDs to a JSON backup and preview/import it in
another browser. Import merges recognized ticks with existing ones; nothing is uploaded.

The Tools hub searches names, descriptions and familiar keywords such as PEM and csproj.
Search is per-visit; Clear search restores every card.

`public/uuid-tools.html` (`/uuid`) inspects GUID/UUID formats, versions and variants,
decodes v1/v6/v7 timestamps to milliseconds, and generates v4 IDs using the browser's
secure random generator. Inputs stay in the tab; no byte-array interpretation or UUID registry lookup.

`public/version-tools.html` (`/versions`) explains an npm range (`^1.2.3`, `~1.2`, `1.x || >=2.5`)
or a NuGet range (`[1.0,2.0)`, bare `6.1`) and tests a pasted version list against it, including
the prerelease rules each applies. It follows node-semver 7.8.4 and the .NET 10 SDK's NuGet parser;
floating NuGet versions (`1.*`) are refused. No package feed is contacted.

The site can be installed to a phone's home screen: `public/manifest.webmanifest` gives it a name,
an icon and shortcuts to the radar, patch list, Coming up and tools, and every page sets
`theme-color` so the browser bar matches the page. There is no service worker, so it is not offline.

`public/sql-tools.html` (`/sql`) reads a SQL Server or Azure SQL connection string as
Microsoft.Data.SqlClient 7.1.1 does (synonyms, quoting, last value wins, refused values and
combinations) and flags password, Encrypt and TrustServerCertificate risks. Passwords are never
shown; nothing connects.

`public/hidden-tools.html` (`/hidden`) finds characters you cannot see in pasted code or text: bidirectional
controls left open on a line (Trojan Source), zero-width and other invisible characters, Unicode tag characters
(decoded, since they hide instructions from people but not from AI models), unusual spaces, control characters and
words that mix Latin with look-alike Cyrillic or Greek letters.

`public/redact-tools.html` (`/redact`) returns a copy of a pasted log, config file or HTTP trace with secrets
replaced by `[REDACTED kind #n]`: well-known token formats (GitHub, npm, NuGet, AWS, Slack, Stripe, Google, OpenAI,
Anthropic), JWTs, private keys, Entra ID client secrets and Azure account keys anywhere, plus values marked by their
name or place (`Password=`, `"client_secret":`, `Authorization:`, cookies, `sig=`, `code=`, URL passwords). Only the
value is replaced, and the same secret keeps one number. It cannot find an unlabelled secret, and says so.

`public/apim-tools.html` (`/apim`) reads a pasted Azure API Management policy or fragment, with C# expressions left
unescaped as the portal allows. It lists each section in the order it runs, says what `<base />` pulls in from the broader
scopes for the scope you pick, and reports what Microsoft Learn warns about: a missing `base`, more than one backend
policy, CORS wildcards and order, `validate-jwt` without expiry, signature or audience checks, secrets written into the
XML, keys in URLs, plain-HTTP backends, body reads that consume the stream, and missing timeouts. Each finding links its page.

`public/waf-tools.html` (`/waf`) reads an Azure Front Door WAF policy as JSON (ARM template, resource, `az` output or bare
custom rules) and writes each custom rule as a sentence in evaluation order, then the managed rule sets that run if no rule
decided. Findings from Learn: Detection mode, access granted by spoofable `RemoteAddr`, Allow rules that skip the Default
Rule Set, rules made unreachable by a match-all, duplicate priorities, Redirect without a URL, rate-limit windows and low
thresholds, unsupported regex, DRS before 2.0, `EqualsAny` exclusions and classic-tier policies.

`public/actions-tools.html` (`/actions`) reads a GitHub Actions workflow (YAML, parsed in `actions-tools.js`: block and
flow collections, block scalars, anchors and aliases; merge keys refused as GitHub refuses them) and lists its triggers,
each job's effective token permissions and every action or reusable workflow with how it is pinned. Findings from GitHub
Docs, each with its line: untrusted `github.event` text in `run` or `github-script`, `pull_request_target`/`workflow_run`
jobs that check out the pull request's code, actions on a branch or tag rather than a full-length SHA, missing or
`write-all` permissions, self-hosted runners, `secrets: inherit`, `azure/login` with stored `creds`, and secrets in the file.

`public/sdk-tools.html` (`/sdk`) takes a `global.json` (comments allowed, via `jsonc.js`) and the output of
`dotnet --list-sdks`, and shows the SDK `dotnet` picks by Learn's roll-forward table (feature bands, `patch` as the default
for a pinned version, `latestMajor` without one, prerelease SDKs unless `allowPrerelease` is false), what each of the nine
policies would pick, invalid versions and policies (which make dotnet silently ignore the sdk section), a custom `errorMessage`, `paths`, and the chosen SDK's .NET support
date from the radar.

`public/hostjson-tools.html` (`/hostjson`) checks an Azure Functions `host.json` against the chosen hosting plan, from
Learn's host.json reference, Extension bundles and timeout-per-plan pages: `functionTimeout` format and plan maximum
(Consumption 10 minutes, `-1` unbounded elsewhere), the 230-second HTTP limit, the extension bundle range's highest major
and its support state (3.x and older deprecated, open or preview ranges), 1.x-layout binding sections at the top level,
`functions`, `retry`, file logging, sampling, SQL command text, and each value's `AzureFunctionsJobHost__` override name
(flattened by `appsettings-tools.js`).

`public/aspnet-tools.html` (`/aspnet`) reviews an ASP.NET Core `Program.cs` (comments removed, not compiled, `IsDevelopment()`
if/else blocks followed) against Microsoft's ASP.NET Core docs and API reference: the developer exception page, OpenAPI/Swagger or
HSTS on the wrong side of a Development check, middleware order (UseCors, UseAuthentication, UseAuthorization; forwarded headers
first; rate limiting after routing), CORS with AllowAnyOrigin or SetIsOriginAllowed(_ => true) plus AllowCredentials, plain-HTTP
origins, `RequireHttpsMetadata = false`, token validation switched off, a replaced SignatureValidator, a signing key written as a
string literal, a long ClockSkew, cleared KnownProxies/KnownNetworks, X-Forwarded-Host without AllowedHosts and `ForwardLimit = null`.
It also lists the pipeline in order. Tested on 491 real Program.cs files from GitHub (fixtures in `scripts/fixtures/aspnet/`).

`public/ngssr-tools.html` (`/ssr`) checks an Angular SSR app's `server.ts` and app config (comments stripped, not compiled),
`angular.json` and `package.json` against angular.dev's security and SSR guides and @angular/ssr's engine source: `allowedHosts` from
the engine and angular.json (merged, with `"*"` a Risk and ports or bare IPv6 never matching), `NG_ALLOWED_HOSTS`, `trustProxyHeaders`,
`withHttpTransferCacheOptions` settings that put user-specific responses or sensitive headers into the HTML, a raised
`maxResponseBodySize`, the deprecated `CommonEngine`, and @angular/ssr versions affected by CVE-2026-27739 (or `@nguniversal`, which
has no fix). Tested on 387 real files from GitHub (fixtures in `scripts/fixtures/ngssr/`).

`public/mcpauth-tools.html` (`/mcpauth`) takes an MCP server's URL, the `WWW-Authenticate` header of its 401, its OAuth Protected
Resource Metadata and its authorization server's metadata (any of them), lists the URLs a client requests in the order the MCP
specification (2026-07-28) gives, and checks the documents: RFC 9728's exact `resource` match (including the stricter rule for
metadata found through `resource_metadata`), `authorization_servers`, HTTPS, `bearer_methods_supported`, `offline_access`, the
`issuer` match, PKCE with S256, OAuth 2.1 grant types, client registration (metadata documents, deprecated dynamic registration, or
pre-registration only) and the RFC 9207 `iss` parameter. Nothing is fetched. Tested with Linear's, Asana's and GitHub's public
documents (`scripts/fixtures/mcpauth/`).

`public/cors-tools.html` (`/cors`) explains why a browser allowed or blocked a cross-origin request. Describe the request (page origin,
URL, method, cookies, headers) and paste the responses: it follows the Fetch standard's steps, names the header that fails, and shows
the `OPTIONS` request the browser sends, a `curl` command for it and the narrowest ASP.NET Core policy that fits.

`public/regex-tools.html` (`/regex`) looks for input that makes a regular expression slow (ReDoS). It builds an attack around
every unbounded repeat (text that reaches it, text it can match more than one way, then a character that fails), times each in a
worker at growing lengths and stops one that hangs. It reports exponential or polynomial growth, the input to reproduce it in
JavaScript and C#, and .NET's fixes (NonBacktracking, a match timeout, atomic groups). .NET syntax is rewritten where the meaning is
identical. Checked on known-vulnerable patterns, 2,048 regexes from this repository and .NET 10.

`public/storage-tools.html` (`/storage`) reads Azure Storage account settings from an ARM template (Bicep after `az bicep build`),
a storage account resource, or `az storage account show` / `list` output, and checks them against Microsoft Learn: anonymous
read access on the account and on each container (a container asking for it while the account forbids it is a note, not a risk),
secure transfer, a minimum TLS below 1.2, Shared Key authorization (not set means allowed) and a missing SAS expiration policy,
cross-tenant object replication, networks left open to everyone, and blob and container soft delete where the blob service is in
the paste. Values written as ARM expressions are not judged. Tested on about 120 real templates (fixtures in `scripts/fixtures/storage/`).

`public/pip-tools.html` (`/pip`) reads a pip `requirements.txt` (or `pip freeze` output) the way pip does: continuation lines,
comments, options after a requirement, quoted `-e` values, paths. It applies pip's own documentation: `--extra-index-url` (no
priority between indexes, so dependency confusion), plain-HTTP indexes, links and VCS URLs, `--trusted-host`, credentials in
URLs instead of `${VAR}` (never shown), hash-checking mode pip would refuse (partly hashed, or hashed but unpinned),
md5/sha1/sha224 hashes, unpinned versions, Git requirements on a branch, a tag or the Git protocol, and lines pip cannot read.
Its parsing agrees with pip's own `parse_requirements` on 699 of 706 real files that pip parses (the rest are lines pip's parser
passes and its installer refuses). Tested on 734 real files (fixtures in `scripts/fixtures/pip/`).

`public/ngdep-tools.html` (`/ngdep`) finds deprecated Angular APIs in pasted components, templates, modules and tests:
imports of deprecated exports (exact, from `public/ng-deprecations.js`, which `scripts/ng-deprecations.cjs` builds from the
`@deprecated` notes in the published @angular typings with the TypeScript compiler), template syntax on deprecated directives
(`*ngIf`, `*ngFor`, `ngSwitch`, legacy `[@trigger]` animations, `ngModel` with `formControl`) and deprecated members with
distinctive names (`getCurrentNavigation()`, `reportProgress`, `allowSignalWrites`, `canLoad`…). Each finding quotes Angular's
note. Rerun the generator when an Angular minor or major ships (the script header says how). Tested on 1242 real files
(fixtures in `scripts/fixtures/ngdep/`).

`public/schema-tools.html` (`/schema`) checks JSON Schemas for Azure OpenAI structured outputs against the subset Microsoft
Learn documents: an object at the root, every property required, `additionalProperties: false` on every object, no unsupported
type-specific keywords (`pattern`, `format`, `minLength`, `minimum`, `minItems`…), no combinators but `anyOf`, internal
`$ref`s only, five object levels and 100 properties at most, and no parallel tool calls with strict functions. It reads a bare
schema, a `json_schema` block, `text.format`, a function definition or a whole Chat Completions or Responses request. Every
example schema on Learn's page passes, which the test enforces. Tested on 318 real files (fixtures in `scripts/fixtures/schema/`).

`public/saml-tools.html` (`/saml`) decodes a SAML message pasted as the browser shows it: a base64 `SAMLResponse`, a form
body, a Redirect-binding URL (base64 of raw DEFLATE, inflated with the browser's `DecompressionStream`) or XML. It shows the
issuer (naming an Entra ID tenant), status, subject, audience, validity, sign-in method, claims, signatures and their
certificates (read by `cert-tools.js`), and reports what a service provider must refuse: no signature, SHA-1 or MD5, a
signature that covers a different element (signature wrapping), extra assertions, a DOCTYPE (XXE), a recipient that is not the
destination, no audience, and long validity. It decodes and never verifies. Tested on 542 real messages (fixtures in
`scripts/fixtures/saml/`).

`public/pipelines-tools.html` (`/pipelines`) reads an Azure Pipelines YAML file or template: Microsoft-hosted images that are
retired or scheduled for removal (dates from Learn's deprecation schedule), secrets written into the YAML, secret variables and
`System.AccessToken` pasted into a script by a `$(…)` macro instead of mapped through `env:`, push-controlled values (branch
names, commit messages) pasted the same way, secret-setting logging commands with a literal value, `persistCredentials: true`
and `addSpnToEnvironment` on Azure CLI tasks. YAML is read by `actions-tools.js`'s parser, which now also takes `${{ }}`
template expressions as keys; checked against js-yaml 4.1.0 on 796 real pipelines. Tested on 789 real files (fixtures in
`scripts/fixtures/pipelines/`).

`public/webconfig-tools.html` (`/webconfig`) reads a `web.config` (or one pasted section) for ASP.NET on .NET Framework, the
ASP.NET Core Module and IIS: debug compilation, custom errors off, tracing, fixed `machineKey` values (Microsoft's 2025 warning
about ViewState code injection with publicly disclosed keys), `enableViewStateMac="false"`, Forms authentication and session
cookies, `ASPNETCORE_ENVIRONMENT=Development`, stdout logging, directory browsing, IIS detailed errors, the X-Powered-By and
X-AspNet-Version headers, and passwords or keys in connection strings and app settings (named, never shown). The target .NET
Framework is checked against the lifecycle: retired versions by date, and 4.6.2 by the release radar's row. Deployment
placeholders are not judged; config transforms are checked for what they set. XML is read by `apim-tools.js`'s parser. Tested
on 809 real files (fixtures in `scripts/fixtures/webconfig/`).

`public/entra-tools.html` (`/entra`) reads Microsoft Entra app registrations: a manifest in the Microsoft Graph format or the
older Azure AD Graph one (Teams Toolkit's `aad.manifest.json`), `az ad app show` / `list` output or a Graph response. It applies
Microsoft Learn's app registration security practices and redirect URI rules: wildcard, http, URN, tunnel and shared-hosting
redirect URIs, localhost URIs that differ only by port, the implicit grant, public client flows, secrets and certificates expired
or within 30 days of expiry, a secret's value in the paste, identifier URIs and the access token version, Azure AD Graph
permissions, and Microsoft Graph application permissions, with those that let the app grant itself more called out. Permission
IDs are named from `public/graph-permissions.js`, which `scripts/graph-permissions.mjs` builds from Learn's permissions reference.
Placeholders and masked values are not judged. Tested on 587 real manifests (fixtures in `scripts/fixtures/entra/`).

`public/aoai-tools.html` (`/aoai`) reads Azure OpenAI (Foundry) accounts and model deployments from Bicep, ARM templates,
Terraform or `az cognitiveservices` output, and checks each deployment's model and version against the Azure OpenAI table of
Microsoft Learn's model retirement schedule, which `scripts/models.mjs` copies into `public/models.json` each morning. The
`versionUpgradeOption` and deployment type decide what that date means: `NoAutoUpgrade` stops working, provisioned deployments are
migrated by hand, and eligible Standard deployments follow their configured upgrade policy. Unresolved settings are flagged for inspection. Accounts are checked for keys (`disableLocalAuth` /
`local_auth_enabled`), the custom subdomain Microsoft Entra ID needs, and public network access. Values set by parameters or
variables are not judged. Tested on 884 real files (fixtures in `scripts/fixtures/aoai/`).

`public/node-tools.html` (`/node`) reads the Node.js pins in `.nvmrc`, `.node-version`, `.tool-versions`, `mise.toml`,
`package.json` (`engines`, `volta`, `devEngines.runtime`), Dockerfile `FROM node:…` lines, `actions/setup-node`, Azure Pipelines'
`UseNode@1`/`NodeTool@0` and App Service's `linuxFxVersion`/`WEBSITE_NODE_DEFAULT_VERSION`, and checks each against the Node lines
on the release radar, loaded from `releases.json` at run time so the morning refresh keeps it current: end-of-life lines, pins that
cannot reach the newest patch, immutable Docker image digests, floating aliases (`node`, `latest`), task defaults, and files that disagree. Ranges are read with
`version-tools.js` (node-semver's rules). Tested on 1,411 real files from GitHub (fixtures in `scripts/fixtures/node/`).

`public/funcsec-tools.html` (`/funcsec`) checks a Function App's (or App Service app's) settings from an ARM template (including
languageVersion 2.0 symbolic resources and nested deployments), an ARM resource, `az functionapp show` / `config show` output, or an
app settings list, against Learn's "Securing Azure Functions" and the App Service TLS, FTP and basic-auth pages: `httpsOnly`, minimum
TLS (site and scm), `ftpsState`, `basicPublishingCredentialsPolicies`, remote debugging, `/admin` isolation, CORS `*`, access
restrictions and the scm site, managed identity, out-of-support runtime and in-process worker settings, `AzureWebJobsStorage` with an
account key, secrets written into app settings (named, never shown) and SAS package URLs. ARM expressions are not judged. Tested on
223 real files (fixtures in `scripts/fixtures/funcsec/`).

`public/isolated-tools.html` (`/isolated`) takes an in-process Azure Functions project's `.csproj`, C# code and `local.settings.json`
(any of them) and lists what Microsoft's migration guide asks to change for the isolated worker model, each with its line: the
`Azure.Functions.Sdk` project SDK and the guide's .NET 10 references, the package replacement table, `Microsoft.Azure.Functions.Extensions`
and other `Microsoft.Azure.WebJobs.*` packages, a timer trigger's package, worker minimums per target, `FunctionsStartup` → Program.cs,
`[FunctionName]`, `ILogger` parameters, `IAsyncCollector`/`out` outputs, `IBinder`, renamed input/output binding attributes,
`ExecutionContext`, in-process HTTP types and synchronous stream I/O, Durable Functions, Newtonsoft.Json attributes that System.Text.Json
silently ignores, `FUNCTIONS_WORKER_RUNTIME`, and the slot-swap order in Azure. C# is matched with comments and strings masked, not
compiled. Tested on 401 real files (fixtures in `scripts/fixtures/isolated/`).

`public/restore-tools.html` (`/restore`) reads one or more MSBuild files pasted together (`.csproj`, `Directory.Build.props`,
`Directory.Packages.props`), orders them as MSBuild imports them, and follows properties as far as NuGet needs: the last assignment
wins, `$(Name)` self-references expand, and a `Condition` is shown rather than evaluated. It reports NuGet audit turned off,
`NuGetAuditMode` direct (explicit, or by default before net10.0), a raised `NuGetAuditLevel`, audit codes hidden by `NoWarn`,
`NuGetAuditSuppress` entries, `TreatWarningsAsErrors` without the audit codes excepted, the conditional audit-pipeline pattern, lock
files and locked mode, floating and unbounded versions, and Central Package Management errors (NU1008, NU1010, NU1011,
VersionOverride) before restore hits them. Rules from NuGet's docs source; tested on 398 real files (fixtures in
`scripts/fixtures/restore/`).

`public/lockfile-tools.html` (`/lockfile`) reads a `package-lock.json` (v2 or v3; pasted or chosen as a file) and, optionally, the
`package.json` beside it, and shows what npm 12 does at install time. Each package with `hasInstallScript` is allowed, denied or
blocked by the root `allowScripts` policy, using npm's own matcher ported from arborist's `script-allowed.js`: the name and version
come from the registry URL, entries are bare names or exact versions joined by `||`, ranges, dist-tags and aliases are ignored, a
deny wins, and bundled dependencies never run. It also reports git dependencies (`allow-git` now defaults to `none`), tarballs off the
registry's host (`allow-remote`), plain-HTTP downloads, missing or sha1-only integrity, several registries, and stale or
name-only entries. Tested on 282 real lockfiles and 131 `allowScripts` policies from GitHub (fixtures in `scripts/fixtures/lockfile/`).

`public/sshd-tools.html` (`/sshd`) reads an `sshd_config` (or `sshd -T` output) the way OpenSSH's parser does: case-insensitive
keywords, the first value wins, a `Match` block runs to the next `Match` or the end of the file, and global-only keywords inside one
stop sshd starting. It shows the authentication settings that apply (with defaults and per-`Match` overrides) and reports password
logins still possible (including keyboard-interactive through PAM, and the CVE-2026-123158 configuration when PAM is off), ignored
repeats, settings an earlier `Include` can override, unknown and deprecated keywords, unsupported or non-default ciphers, MACs and
key exchanges, removed DSA, and missing post-quantum key exchange. Keyword table from openssh-portable's `servconf.h`; defaults and
algorithm lists from sshd_config(5) for OpenSSH 10.6; tested on real files from GitHub (fixtures in `scripts/fixtures/sshd/`).

`public/tsconfig-tools.html` (`/tsconfig`) reads a `tsconfig.json` (comments allowed) and shows the strict settings that apply,
counting TypeScript 6's new default (`strict` on) or TypeScript 5's (off), chosen on the page, and Angular's (`strictTemplates` on,
`strictInjectionParameters` off). Findings: `strict` off or its family turned off one by one, `strictTemplates: false` (basic mode),
single template flags relaxed, what `ng new` (strict) sets that the file does not, `fullTemplateTypeCheck`, and every tsconfig option
TypeScript 6 deprecates (`target es5`, `downlevelIteration`, `moduleResolution node`/`classic`, AMD/UMD/SystemJS/none modules,
`baseUrl`, `esModuleInterop`/`allowSyntheticDefaultImports` false, `alwaysStrict` false, `outFile`), with `ignoreDeprecations`. Tested on
137 real Angular configs from GitHub; adisreyaj/flagsy's and bluehalo/ngx-leaflet-markercluster's (MIT) are fixtures.

`public/openapi-tools.html` (`/openapi`) reads an OpenAPI 3 or Swagger 2.0 document (JSON, or YAML with the Actions checker's
parser) and lists each operation with the name API Management's import gives it (operationId normalized, or generated from method
and path, with -1 suffixes for clashes). Findings from Microsoft Learn's API import restrictions: versions it does not list (OpenAPI
3.2, ASP.NET Core 11's default), 3.1 as import-only, security definitions it ignores, operations without operationId (a re-import
deletes unmatched operations), servers (first HTTPS wins, templates, per-path), cookie and formData parameters, query serialization,
URL template name clashes, request bodies on GET/HEAD/OPTIONS, recursive schemas, external and dangling `$ref`s, unsupported fields,
custom extensions and the 4 MB inline limit. Tested on 200 real documents from GitHub; microsoft/SimpleL7Proxy's and
bkawk/typescript-express-tsoa's (MIT) are fixtures.

`public/nuget-tools.html` (`/nuget`) reads a `nuget.config` with the API Management checker's XML parser and lists each package
source (public, private, local folder; disabled), the patterns mapped to it and how it signs in. Findings from NuGet's own docs:
several remote feeds with no package source mapping (a Risk when nuget.org is one of them: dependency confusion), plain HTTP and
`disableTLSCertificateValidation`, passwords in clear text (never shown), `$VAR` values NuGet does not expand, encrypted passwords and
API keys that only work for one user, mapping keys that match no source, invalid patterns, patterns shared between sources, and
`signatureValidationMode` without trusted signers. Tested on 415 real files from GitHub; dotnet/systemweb-adapters' and
dotnet/interactive-window's (MIT) are fixtures.

`public/dependabot-tools.html` (`/dependabot`) reads a `.github/dependabot.yml` with the Actions checker's YAML parser and lists each
update entry (schedule, pull request limit, cooldown, registries, target branch). Findings from GitHub's Dependabot options reference:
registry credentials not given as `${{secrets.NAME}}` (never shown), `insecure-external-code-execution` (a Risk when the entry uses
registries), ignore rules with only a name (they stop security updates too; `"*"` is a Risk), entries limited to security updates,
target branches that security updates ignore, cooldown details, schema mistakes Dependabot rejects, and no `github-actions` entry. Tested on
147 real files from GitHub; dotnet/aspnetcore's and dotnet/extensions' (MIT) are fixtures.

`public/ngversion-tools.html` (`/ngversion`) reads `ng version` output in either layout (the CLI 20+ box table, or the older
"Angular: x" with "..." lines). It checks what Angular itself checks: Node.js by the CLI's own rule (ported from angular-cli's
`bin/version.js`: supported, runs with a warning, or refused), TypeScript by the compiler's range (`typescript_support.ts`), RxJS by
the peer range, framework packages that must equal `@angular/core` exactly, and tooling from another major. Per-minor ranges for 18.0 to
22.2 come from the npm packages, because angular.dev's table had no 22.1/22.2 rows. Support dates and the latest release come from the
radar. Tested on 60 real outputs from Angular issues and on a real CLI 22.2.4 run in a throwaway project (the fixture).

`public/runtime-tools.html` (`/runtimes`) reads `dotnet --list-runtimes`, `--list-sdks` or `--info` (paths optional, as people trim
them). Per runtime and version line it shows the patch apps use (the highest installed, per Learn's version selection), the radar's
latest patch and the support date (`ProjectTools.support`). Findings: a major out of support or ending soon; a version line behind the
radar's latest patch (the .NET support policy needs the latest patch "to qualify for support"); older patches nothing uses; prereleases;
SDK majors. Tested on this machine's real `dotnet --info` (fixture) and 42 real outputs from dotnet/runtime and dotnet/sdk issues.

`public/agent-tools.html` (`/agent`) reads a Claude Code `settings.json` (any scope) or a VS Code `settings.json` and lists every rule that
lets the coding agent act without asking, with what it really covers. A Bash or terminal rule is judged by its program: one that runs other
programs (`python *`, `npx *`, `xargs *`) is as wide as allowing every command, then network, destructive and subcommand programs. It also
covers bypass/auto modes, WebFetch, MCP globs that approve nothing, `enableAllProjectMcpServers`, hooks, secrets in `env` (redact-tools.js,
never shown), VS Code's global auto-approve, its renamed key, regex rules probed with commands no one means to approve, and URL approvals.
Sources: Claude Code's permissions and settings pages and VS Code's approvals page. Tested on 119 real settings files from GitHub; three MIT
ones are kept in `scripts/fixtures/agent/`.

`public/servicebus-tools.html` (`/servicebus`) reads Service Bus queues, topics and subscriptions as `az servicebus ... show`/`list`
prints them, as REST/ARM returns them, or as an ARM template declares them (keys in any case, comments allowed). Per entity: lock,
max deliveries, time to live and whether expiry dead-letters or drops, dead letters waiting (with the `$deadletterqueue` path),
forwarding and status. Findings come from Learn's locks, dead-letter, expiration, duplicate detection, autoforwarding, sessions and
suspend pages, and cover pasted entities together (a disabled or self-deleting forwarding target, more than four hops, loops, a topic
TTL shorter than its subscription's). Durations are ISO 8601 only. Tested on real Azure responses recorded by the Azure CLI's own
tests (MIT), kept in `scripts/fixtures/servicebus/`.

`public/ngjson-tools.html` (`/ngjson`) checks an `angular.json`: each application's build target is merged as `ng build` runs
it (options, then each configuration `defaultConfiguration` names, spread over them as Angular's architect does). With no
`defaultConfiguration`, a plain `ng build` applies no configuration at all: that is a Check, and production is then checked as
`ng build -c production` builds it. Then checked against angular.dev's workspace configuration, build,
build-system migration and security pages: optimization or AOT off, linked source maps (hidden ones are a Note,
`sourcesContent: false` is fine), missing or initial-less budgets, `allowedCommonJsDependencies`, the deprecated `browser`
builder and old SSR targets, `autoCsp` with SSR (unsupported), and the `@angular/build` server-manifest advisory for
`outputMode: "server"`. Tested on a real MIT workspace kept in `scripts/fixtures/ngjson/`.

`public/tooldefs-tools.html` (`/tooldefs`) reads an MCP server's `tools/list` result (the response, its `result` or the
`tools` array) the way the model will: every name, title, description and schema string is checked for instructions aimed at
the model (ignore other instructions, keep something from the user: Risk; `<IMPORTANT>` blocks, conversation references,
send-to-URL, credentials files, encoded runs: Check), invisible and tag characters (via `hidden-tools.js`, with the hidden
text decoded), and the MCP 2026-07-28 rules: tool names, `inputSchema`, `x-mcp-header` validity and sensitive parameters, and
annotations (defaults; a read-only or non-destructive claim on a tool named delete/remove/…). An earlier approved list is
compared tool by tool. Tested against 51 real tool definitions from github/github-mcp-server (no false alarms), kept in
`scripts/fixtures/tooldefs/`.

`public/audit-tools.html` (`/audit`) turns `dotnet list package --vulnerable` output (JSON or the console table), NU1901–NU1904
warnings from a restore or build log, or `npm audit --json` (report version 2) into one entry per vulnerable package: worst
severity first, direct or transitive, where it is used, each GHSA advisory, and the next step from Learn's "Auditing package
dependencies" (`dotnet package update --vulnerable`, `dotnet nuget why`, transitive pinning, `NuGetAuditSuppress` as a last
resort) or npm's `npm audit` page (`fix`, `--force` for SemVer-major). Advisories named in `news.json` or `archive.json` are
marked. The tests run on real output kept in `scripts/fixtures/audit/`.

`public/angular-tools.html` (`/angular`) scans pasted Angular code or templates, line by line with comments skipped, for
what angular.dev's security guide says steps around Angular's XSS protection: `bypassSecurityTrust…` (a Note for a fixed
literal, a Risk otherwise; resource URLs are never sanitizable), HTML written through the DOM or `Renderer2.setProperty`,
`sanitize(SecurityContext.NONE)`, `[innerHTML]` through a safe/trust pipe, templates built from strings, runtime
compilation and `withNoXsrfProtection()`.

`public/docker-tools.html` (`/docker`) reads a Dockerfile (continuations, heredocs, the escape directive) into its stages
and the final image's user, ports and command. Findings from Docker's best practices and build checks: unpinned base
images, running as root (inherited USER and ENV followed through stage aliases), secrets in ARG/ENV or copied credential
files, `apt-get update` split from install, piped install scripts, shell-form CMD/ENTRYPOINT, repeated CMDs, duplicate
stage names; for .NET 8+ images the port 8080 change and the built-in `app` user; and .NET or Node image versions against
the radar through `ProjectTools.support`.

`public/mcp-tools.html` (`/mcp`) reads an MCP config (VS Code's `servers` in `mcp.json` or settings, or any `mcpServers`
file such as Claude Code's `.mcp.json` and `claude_desktop_config.json`; comments allowed via the shared `jsonc.js`) and
shows each server's exact command or URL and the names of what it is given. Findings from the MCP spec's security best
practices (2026-07-28) and the VS Code and Claude Code docs: secrets written into env, headers or URLs instead of
references, packages fetched by npx/uvx/dlx without a version, sudo, `rm -rf`, shell wrappers and download-and-run,
Docker `--privileged`, socket and home mounts, plain-HTTP remotes, the deprecated SSE transport, SSH-key and whole-disk
paths, and VS Code's sandbox auto-approval.

`public/appsettings-tools.html` (`/appsettings`) flattens an ASP.NET Core `appsettings.json` by the rules of .NET's
`JsonConfigurationFileParser` (comments and trailing commas allowed, case-insensitive keys, exact number text, an empty
array read as "" and an empty object or `null` as null) and writes the settings with `__` names as App Service Advanced
edit JSON, Bicep `appSettings`, bash or PowerShell. Findings: names App Service refuses, periods that Linux replaces,
keys that already contain `__`, duplicate keys .NET refuses at startup, secrets (via `redact-tools.js`), arrays and
connection strings.

`public/cvss-tools.html` (`/cvss`) scores a CVSS 3.1 or 3.0 vector with FIRST's formulas (base, temporal
and, if you add them, environmental metrics), explains each metric and says how reachable the flaw is.
CVSS 4.0 vectors are refused by name, not yet scored.

    npm run dev      # local preview
    npm run check    # content validators and test-*.mjs, except the network verifier suite
    node scripts/test-verify.mjs  # loopback verifier regression suite (needs network permission)
    npm run links    # do published URLs resolve, and do story dates match their pages? not a deploy gate
    npm run deploy   # Cloudflare Pages
    npm run verify   # confirm what is actually live matches local

## Live

- https://mb.taveslabs.com (primary)
- https://morning-brief-25w.pages.dev (Pages default — note the `-25w`; plain
  `morning-brief.pages.dev` is an unrelated site)

Cloudflare Pages project `morning-brief`, direct upload, no git integration.

## Daily prompts

- [prompts/morning.md](prompts/morning.md) — refresh the news, deploy.
- [prompts/night.md](prompts/night.md) — build 1–2 improvements, or review every fifth run; deploy.

Both prompts append to [devlog.md](devlog.md) and maintain [todo.md](todo.md).

They are agent-neutral: Claude Code, ChatGPT/Codex and GitHub Copilot can all run them.
Project context lives in [AGENTS.md](AGENTS.md) (`CLAUDE.md` and
`.github/copilot-instructions.md` just point at it), including a capability table saying
what each run needs and what to do when a tool is missing. Deploying uses an existing
Wrangler login, or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for token-based access.

## License

MIT, see [LICENSE](LICENSE). Most files under `scripts/fixtures/` are copied from other projects to test the tools against real input. They are not
covered by the MIT license and keep their original licenses (mostly MIT; OpenSSH's `sshd_config` is BSD; Microsoft's model
retirement page is CC BY 4.0). Each folder's `SOURCES.md` says which files were copied, from where and under which license;
files it describes as made for this site are MIT. Linked articles, advisories and documentation belong to their publishers.
