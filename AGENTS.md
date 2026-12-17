# Morning Brief — project context

A static site of news for one developer's stack, read before work. Owner browses it each
morning on desktop and phone.

Interests, in the site's own category order: **IT security**, **.NET**, **Angular**,
**Azure**, **AI**.

Two of those are deliberately scoped, because unscoped they would swamp the rest:

- **Azure** — API Management, Service Bus, Functions, Front Door, and security for those.
  Not Azure at large.
- **AI** — enterprise AI, AI coding, RAG, MCP, Azure AI Foundry, Copilot Studio. Not
  model-release hype.

Stories are filed by subject, not vendor: a Foundry release is `ai`, an APIM retirement is
`azure`, an APIM auth bypass is `security`. `prompts/morning.md` holds the full scope rules
— keep the two in step if the owner's interests change, and `public/about.html`, which explains them to readers.

Live at **https://mb.taveslabs.com** (also https://morning-brief-25w.pages.dev).
Cloudflare Pages project `morning-brief`, direct upload via wrangler, no git integration —
`npm run deploy` is the only way changes reach production.

It started as one page and is **expected to grow** — nightly runs add features and pages.
The home page is the news; anything else useful to a developer who is already here is
fair game, as long as it stays static.

## Shape

    public/index.html     home page — news
    public/releases.html  release radar — end-of-support dates, and the "my stack" picker
    public/json-tools.html browser-only JSON formatter, minifier and validator
    public/json-tools.js  preserves exact JSON token values while formatting and converting bounded JSON Lines/array records
    public/pointer-tools.html JSON Pointer lookup and child browsing for local payloads
    public/pointer-tools.js RFC 6901 evaluation over exact JSON tokens, with duplicate-target rejection
    public/uuid-tools.html local UUID/GUID inspector and secure v4 generator
    public/uuid-tools.js  UUID normalization, variant/version and v1/v6/v7 UTC timestamps
    public/jwt-tools.html browser-only JWT decoder — header, claims, expiry; never verifies
    public/jwt-tools.js   base64url/JWT decoding, time-claim arithmetic, claim meanings
    public/tools.html    hub for the browser-only developer tools, in three topic groups with search across all
    public/retry-tools.html retry time-budget calculator: fixed/exponential delay, cap and full-jitter bounds
    public/retry-tools.js bounded retry arithmetic; all-timeout completion versus the caller's budget
    public/time-tools.html timestamp converter with explicit units and UTC offsets
    public/time-tools.js exact millisecond conversion, elapsed-time comparison and strict date validation
    public/url-tools.html browser-only URL inspector, including ordered duplicate parameters
    public/cron-tools.html Azure Functions timer (NCRONTAB) explainer and next runs, UTC and local
    public/cron-tools.js  NCRONTAB rules as read from the NCrontab source: 6 fields, AND day matching
    public/hash-tools.html SHA-256 checker for local text/files and expected checksums
    public/hash-tools.js  Web Crypto hashing and bounded sha256sum manifest batches; exact bytes, missing/unlisted files and cancellation
    public/sas-tools.html explains an Azure Storage SAS or Service Bus token: grants, scope, expiry, revocation
    public/header-tools.html pasted response headers checked against OWASP and MDN; nothing fetched
    public/header-tools.js separates pasted response blocks, checks HSTS/CSP/framing/cookies/CORS/leaks, hides secret values
    public/cert-tools.html pasted PEM certificate or chain decoded locally; private keys refused
    public/cert-tools.js  strict DER reader for X.509: names, dates, SANs, keys, extensions, BR 6.3.2 limits
    public/type-tools.html JSON sample → System.Text.Json classes and TypeScript interfaces, locally
    public/type-tools.js  type inference from one sample: numbers from source text, merged array elements
    public/version-tools.html npm and NuGet version ranges explained, with a pasted version list tested
    public/version-tools.js node-semver 7.8.4 and NuGet.Versioning (.NET 10 SDK) range rules, no floating versions
    public/sql-tools.html SQL Server connection string explained: settings, refusals, password/encryption findings
    public/sql-tools.js   Microsoft.Data.SqlClient 7.1.1's parser, keyword map and checks, ported; never shows a password
    public/hidden-tools.html invisible characters in pasted text: Trojan Source bidi, zero-width, tag smuggling, look-alikes
    public/hidden-tools.js scanner by code point (the file contains none of what it hunts; its test checks that)
    public/redact-tools.html paste a log, config or HTTP trace; get a copy with keys, tokens and passwords replaced
    public/redact-tools.js formats that are always secret, plus values a name or position marks; fakes in tests are assembled from pieces
    public/apim-tools.html API Management policy or fragment: run order per section, what base inherits by scope, Learn-sourced findings
    public/sdk-tools.html global.json + dotnet --list-sdks → the SDK dotnet picks, each rollForward policy's pick, radar date
    public/aspnet-tools.html ASP.NET Core Program.cs: dev-only pages in production, middleware order, CORS, JWT validation, forwarded headers
    public/aspnet-tools.js environment if/else blocks followed; comments and strings masked; real files in scripts/fixtures/aspnet/
    public/ngssr-tools.html Angular SSR: allowedHosts (engine + angular.json, "*"), trustProxyHeaders, transfer cache options, maxResponseBodySize, CommonEngine, CVE-2026-27739
    public/ngssr-tools.js angular.dev security/SSR guides and @angular/ssr's engine source; TS read with comments stripped; real files in scripts/fixtures/ngssr/
    public/mcpauth-tools.html MCP OAuth discovery: 401 challenge, protected resource metadata, authorization server metadata; discovery URL order
    public/mcpauth-tools.js MCP 2026-07-28 authorization pages and RFC 9728 §3.3; nothing fetched; live documents from three services in scripts/fixtures/mcpauth/
    public/funcsec-tools.html Function App / App Service settings (ARM template, az show, config show, app settings list): HTTPS, TLS, FTP, basic auth, CORS, admin, secrets
    public/funcsec-tools.js Learn's Functions security concepts and App Service TLS/FTP/basic-auth pages; secret values never shown; real templates in scripts/fixtures/funcsec/
    public/pip-tools.html pip requirements.txt: extra indexes (dependency confusion), HTTP/trusted hosts, URL credentials, hash-checking mode, weak hashes, pins, VCS refs
    public/pip-tools.js pip docs (secure/repeatable installs, requirements format, VCS); line handling follows pip's req_file.py; checked against pip's own parser
    public/cors-tools.html CORS: a request plus pasted OPTIONS and real responses → preflight reasons, the request sent, the failing header, curl and an ASP.NET Core policy
    public/cors-tools.js the Fetch standard's safelist, preflight and CORS check, agreed with Chromium on random requests; response blocks via HeaderTools.parse (loaded, not copied)
    public/regex-tools.html ReDoS: attacks built per unbounded repeat, timed at growing lengths in regex-worker.js, stopped when they hang; JS or .NET syntax; matches and groups
    public/regex-tools.js pattern parser, attack builder and growth classifier; regex-worker.js times them off the page thread (same ?v= as the page); checked on known patterns and in .NET 10
    public/storage-tools.html Azure Storage account settings (ARM template, resource, az show/list): anonymous access and containers, HTTPS, TLS, Shared Key, SAS policy, cross-tenant replication, network, soft delete
    public/storage-tools.js Learn's Blob security recommendations and the anonymous access, Shared Key, TLS, secure transfer and SAS expiration pages; expressions not judged; real templates in scripts/fixtures/storage/
    public/ngdep-tools.html Angular deprecated APIs: imports of deprecated exports, *ngIf/*ngFor/ngSwitch, legacy animations, ngModel with formControl, distinctive deprecated members
    public/ngdep-tools.js reads ng-deprecations.js (generated from Angular's published typings by scripts/ng-deprecations.cjs; rerun per Angular release)
    public/schema-tools.html Azure OpenAI structured outputs: JSON Schema subset (root object, all required, additionalProperties false, unsupported keywords, $ref, 5 levels, 100 properties), request shapes
    public/schema-tools.js Learn's structured outputs limitations; Learn's own examples must pass (scripts/fixtures/schema/learn-examples.json)
    public/saml-tools.html SAML decoder: SAMLResponse/AuthnRequest from POST body, Redirect URL (DEFLATE) or XML; issuer, subject, audience, validity, claims, signatures, certificates
    public/saml-tools.js OWASP SAML and XXE cheat sheets, Learn's SAML protocol and signing options; XML via ApimPolicy.parse, certificates via CertTools.read; decodes, never verifies; fixtures in scripts/fixtures/saml/
    public/pipelines-tools.html Azure Pipelines YAML: hosted images retired or being removed, secrets in the YAML or in $(…) script macros, untrusted macros, logging commands, persistCredentials, addSpnToEnvironment
    public/pipelines-tools.js Learn's hosted agents and deprecation schedule, pipeline secrets and inputs pages; YAML via ActionsWorkflow.parse (actions-tools.js); real files in scripts/fixtures/pipelines/
    public/webconfig-tools.html web.config (ASP.NET on .NET Framework, ASP.NET Core Module, IIS): debug, errors, trace, machineKey, ViewState MAC, cookies, environment, stdout, secrets
    public/webconfig-tools.js OWASP .NET/headers/session cheat sheets, Microsoft's machine-key advisory, Learn IIS/ANCM pages; XML via ApimPolicy.parse; .NET Framework dates from the radar; real files in scripts/fixtures/webconfig/
    public/entra-tools.html Entra app registrations (manifest in either format, az ad app show/list, Graph): redirect URIs, implicit grant, public client, credentials, identifier URIs, Graph permissions
    public/entra-tools.js Learn's app registration security practices and redirect URI rules; names permissions from graph-permissions.js; real manifests in scripts/fixtures/entra/
    public/graph-permissions.js every Microsoft Graph permission ID → name; generated by scripts/graph-permissions.mjs (IDs never change; rerun when a new one shows unnamed)
    public/aoai-tools.html Azure OpenAI accounts and deployments (Bicep, ARM, Terraform, az): retirement by upgrade option and deployment type, keys, subdomain, network
    public/aoai-tools.js reads models.json (Learn's retirement schedule, copied each morning by scripts/models.mjs); real files in scripts/fixtures/aoai/
    public/node-tools.html Node.js pins (.nvmrc, package.json, Dockerfile, setup-node, Azure Pipelines, App Service) vs the radar's Node lines: EOL, behind the newest patch, floating
    public/node-tools.js reads releases.json at run time (no versions hard-coded); ranges via version-tools.js; real files in scripts/fixtures/node/
    public/isolated-tools.html Azure Functions in-process → isolated worker: project SDK/packages, Program.cs, signatures, bindings, HTTP, serialization, settings
    public/isolated-tools.js Learn's migration guide and package table; C# read with comments and strings masked; real files in scripts/fixtures/isolated/
    public/restore-tools.html .csproj / Directory.Build.props / Directory.Packages.props: NuGetAudit (mode, level, NoWarn, suppressions), lock files, floating versions, CPM errors
    public/restore-tools.js several pasted files ordered as MSBuild imports them; XML via ApimPolicy.parse (loaded, not copied); real files in scripts/fixtures/restore/
    public/lockfile-tools.html package-lock.json (+ package.json) for npm 12: install scripts vs allowScripts, allow-git/allow-remote, HTTP, integrity
    public/lockfile-tools.js npm's allowScripts matcher (arborist script-allowed.js) ported; identity from the registry URL; real files in scripts/fixtures/lockfile/
    public/sshd-tools.html sshd_config / sshd -T: passwords that still get in, first-value-wins repeats, Match/Include, fatal lines, algorithms
    public/sshd-tools.js keyword table from openssh-portable servconf.h; sshd_config(5) defaults and algorithm lists (10.6); real files in scripts/fixtures/sshd/
    public/tsconfig-tools.html tsconfig.json for Angular: effective strictness with TypeScript 6's defaults, ng new's strict options, TS 6 deprecations
    public/tsconfig-tools.js JSONC via jsonc.js; TypeScript 6 or 5 chosen on the page; real Angular configs in scripts/fixtures/tsconfig/
    public/openapi-tools.html OpenAPI/Swagger document as API Management imports it (Learn's import restrictions): names, ignored security, versions, fields
    public/openapi-tools.js JSON.parse or YAML via ActionsWorkflow.parse (loaded, not copied); operationId normalization; real files in scripts/fixtures/openapi/
    public/nuget-tools.html nuget.config sources, credentials and package source mapping, with NuGet's own docs: dependency confusion, HTTP, clear-text passwords
    public/nuget-tools.js XML via ApimPolicy.parse (apim-tools.js, loaded, not copied); real dotnet/* configs in scripts/fixtures/nuget/
    public/dependabot-tools.html .github/dependabot.yml per entry, with GitHub Docs' options reference: credentials, code execution, ignores, limits
    public/dependabot-tools.js YAML via ActionsWorkflow.parse (actions-tools.js, loaded, not copied); real dotnet/* configs in scripts/fixtures/dependabot/
    public/ngversion-tools.html ng version (both layouts): Angular's own Node.js (CLI), TypeScript (compiler) and peer checks, support and latest from the radar
    public/ngversion-tools.js CLI Node rule ported from angular-cli bin/version.js; per-minor ranges from npm (18.0-22.2); VersionTools for ranges
    public/runtime-tools.html dotnet --list-runtimes/--list-sdks/--info: support dates, highest patch vs the radar's latest, unused older patches
    public/runtime-tools.js line parser (paths optional); ProjectTools.support for dates; the radar's .NET version is the latest patch
    public/agent-tools.html Claude Code / VS Code settings.json: what the coding agent may run without asking, per the vendors' docs
    public/agent-tools.js Bash/terminal rules judged by their program (runs anything, network, destructive, subcommands); secrets via redact-tools.js
    public/servicebus-tools.html Service Bus queues/topics/subscriptions (az, REST/ARM, templates): lock, deliveries, expiry, dead letters, forwarding
    public/servicebus-tools.js Learn's lock/DLQ/expiry/dedupe/forwarding/status rules; ISO 8601 durations; real az recordings in scripts/fixtures/servicebus/
    public/ngjson-tools.html angular.json: production build as ng build runs it, checked against angular.dev (maps, optimization, budgets, builder, autoCsp)
    public/ngjson-tools.js effective(options + configuration) as Angular's architect merges them; jsonc.js for comments
    public/tooldefs-tools.html MCP tools/list result read as the model reads it: poisoning signals, spec rules, changes since approval
    public/tooldefs-tools.js string walk over tools and schemas; HiddenChars for invisible text; annotation defaults from the spec schema
    public/audit-tools.html dotnet list package --vulnerable, NU190x warnings or npm audit --json → per-package report with next steps
    public/audit-tools.js parsers for the four formats (real samples in scripts/fixtures/audit/); advisories matched to the brief by GHSA id
    public/hostjson-tools.html Azure Functions host.json by hosting plan: timeout, bundle support state, 1.x leftovers, override names
    public/hostjson-tools.js Learn's host.json, bundle and timeout-per-plan rules; NuGet bundle ranges; AppSettings.flatten for overrides
    public/sdk-tools.js   Learn's roll-forward table (feature bands, SemVer prereleases); jsonc.js, ProjectTools.support
    public/angular-tools.html Angular code/templates scanned for what steps around its XSS protection (angular.dev security guide)
    public/angular-tools.js line-by-line patterns, comments masked; fixed-literal trust calls are a Note, others a Risk
    public/docker-tools.html Dockerfile: stages, final user/ports/command, Docker best-practice and build-check findings
    public/docker-tools.js parser (continuations, heredocs, escape directive); .NET/Node image dates via ProjectTools.support
    public/mcp-tools.html MCP configs (VS Code servers, mcpServers files): each server's command or URL, spec-sourced findings
    public/mcp-tools.js   package pins, sudo/shell/rm -rf, Docker flags, plain http, SSE; secrets via redact-tools.js
    public/jsonc.js       JSON with comments and trailing commas made strict; shared by appsettings, mcp and sdk tools
    public/appsettings-tools.html appsettings.json flattened as .NET reads it: __ names, App Service/Bicep/bash/PowerShell output, findings
    public/appsettings-tools.js JsonConfigurationFileParser rules (comments, trailing commas, case-insensitive duplicates); secrets via redact-tools.js
    public/actions-tools.html GitHub Actions workflow YAML: triggers, token per job, actions and their pins, GitHub Docs findings
    public/actions-tools.js YAML subset parser (anchors/aliases, no merge keys) and checks; secrets via redact-tools.js
    public/waf-tools.html Front Door WAF policy JSON: custom rules in words and evaluation order, managed sets, Learn findings
    public/waf-tools.js   accepts ARM templates, resources, az/REST output or bare rules; case-insensitive keys
    public/apim-tools.js  tolerant policy parser (unescaped @(...) C# expressions), rules with their Learn page; secrets via redact-tools.js
    public/cvss-tools.html CVSS 3.1/3.0 vector explained: base, temporal and environmental scores, each metric in words
    public/cvss-tools.js  FIRST's weights and formulas for both versions (they differ in rounding); 4.0 and 2.0 refused by name
    public/project-tools.html pasted .csproj/package.json/global.json/Bicep checked against releases.json
    public/project-tools.js recognises TFMs, retired packages, Angular majors, Front Door classic; dates from the radar
    public/sas-tools.js   per-kind permission tables from Microsoft Learn; reads tokens, never verifies them
    public/cidr-tools.html IPv4 CIDR boundaries, masks, counts and address membership
    public/cidr-tools.js  unsigned IPv4 arithmetic, subnet splits (256-row preview), single covering prefix and minimal exact CIDR list
    public/base64-tools.html local UTF-8 Base64/Base64url text encoder and decoder
    public/base64-tools.js strict alphabet, padding and Unicode handling
    public/diff-tools.html local line comparison for snippets, with additions/removals and line numbers
    public/diff-tools.js  bounded line matching and explicit final-newline differences
    public/url-tools.js  HTTP(S) parsing and one-pass percent decoding, without fetching
    public/style.css      shared styles for all pages
    public/stack.js       shared "my stack" matcher, portable selection backups (localStorage, no network)
    public/saved.js       saved-story snapshots and backup/import
    public/read-history.js read-mark backups: URL-only preview and bounded merge; keeps existing marks
    public/deadlines.js   shared support-deadline arithmetic
    public/release-filters.js radar date/stack intersections, using the badge matcher
    public/release-groups.js radar technology or chronological deadline sections
    public/release-timeline.js radar Timeline view layout: bars from today to end of support, UTC days
    public/ics.js         builds radar deadline and Coming up .ics downloads (RFC 5545), in the browser
    public/radar-seen.js  radar rows whose version or end date moved since this browser's last visit
    public/patches.html   patch list: every CVE in the brief, local statuses, and comparison with CVE IDs in pasted reports
    public/patches.js     CVE extraction/search, exploited-first order (a story's optional `exploited`
                          list, or a kev.json entry; soonest KEV due date first), per-CVE status, validated local story snapshots, and an
                          all-or-nothing backup/restore for moving marks between browsers. Snapshots retain validated KEV
                          metadata; current listings/corrections win, and cached fallback dates are labelled as saved data.
    public/patch-tuesday.js next/previous Patch Tuesday (2nd Tuesday, 10:00 Pacific) for the patch list,
                          and which radar rows lose support that day
    public/freshness.js   decides when the news page warns that the daily refresh has stopped (30h)
    public/theme.js       shared theme preference and toggle; hidden ↑↑↓↓←→←→ "terminal" theme (palette in style.css)
    public/story-groups.js groups the news feed into category sections, keeping feed order
    public/story-tools.js  "Check yours" on a news card: the one hub tool a headline calls for (title rules, first match; most match none)
    public/brief-copy.js  markdown notes (visible stories, CVEs, the week, the hardening task list) with the escaping they share, and the news view's link format
    public/archive.html   stories retired from the front page, with filters, stack badges and Save
    public/archive-weeks.js Monday-start UTC week grouping (published or retired), archive filters and their share-link format
    public/archive.json   archive content; the morning run moves retirees in and prunes
    public/news.json      home page content, rewritten by the morning run
    public/feed.xml       Atom feed rendered from news.json by scripts/feed.mjs; check.mjs fails if stale
    public/kev.json       CISA KEV entries (added, due, ransomware) for CVEs the stories name; scripts/kev.mjs writes it
    public/models.json    Azure OpenAI table of Learn's model retirement schedule; scripts/models.mjs writes it, aoai-tools and Coming up read it
    public/feed-<category>.xml one Atom feed per category (security, dotnet, angular, azure, ai), same script and gate
    public/releases.json  radar content: per row a support-date source `url` and an optional migration `guide`
    public/stack.json     catalog of technologies that can be ticked as "mine"
    public/changelog.html what changed and which model changed it
    public/changelog.json short public history; the long one is devlog.md
    public/changelog-seen.js marks changelog entries new since this browser's last visit
    public/tips.html      "One thing a day": every tip, newest first; linked from under the news
    public/tips.js        renders one tip card with a Copy code button (DOM methods only), and tips.html's literal search/category filter
    public/tips.json      tips content; the morning run appends one a day
    public/events.html    "Coming up": conferences and launches, Azure OpenAI retirements (models.json, next 30 days) and the next Patch Tuesday; linked from under the news
    public/events.js      upcoming list (past events hidden, Patch Tuesday computed, model retirements grouped by day) and its cards; index, events, week and search
    public/events.json    dated events; the morning run adds them as they are announced
    public/search.html    search everything: tools (read from tools.html's cards), reference page sections (dotnet-upgrade .change[id],
                          about h2[id], read from the pages), news, archive, CVEs, radar,
                          hardening, tips, events, changelog; ?q= links; linked from the news footer and no-match hint
    public/site-search.js builds the index from each file (events as the Coming up page lists them) and matches literal words; results link only to https or own pages
    public/item-links.js shared stable anchors for search results and radar/checklist/tip/event items; reveals targets after loading
    public/opensearch.xml lets a browser add the site as a search engine (type from _headers; verify-live checks it)
    public/week.html      "This week": the last 7 days (news + archive), exploited CVEs, deadlines, dates; copy as one note
    public/week.js        selects the week using patches.js, deadlines.js and events.js rules; the note is brief-copy.js's
    public/about.html     "How this brief is made": who writes it, story rules, badges, what stays in the browser.
                          Restates prompts/morning.md for readers; change a rule there, change it here. Linked from the news footer
    public/dotnet-upgrade.html "Moving off .NET 8 and 9" (/upgrade): 17 Learn-sourced breaking changes to .NET 10 for a web API.
                          Static (theme.js only); linked from the news footer and the radar
    public/status.html    "Site status": is each content file refreshed on schedule? Linked from the news footer
    public/status.js      one row per content file with its morning.md cadence; late after 30 hours (daily) or 8 days (weekly)
    public/hardening.html hardening checklist: tickable settings per area, ticks kept in this browser
    public/hardening-backup.js validates portable tick backups and merges only current checklist IDs
    public/hardening.json checklist content, each item sourced from an official page; ids are permanent
    public/_headers       Cloudflare Pages cache rules and security headers (a CSP that allows only
                          the site's own files and connections; check.mjs and verify-live guard it)
    public/_redirects     short addresses (/jwt → /jwt-tools, /radar → /releases), 302; every tool
                          page needs one, enforced by check.mjs and tested live by verify-live
    public/manifest.webmanifest makes the site installable ("Add to Home screen"): name, icons,
                          shortcuts. Every page links it and carries two theme-color tags equal to
                          style.css's --bg; check.mjs fails a page that does not. Copy the head of
                          an existing page when you add one. theme.js recolours them on a manual toggle
    public/icon-*.png, public/apple-touch-icon.png the home-screen icons, drawn by
                          `python scripts/icons.py public` (needs Pillow); the PNGs are what ships
    scripts/check.mjs     validates every content file; gates deploy
    scripts/kev.mjs       morning run: fetches CISA's KEV catalog, writes public/kev.json for the brief's CVEs
    scripts/models.mjs    morning run: reads Learn's model retirement schedule, writes public/models.json
    scripts/graph-permissions.mjs  on demand, not daily: reads Learn's Graph permissions reference, writes public/graph-permissions.js
    scripts/test-*.mjs    one per piece of real logic. Every one runs in `npm run check`
                          except test-verify.mjs (needs network); check.mjs fails if a new
                          test is not wired in, so this sentence cannot quietly go stale
    scripts/verify-live.mjs `npm run verify`: proves a deploy landed by comparing the live
                          site, byte for byte, with the local files
    scripts/check-links.mjs `npm run links`: does every published URL resolve (content files,
                          links written into pages, and the pages apim-tools.js, waf-tools.js, actions-tools.js, appsettings-tools.js, mcp-tools.js, docker-tools.js, angular-tools.js, sdk-tools.js, hostjson-tools.js, audit-tools.js, tooldefs-tools.js, ngjson-tools.js, servicebus-tools.js, agent-tools.js, runtime-tools.js, ngversion-tools.js, dependabot-tools.js, nuget-tools.js, openapi-tools.js, tsconfig-tools.js, sshd-tools.js, lockfile-tools.js, restore-tools.js, isolated-tools.js, mcpauth-tools.js, ngssr-tools.js, aspnet-tools.js, funcsec-tools.js, node-tools.js, aoai-tools.js, entra-tools.js, webconfig-tools.js, pipelines-tools.js, saml-tools.js, schema-tools.js, ngdep-tools.js, pip-tools.js and storage-tools.js, regex-tools.js, cors-tools.js build), and does each story's date match
                          the page's? Not a gate (other people's servers); its classifier
                          self-test is
    public/404.html       real 404 page — also what stops Pages serving the home page
                          with a 200 for every unknown URL
    prompts/            the morning and night run prompts
    devlog.md           append-only log of every change
    todo.md             notes from one run to the next

## Non-negotiables

- No framework, no bundler, no build step, no runtime npm dependencies.
- Static files only. If a feature needs a server, it does not go here.
- `npm run check` must pass before any deploy. `npm run deploy` enforces it. It runs both
  the content validator and the matcher test.
- The "affects you" badge must always be explainable: its tooltip names the stack item
  that matched. Never widen matching in a way that cannot be explained to the reader.
- Every run ends in one commit on `main`, after the live site is verified. Reverting a bad
  run is `git revert <sha> && npm run deploy` — git is local only, so the deploy is what
  makes a revert real.
- Light and dark both work: CSS variables, `prefers-color-scheme`, manual toggle.
- Never invent a news story, URL or date. A deadline belongs in `releases.json` as `eol`,
  not smuggled into a story's `published` field.

## Conventions as the site grows

- Every page is reachable from the home page. No orphans. Top-level sections are in the nav
  (six, and full on a phone); developer tools are one level down on the Tools hub,
  `tools.html`. A new tool is added there, not to the nav: newest first inside the group that fits (Review for
  security, Azure and .NET, Everyday formats). `test-tool-search.mjs` checks every card is in exactly one group.
- Shared CSS/JS lives in a file both pages load — extracted the second time it is needed,
  not the first.
- A new content JSON file comes with validation in `scripts/check.mjs`, refresh
  instructions in `prompts/morning.md` and a row in `public/status.js` (its cadence), in the
  same run that adds it. `test-status.mjs` fails on a file without a row.
- Same visual language everywhere: the existing CSS variables, cards, pills, and the
  light/dark handling.

### Shared assets are cache-busted by hand

Every shared `.css` and `.js` file in `public/` is referenced with a `?v=<token>` query on
every page. The `404.html` page uses absolute paths (`/style.css?v=...`) because it is served
at whatever URL was mistyped. This **workaround** was introduced when the custom domain's zone rewrote
`Cache-Control` for `.css` and `.js` to a 4-hour `max-age`, overriding `public/_headers`,
so without it a returning visitor runs yesterday's script against today's HTML. That is not
theoretical — it shipped a broken Export button on 2026-10-25.

**If you change any shared `.css` or `.js` file, bump the token on every page in the same
commit.** Use the date plus a letter, e.g. `20261026a`. `npm run check` finds every page and
asset by itself (it does not keep a list) and fails if the pages disagree or a reference has
no token.

Live GETs on 2026-10-25 now return `no-cache` for all shared assets: the owner fixed the
zone setting. Anything cached under the old 4-hour rule expired within hours, so the tokens
no longer protect any existing visitor. **They are kept as insurance**: the cause was a
dashboard setting outside this repository, and if it is ever switched back, the tokens are
what stops today's HTML running yesterday's script. Removing them is a legitimate
decision for a later run, but make it deliberately, across every page, and knowing that
this is what you are giving up.

### Code reviews

Every fifth night run is a code review instead of a feature. It checks for drift, live
behaviour, escaping, docs that no longer match the code, and things worth deleting.
`prompts/night.md` has the checklist and the one-line counter that decides when one is due.
Review entries in `devlog.md` are headed `code review:` and night-run entries `night run:`.
The counter depends on both, so keep that wording exact.

## Division of labour

- **Morning run** owns content: the JSON files listed in `prompts/morning.md`. No code.
- **Night run** owns code and structure: pages, features, styles, scripts, schemas.
  It may create a content file but does not write the day's content into it.

Both runs append to `devlog.md` and keep `todo.md` current.

## Attribution

Every change records the model that made it, so it stays clear who did what as different
agents take turns on this repo.

- `devlog.md` — each entry is headed `## <UTC timestamp> — <title>` and carries
  `*<model-id> (<tool>)*` on the line below.
- `public/changelog.json` — each entry carries `at` (the same UTC timestamp), `model` and
  `agent`, rendered as chips on `/changelog.html`, and optionally `link`: the page the change
  lives on (a bare file name such as `type-tools.html`), which makes the title a link to it.

**Timestamps are UTC to the second** (`date -u +%Y-%m-%dT%H:%M:%SZ`), never local. Three
agents can run on one night from three machines, and local dates disagree about which day
that was — a run finishing at 21:50 one evening would otherwise sort before one that
finished at 02:00 that same night.

Use the identifier **your own runtime reports for you** (`claude-opus-5`, `gpt-6.1-sol`,
...), not a family name
and not a guess. If your runtime does not expose one, **ask the person
running you**: they picked the model and know its name. `unknown model (<tool>)` is the
last resort, not the first; an invented id is never acceptable.

Entries go at the **end** of `devlog.md` and the **end** of `changelog.json`; the page
reverses them so newest shows first. `npm run check` fails if either file's timestamps
are out of order, so a misplaced entry is caught rather than quietly scrambling history.

`npm run check` fails when `devlog.md` and `changelog.json` have different entry counts,
so the long and short histories cannot drift apart.

## Running this with different agents

These prompts are written to be agent-neutral. Claude Code, ChatGPT/Codex and GitHub
Copilot can all run them, but they do not have the same capabilities, so **start by
checking what you can actually do** and adapt — never fake a step.

### Capability preflight

| Need | Used by | If you do not have it |
|---|---|---|
| Web search | Morning run (the whole job) | **Stop.** Write the reason in `todo.md` and change nothing. Never write a story from memory. |
| Shell / `npm` | Both, for `check` and `verify` | Stop; these gate correctness. |
| Network to the live site | Both, to verify a deploy | Run `npm run check` and commit, but say in `devlog.md` that the live site was not verified. |
| Cloudflare credentials | Both, to deploy | Commit the work, note "not deployed" in `devlog.md` **and** `todo.md`. Do not claim it shipped. |
| A browser | Nice to have | `npm run verify` is the portable substitute and is sufficient. |

### Deploying

`npm run deploy` needs Cloudflare credentials. Interactively that is `npx wrangler login`
once. Non-interactively (a cloud agent, CI) it needs environment variables:

    CLOUDFLARE_API_TOKEN   # scope: Cloudflare Pages — Edit
    CLOUDFLARE_ACCOUNT_ID

If neither is present, **do not try to deploy and do not pretend you did**. Commit, and
record in `devlog.md` and `todo.md` that a deploy is outstanding so the next run or the
owner can push it. An agent whose work ends as a pull request (Copilot's cloud
coding agent) should never deploy: opening the PR is where its job ends. **That depends on
how a run works, not on which agent it is.** Copilot working directly in the owner's checkout,
in editor agent mode with a shell and the Wrangler login, deploys and verifies like any other
run. On 2026-10-25 two Copilot runs read the old, product-named wording in opposite ways. The
one that did not deploy left the live site behind the repository until the owner noticed and
deployed it by hand.

### A run that ends without its commit

On 2026-11-06 a Codex run deployed and verified, then stopped before committing. The next run found 58 changed files. Its
`git add -A` would have folded that work into its own commit, and `git revert` could no longer undo either alone. It checked
`npm run verify` (live equals the tree) and `npm run check`, then committed the work as its own commit first. `prompts/night.md`
now starts with that check. Scratch logs (`*.log`) are git-ignored for the same reason: that run left three at the root.

On 2026-11-09 the next run found 59 changed files with no devlog entry: Codex's run was still working, and committed them minutes
later. Changes nobody has logged yet are not abandoned work. Check modification times and `git log` again, and never commit what
you cannot attribute to a finished run.

### Verifying

`npm run verify` checks the live site from the command line: every page and content file
loads, and the complete live JSON matches local, including its `updated` stamp. This catches
night-time schema changes that deliberately keep the morning freshness stamp. It needs no browser. If you have a browser, use it as well —
it catches layout and console errors that `verify` cannot see.

### Attribution

Use whatever commit trailer your own tool uses, or none. Do not copy another agent's.

### Instruction files

`AGENTS.md` is the only real one. `CLAUDE.md` and `.github/copilot-instructions.md` are
pointers to it so each tool finds it automatically. **Edit this file; never fork content
into the pointers.**
