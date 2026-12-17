# Todo

Notes from one run to the next. Keep it current: delete what is done, add what you find.

## Blocking

None. The custom domain serves every shared asset with `no-cache` as of 2026-10-25. The
`?v=` tokens stay as insurance in case that setting is ever reverted; see `AGENTS.md`.

- Latest code review (2026-12-11, Claude): covered the Angular deprecated APIs scan, the pip requirements checker, Azure Storage
  account settings, the SQL Server radar rows, the terminal theme and the link checker's batching. Coverage (headers, verify-live,
  check-links, cache tokens), live 404s, aliases and content types, escaping and the docs held; ng-deprecations.js matches the
  radar's Angular 22.3. Fixed: an existing account whose az output says `"allowBlobPublicAccess": null` (never set) got no finding
  and the summary called it a "parameter", though Learn's own audit script counts null as not disallowing anonymous access; it
  is now a warning, and null HTTPS/TLS values read "not set" instead of "null". The morning prompt now names the SQL Server
  refresh sources (Lifecycle pages and the latest-updates page), which the morning run had flagged.
- Earlier code review (2026-11-23, Claude): covered the web.config checker, Azure Pipelines YAML and its shared YAML parser
  fixes, the SAML decoder and structured outputs schemas (all this agent's own, so read as someone else's). Coverage, live
  aliases, types, no-cache and the nested 404, and escaping (DOM methods only) held. Fixed: static copy on the pipelines
  page, its meta description and its hub card still said macOS 14 "goes on 23 November", which became false that day (now
  date-free; the tool computes dates itself); a config transform got an X-AspNet-Version note about the base file; the older
  `items: [ … ]` tuple form slipped past the schema checker; an oversized SAML message was refused in API Management's words
  ("Keep the policy under…"). The morning prompt now covers the .NET Framework radar row and refreshing `IMAGES` in
  pipelines-tools.js from Learn's deprecation schedule, which had no owner. Each fix has a regression case.
- Earlier code review (2026-11-17, Claude): covered Codex's patch-list report compare and exact CIDR ranges, and this session's Entra
  app registrations tool and Coming up retirements. The compare matched IDs correctly across case, duplicates, longer IDs and
  suffixes; the CIDR cover is the standard aligned-block greedy (Codex's BigInt oracle stands); test-patch-copy passed 8 of 8.
  Two defects, fixed: the Entra tool fell back to the object id when appId was absent, so a default api://<appId> URI was called
  custom (no real file affected: all 587 carry appId); every calendar export said "check the source for session times and
  registration", wrong for Patch Tuesday and model retirements. Coverage, live headers and redirects, escaping and docs held;
  the morning prompt now says models.json also feeds Coming up.
- Earlier code review (2026-11-16, Codex): Node image digests and global ARG scope, UTC retirement days, conditional Azure OpenAI upgrade guidance and Regional Standard footnotes, account settings versus tags, schedule import boundaries, and the deployment table on phones. Regression cases live with the Node, AOAI and deadlines tests.
- Earlier code review (2026-11-14, Claude): covered Angular SSR security, the ASP.NET Core Program.cs review, Function app security
  settings and the Actions pull_request_target note. Each source scanner was checked against the real compiler. ngssr's
  comment stripper against the TypeScript 6.0.3 parser: regex literals were not recognised, so a quote in /["']/ threw later strings
  and comments out of step (9 of 247 real files), and a "//" in /\/browser\// blanked the rest of the line. Fixed; it now agrees on
  5,000 random programs and on all real files except 3 with a regex inside a template literal's ${}, which stays string text.
  aspnet's views against Roslyn (the installed SDK 10.0.202): a string inside an interpolation hole ended the outer string
  ($"{url ?? "https://h"}" blanked the rest of the line; "/*" there hid the rest of the file); 11 of 490 real files. Fixed; it now
  agrees on all 490 and on 5,000 random programs. isolated-tools.js (reviewed 11 November) had the same defect plus '"' as a char
  literal; same fix, so it now agrees on 262 of 263 real files and 5,000 random programs. The other file ends a /// comment with a
  lone CR (old Mac line ends), which no scanner here treats as a line break. funcsec: a TLS version written as a JSON number (five
  real templates do) is now read as one, because 1.0 parsed to 1 and was missed. No real file's findings changed with any fix. Coverage, live
  redirects, 404s and headers, escaping and docs held. The ngssr alias is /ssr, not /ngssr, as documented.
- Earlier code review (2026-11-11, Claude): covered NuGet restore settings, Codex's per-response header checks, Functions in-process
  to isolated and MCP authorization discovery. The restore checker agreed with real MSBuild (the installed .NET 10.0.202 SDK,
  `dotnet msbuild -getProperty`) on 1,008 property values across 126 random Directory.Build.props/Directory.Packages.props/project
  sets, NuGetAuditMode's default per target framework included. The MCP checker's discovery URLs matched the MCP TypeScript SDK
  1.32.2 client (buildDiscoveryUrls, and discoverOAuthProtectedResourceMetadata with a recording fetch) on 600 random URLs. One
  defect, fixed: at 375px, long tokens in findings (setting names in the location label, a git URL) made the lockfile, tsconfig and
  restore pages scroll sideways; `.findings li` now wraps anywhere in style.css (token 20261111a on every page), and all 61 pages
  were measured at 375px with every example. Coverage, escaping (Codex's response selector builds options with textContent) and
  docs held.
- Earlier code review (2026-11-09, Claude, second of the day): covered the OpenAPI, tsconfig, sshd_config and npm 12 lockfile tools.
  The lockfile review agreed with npm's own matcher (arborist 10.0.4's script-allowed.js, byte-identical to npm 12.2.2's source) on
  about 16,000 random package verdicts across registry, aliased, bundled, git and tarball packages and every allowScripts key form.
  The sshd checker's cipher, MAC and key-exchange lists, supported and default, match OpenSSH's C tables (cipher.c, mac.c,
  kex-names.c, myproposal.h); no sshd binary was available to run sshd -T (no Docker engine, no WSL distro with OpenSSH). One defect,
  fixed: at startup sshd treats "Match all" as active, so a global-only keyword after it is accepted and applies globally, but the
  checker reported it as fatal; old and deprecated keyword names now also keep their own Match scope. None of the 585 surveyed real
  configs hit it. Coverage, live redirects, content types and headers, the nested 404 and escaping (DOM methods only, constant
  source links) held.

## Notes for the morning run

- 17 December: weekly radar check completed for all 20 rows and hosted images; only Angular 22 moved to 22.3.4 (CLI 22.3.2 is separate). Angular’s current schedule no longer restates v20’s exact historical EOL; retained the existing 28 November 2026 value. CISA 2026.12.16 confirms Cisco ASA/FTD CVE-2026-131524, FortiWeb CVE-2026-142383 and HTTP.sys CVE-2026-145705 exploitation, federal due 19 December. Fortinet’s badge still says No; its corrected affected range includes 7.4.13. Cisco September hardening does not fix the four separate December SSL VPN flaws. Learn’s Azure OpenAI table dropped gpt-live-1 2026-09-10: generator now yields 79 rows, unchanged pageUpdated. Do not infer a cancelled deadline from that omission or restore it by hand; recheck the primary table on the next refresh.

- 16 December: CISA catalog 2026.12.15 adds vCenter CVE-2026-123903 and ONLYOFFICE CVE-2026-142119, federal due 18 December. Aspire 17.0.2 fixes generated stable dashboard references only after artifacts are regenerated or changed manually. Foundry prompt-agent CI/CD must pin production and evaluate the recorded candidate; a green CLI call is not a quality/version gate. ONNX Runtime review found no malicious content in the four unauthorized nightlies, but those versions must be replaced; official/main users need no action. Learn model-schedule pageUpdated is now 16 December with the table unchanged.

- 15 December: npm targets 28 February 2027 for ending direct publishes with bypass-2FA GATs; retain the target wording. FastMCP GHSA-8wrm-97hg-3347 has no CVE; run() loopback checks are fixed in 4.2.9/3.4.14, while http_app() is unchanged. MCP Git 2026.12.11 deliberately trusts repository contents and removes hostile-repository hardening; model argument constraints remain. CISA live catalog still 2026.12.11 despite newer aggregator check dates.

- 14 December: zotero-mcp-server 0.18.1 is the malicious PyPI release; 0.18.2 was never published there, but affected GHCR tags include 0.18.1, 0.18.2 and 0.18 (maintainer issue 955). 0.18.0 is the last legitimate package. Lupovis's new Vite campaign report is published 13 December; secondary coverage is 14 December. Copilot usage reporting corrections apply from reports for 10 December, leave historical days intact and need a full 28-day window for comparable trends.

- 13 December: GitHub's live API for GHSA-pwmf-wpm2-3jgm now includes malicious @zebbern/hacktricks-mcp 0.3.8 as well as 0.3.2 and 0.3.6; cached HTML still showed only two versions. Use the current primary record. Vite CVE-2026-140097 entered KEV on 11 December (federal due date 14 December); network-exposed development servers are the affected configuration. CISA's catalog contains no Angular entry: a search result's KEV-check timestamp is not evidence of exploitation.

- 12 December: Dify 1.21.0 requires matching nonempty DIFY_AGENT_API_TOKEN (agent_backend) and AGENT_BACKEND_API_TOKEN (api/worker); missing tokens now fail closed with HTTP 503, and production must replace the Compose development fallback. LangChain tool search remains experimental and is not an authorization boundary.

- 11 December: Angular CLI 21.2.33 is an SSR host/proxy-header patch; the Angular 21 framework remains 21.2.27. Do not put the CLI version into the radar. CISA catalog 2026.12.10 now marks NemesIIS CVE-2026-142748 as known ransomware use. The new IIS CVE-2026-105519 requires the out-of-band update; Front Door WAF is interim protection, not a patch replacement.

- 10 December scheduled run: the first Wrangler OAuth refresh timed out reaching Cloudflare. Retrying with `NODE_OPTIONS=--dns-result-order=ipv4first` succeeded with the existing login; prefer this setting if the same connection timeout recurs. No new login was needed.

- 10 December UTC: GitHub now returns 404 for angular/angular/releases/tag/v22.3.1. The archived story was removed; do not restore it without a working primary release record. Current 22.3.3 and CLI releases resolve normally.

- 10 December UTC: the live Learn model schedule moved tts/tts-hd retirement from 15 December to 20 January 2027 and whisper to 26 February 2027; models.json is refreshed. The pageUpdated metadata still says 24 November, so do not use that timestamp alone to decide that the table is unchanged.

- 10 December UTC (9 December Chicago): December .NET patches and Angular 22.3.3 are in the brief and radar. Angular 20.3.36 shipped after its 28 November EOL; the patch does not extend support. APIM now has CVE-2026-139934 (CISA KEV), replacing the older no-CVE news. Exchange CVE-2026-145693 still needs its emergency mitigation; watch for a permanent update. CERT-EU reports NemesIIS CVE-2026-142748 exploitation and calls for both .NET Framework and Windows updates for the separate HTTP.sys flaw.

- 16 November: Azure Updates returns its empty client-rendered index to direct fetches even for valid IDs. JWT Auth Policy (AZ577673, 12 November) and edge actions GA (AZ579310, 10 November) were verified against indexed primary announcement text and the message archive; use article-level archive links.


- 14 November radar check: Azure gpt-4o 2024-05-13 now retires 14 January 2027 for active public-cloud base inference offers, replacing the old 9 December date. Standard global/data-zone auto-upgrade to gpt-5.1; provisioned offers require migration. Check the schedule footnotes, not just its table.

- 12 November: Node security releases are available: 26.13.1, 24.22.3 and 22.23.5. The November announcement now includes CVE details; the prior preannouncement is archived.
- .NET 11 GA and .NET 10 LTS both end support on 14 November 2028 in Microsoft's current policy. Final .NET 8.0.34/9.0.23 patches do not extend their 10 November 2026 end date.

- 8 November: Apple CVE-2024-27834 was patched in 2024; its new news value is CISA’s 4 November exploitation listing (18 November federal deadline). The linked 5 November secondary report has a confused exploit-chain CVE reference, so the brief uses only the PAC-bypass facts checked in KEV and Apple’s Safari 17.5 advisory. Safari now has a narrowly matched stack entry.

- GitHub Actions pull_request_target: the announced default block began 2 December; the November brownouts are over.

- **28 October source corrections:** Brotli CVE-2026-111497 entered CISA KEV on 27 October; do not restore the old no-exploitation status. MCP TypeScript 2.3.0 requires per-request/per-session server and transport instances, not just a package bump.
- **Reference pages are not dated news.** Removed the .NET and Functions deadline stories whose 24 October publication dates were unsupported; the radar still carries the deadlines. Service Bus's notice was published 11 October 2023, not on its 2026 retirement date, and remains only under the retirement exception. Front Door service-tag GA is dated 20 October in Azure Updates message AZ577156; its Learn page was revised 8 October.
- **Date checker updated:** Tech Community's US-formatted JSON-LD publication dates are now checked. This is restricted to its exact host; arbitrary slash dates remain ambiguous. Conflicting article dates, comments and revision timestamps are left for manual review.
- **Check the archive before re-adding a story.** On 2026-10-27 .NET 11 RC2 was nearly put back;
  `npm run check` caught it, and it had been retired because RC3 shipped on 25 October
  (dotnet.microsoft.com/download/dotnet-core/11.0 confirms). Search engines did not find RC3 at
  all. .NET 11 GA shipped on 10 November; .NET 8 and 9 ended support that day.
- **Angular release pages can lag in search.** On 23 November, the GitHub API showed framework 22.3.0 (18 November), CLI 22.3.0 (19 November UTC), and CLI 21.2.31 (23 November). Check the official release API and linked tag pages before retaining a prerelease story.
- **CVE-2026-111497 is one Brotli flaw in two runtimes.** Node.js fixed it on 21 October and
  .NET on 25 October; search engines do not index the CVE id yet, so it was confirmed from
  Microsoft's own post and Node.js release coverage. Keep the two stories cross-referenced.
- **LiteLLM 1.107.0 (21 October) is already archived** via a roundup; do not re-add it as news. Its own incident post
  (docs.litellm.ai) says on 23 October that parts were inaccurate, so cite the canonical record it points to if it ever matters again.
- **Primary feeds beat search for the last week** (2026-11-05): search engines indexed almost nothing from 29 Oct–5 Nov.
  What worked: CISA's KEV JSON (`node scripts/kev.mjs`'s source) for new exploited CVEs; the devblogs `/feed/` for .NET and
  Foundry; `github.blog/changelog/feed/` (add `?paged=2` for older); `code.visualstudio.com/feed.xml`; `gh api
  repos/<owner>/<repo>/releases` and `.../security-advisories` for Angular, Node and the MCP SDKs; and the Azure updates RSS at
  `www.microsoft.com/releasecommunications/api/v2/azure/rss` (needs a browser User-Agent; its descriptions are cut short and
  the azure.microsoft.com update pages render only in script, so cite the AZ id via mc.merill.net). cisa.gov returns 403 to
  automated reads; find a news article that names the CVE instead.
- **Pages that render only in script** (2026-11-07): SonicWall's PSIRT advisories (`psirt.global.sonicwall.com/vuln-detail/…`)
  and Tech Community posts return an empty shell to fetches; read them in a browser. The KEV JSON's `notes` field gives the
  vendor advisory URL, and `cvelistV5` on GitHub gives affected versions. blog.angular.dev returns 403 to automated reads.
- Search snippets for this period often carry wrong "age" metadata. Read the date on the page
  itself (WebFetch or the article) before trusting a result's recency.

## Ideas


- Security headers now keeps status-line-delimited responses separate and selects the last pasted one initially. The
  selector inspects earlier redirect/proxy/interim blocks; no header is inherited between them. An empty line ends headers
  in a block with a status line. Paste header dumps, not a raw HTTP stream: body lengths, chunk framing and trailers are not parsed.

- JSON tools now converts JSON Lines/NDJSON records to a JSON array and back without reserializing token values. Limits:
  1,000,000 input characters and 10,000 records. Blank lines/BOM are refused, CRLF/final LF are accepted, and errors name the
  physical line. No streaming or file ingestion: larger datasets belong in a command-line processor.

- The timestamp converter now compares two instants with separate units and explicit offsets. It reports end minus start
  exactly in milliseconds, decimal seconds and 24-hour days; input edits remove stale results. Calendar-month arithmetic,
  offset-free local times and IANA-zone ambiguity resolution remain outside this tool.

- SHA-256 now verifies batches against plain sha256sum manifests (100 entries/files, 50 MiB per file, 100 MiB total).
  Results separate matches, mismatches, missing/unlisted files and read errors. Names match exactly; path, escaped-name
  and BSD/tagged formats are refused. No archive extraction or directory traversal is attempted. Additional manifest
  formats can be added if actual release downloads need them; signatures remain a different trust check.

- IPv4 CIDR now includes equal-subnet splits and the smallest single covering prefix for two endpoints. Splits preview
  and copy at most 256 rows with the omitted count shown. Range conversion now gives both the single prefix with its
  extra-address count and a copyable minimal list covering exactly the inclusive endpoints. IPv6 remains a separate idea.

Not commitments. A night run picks one up, discards it, or does something better it
thought of itself. This list is a floor, not a ceiling.

### Home page polish

- Reading history backups now live in a disclosure below the stories. Export/import carries only read URLs, previews
  counts and the last ten URLs, preserves current marks, and adds the newest imported marks that fit the 500-mark cap.
  Invalid files, cancellation and storage failures leave marks unchanged. This is a manual transfer; a backup does not
  carry unread changes, story snapshots, filters or stack selections. Automatic sync still needs a backend.

- Read marks now change only after storage succeeds. Failed writes retain the previous
  status and report the failure; right-clicking a story no longer marks it read.
- ~~Collapse read stories into a count~~: rejected on 2026-10-25 (code review). The existing
  **Hide read** toggle already removes read stories, and a second way to do it would be
  more code for the same outcome. Reopen only if there is evidence that people want read
  stories gone *by default*.
- The biggest remaining cost above the news on a phone is the three rows of filter controls
  (measured 2026-10-25: first headline at y=548 on a 375×667 screen, about y=483 after the banner change below). A horizontal scroller
  for the category pills was rejected the same day: the six pills are about 420px wide, so
  one row hides Azure and AI. A fixed share bar was also rejected: it covers the only
  summary visible on a 667px screen. The deadline banner was the larger block (116px); on
  2026-10-25 it became one flowing paragraph on phones, 79px with every name kept. Do not hide categories to buy a row.

### Follow-ups to link checking

- `npm run links` covers `news.json`, `releases.json`, `archive.json`, `tips.json`, `hardening.json` and `events.json`, plus
  every `https` link written into a page (found by scanning `public/*.html`, since the 2026-10-29 review).
  If a new content file carries URLs, add it to the collector in `scripts/check-links.mjs`.
- "Unverified" is honest but unactionable at scale. If the same domain is unverified on
  every run, it is almost certainly bot-blocking; a per-domain allowlist would quieten it.
  Not worth building until it is actually noisy.

### Follow-ups to the radar's migration guides

- Shipped 2026-10-29: optional `guide` per radar row, the vendor's own migration page, shown on
  the radar card, in the project checker's findings and in calendar event descriptions. Eight rows
  have one. None on purpose: .NET 10, Angular 22, Node 26 (current), Node 24 (Node.js publishes
  no v24-to-v26 guide yet; add it when it appears) and the gpt-4o rows (their `url`, the
  retirement schedule, already names the replacement model). Not added to the home page's
  deadline banner: it is one flowing line on a phone and a link per name would crowd it.

### Follow-ups to the home-screen app

- Shipped 2026-10-29: `manifest.webmanifest` (standalone, four shortcuts), PNG icons (192, 512,
  512 maskable, 180 for iOS) drawn by `scripts/icons.py`, and theme-color tags on every page that
  `theme.js` recolours when the reader overrides the system theme.
- **No service worker, on purpose.** Offline reading would mean caching news.json and every page,
  and a cache that serves yesterday's brief is the exact failure `_headers` (no-cache) and the
  `?v=` tokens exist to prevent. Chrome's install criteria (web.dev/articles/install-criteria, read
  2026-10-29) do not list one: HTTPS, name, 192 and 512 icons, start_url and display. Revisit only
  if offline reading is actually wanted, with a network-first strategy.
- Not done: iOS splash screens (a dozen device-specific images for a one-second screen), and
  replacing the inline emoji favicon with the new icon (the emoji is drawn by each platform's
  font, which is fine at 16px; the icon would add a request to every page).

### Follow-ups to the feeds

- Shipped 2026-10-30: `feed-security.xml`, `feed-dotnet.xml`, `feed-angular.xml`, `feed-azure.xml`, `feed-ai.xml`, each
  linking the news page filtered to its category. `feed.xml` is byte-identical to before, so no reader saw a change.
  Same script (`node scripts/feed.mjs` writes all six), same check.mjs staleness gate, and verify-live checks each
  file's bytes and Atom type. `_headers` lists the five by name rather than with a splat.
- Not done: a feed for the patch list or the radar. Both are state a reader acts on in the page (marks, the stack
  picker); a feed of them would be another copy of the news.

### Follow-ups to search

- Shipped 2026-10-30: `search.html` (`?q=`), every word literal and case-insensitive, grouped by page in a fixed
  order, title matches first. Tools come from `tools.html`'s own cards, so a new tool is searchable with no change
  here; a new content file needs a line in `SiteSearch.index` (the test checks every current one is indexed).
  No `<form>`: check.mjs forbids named fields in forms (a pasted secret must never reach a URL), so the page
  updates as you type and writes `?q=` with replaceState. The query is in the URL on purpose, like the archive's
  and the patch list's, so results can be linked and OpenSearch works.
- Search results now link to stable item anchors on the radar, hardening checklist, tips and events.
  Destination pages focus, scroll to and outline the match after loading. Keys use runtime name,
  checklist ID, tip date, or event start/name; renamed or pruned content can invalidate an old link.
  A shared helper owns both sides; no per-item IDs are added to morning content. Existing filters
  remain per visit, and a later redraw does not force the reader back to the anchor.
  If a redraw replaces the focused item (the radar draws again when the stack loads) and focus fell to the page,
  focus moves to the new copy without scrolling; focus the reader moved elsewhere is left alone.
- Pages group (2026-11-05): search.html reads `dotnet-upgrade.html` (`.change[id]`, title from its h3 without the version
  label) and `about.html` (`main h2[id]`, text up to the next h2) as it reads tools.html's cards. A new reference page needs a
  `page(...)` line there; test-site-search checks that every change and About section still has an id. Its first browser check
  ran yesterday's cached site-search.js against the new search.html, and the pages silently did not appear: the token was bumped
  to `20261105a` on every page.
- Not done: fuzzy matching or stemming ("patching" does not find "patch" twice). Literal is predictable.

### Follow-ups to the hardening checklist

- Copy task lists now invalidate their status and manual-copy text when ticks change or another
  copy starts. Late clipboard successes/failures cannot restore an older list; failed storage
  writes keep the current list because no tick changed. Clipboard contents already written are
  a snapshot and cannot be recalled; the next copy reflects current ticks.

- 2026-10-30: new area "GitHub and CI" (five items): actions locked or SHA-pinned, read-only GITHUB_TOKEN by
  default, no pull_request_target/workflow_run on untrusted code plus env for untrusted text, OIDC sign-in to Azure,
  push protection. Each read on its page that day (GitHub Docs "Secure use reference", Microsoft Learn's OIDC page,
  GitHub's push protection page). GitHub now calls a workflow dependency lockfile stronger than SHA pinning; the item
  names both because the lockfile page did not say whether it is generally available.
- Not done: Azure Pipelines equivalents (workload identity federation service connections, pipeline permissions).
  Add to the same area from Microsoft Learn when someone on Azure DevOps asks.

### Follow-ups to Redact secrets

- Shipped 2026-10-30: `redact-tools.html` (`/redact`). Known token formats anywhere, plus values marked by a name
  (JSON, YAML, .env, INI, connection strings, XML elements) or a place (Authorization, API key headers, cookies, URL
  query parameters, URL and curl passwords). Only the value is replaced; the same secret keeps one number. Every
  fake secret in the page and test is assembled from pieces, so the repository holds nothing push protection stops.
  Patterns are bounded: 500,000 characters of adversarial input run in under 30 ms per case.
- Shipped 2026-12-17: opt-in checkbox for email and IP addresses (IPv4, IPv6 checked by the URL parser), with a "Log for a
  public issue" example. Loopback and 0.0.0.0 stay. Four-part .NET versions look like IPv4: text just before the number
  (`Version=`, `v`, a dotted type name) keeps them, so an address right after a dotted host name is also kept. Hostnames,
  user names and personal data in free text are still not found.
- Not done: Azure DevOps PATs and Azure's newer identifiable keys by shape alone. Their formats are not documented
  precisely enough to match without context; in a header, URL or named field they are already caught.
- Rejected: a "secret found, rotate it" severity per kind. Whether a key is live is not knowable here.

### Follow-ups to the regex slow-input finder

- Shipped 2026-12-17: `regex-tools.html` (`/regex`) with `regex-worker.js`. It times attacks in the browser's own engine, so its
  answer is that engine's: Chromium 156 runs `\s+$`, `=+$` and similar quadratic cases instantly, while Node.js 26 does not, and .NET
  10 avoided about a third of the quadratic cases. Exponential results agreed in all three. The page says so.
- 54 regexes in this site's own tool scripts are quadratic on pathological input (16,000+ repeated characters). They run only in the
  reader's own tab on what they pasted, so the worst case is a slow tab, not a service. Not changed; revisit if a tool hangs.
- Not done: a static "why" (which two parts of the pattern overlap). Timing proves slowness; naming the overlap would make the fix
  obvious and is the natural next step. Also not done: the v flag's nested classes, and .NET's RightToLeft.
- Tried and blocked: installing the `recheck` npm package as a second checker (refused by the run's permission policy). .NET 10 on
  the same inputs served as the cross-check instead.

### Follow-ups to the CORS explainer

- Shipped 2026-12-17: `cors-tools.html` (`/cors`), the Fetch standard's steps. To recheck a change, compare with a real browser: serve
  chosen headers from a small local Node server on another port and fetch random requests from the preview page (devlog has the
  details). Node's HTTP parser answers 400 to a lower-case `patch`, which is the server's refusal and not CORS.
- `Access-Control-Allow-Headers: *` with Authorization is a warning, not a block: the standard refuses it, no major browser does yet
  (MDN compatibility data). If one starts enforcing it, make it a block.
- Not done: `no-cors` mode, SameSite (whether the cookie goes at all), local-network access prompts, reading a HAR file or
  DevTools' "Copy as fetch". The last would save the most typing if people use the page.

### Follow-ups to the storage account checker

- Shipped 2026-11-27: `storage-tools.html` (`/storage`). Rules from Learn (read 27 November 2026): Blob security
  recommendations, anonymous read access, Shared Key, minimum TLS, secure transfer, SAS expiration policy.
- Survey: about 117 real ARM templates from GitHub code search (134 accounts) parse; reviewing them removed false positives on
  container names written as expressions and on parameterised network settings.
- Not done: Bicep source. It needs a Bicep parser; `az bicep build` output is accepted instead.
- Not done: queue, table and file service settings (SMB versions, Kerberos), encryption scopes and customer-managed keys,
  immutability policies, private endpoint resources elsewhere in the template. Add when someone pastes one and asks.
- Not done: Terraform `azurerm_storage_account`. Its attribute names differ (`allow_nested_items_to_be_public`,
  `shared_access_key_enabled`, `min_tls_version`); a mapping would be small if asked for.

### Follow-ups to the pip requirements checker

- Shipped 2026-11-27: `pip-tools.html` (`/pip`). Rules from pip's docs (read 27 November 2026). Line handling follows pip's
  req_file.py (join_lines, COMMENT_RE anchored for whole-line comments, strip of backslashes, shell-style quotes on -e).
- Oracle: pip 23.0.1's own `parse_requirements` (installed with Python here) on 734 real files from seven code searches:
  699 of 706 parsed identically (line, normalised name, hash algorithms). The 7 others are lines pip's parser passes and
  its installer refuses (two requirements on one line, "pip install x", a trailing ";", a cookiecutter template), which
  the tool reports as unreadable. The comparison found: quoted -e values, paths without a leading dot, and unreadable lines.
- Writing the tests found a leak: a VCS URL with a token as the user name reached the output through the row name and
  `where`, and the result object carried raw index URLs. Every shown URL now goes through `redact()`; a test asserts the
  password never appears in the result.
- Survey: 734 files, 16,210 requirements: 203 extra indexes, 528 files with no hashes, 31 Git requirements on a branch or tag.
- Not done: pyproject.toml / uv.lock / poetry.lock (other formats), pip.conf and PIP_* environment variables (outside the
  file), known-malicious releases (no maintained list here; the news and patch list cover incidents), and following -r/-c.

### Follow-ups to Angular deprecated APIs

- Shipped 2026-11-23: `ngdep-tools.html` (`/ngdep`). Data: 115 deprecated exports and 23 members from Angular 22.3.0's published
  typings, resolved with the TypeScript 5.9.3 checker by `scripts/ng-deprecations.cjs` (rerun per Angular release; the morning
  prompt's radar step says when). An export counts only when every declaration is deprecated (one deprecated overload does not
  deprecate the export); ɵ names are skipped.
- Real data: 1,243 Angular files from eight code searches. The survey found two bugs before shipping: the import regex ran on
  from a non-Angular import into the next @angular one (fixed with [^{}]), and a trailing comma produced an empty-named
  finding. Legacy animation detection gained the bare `@trigger` attribute and lost prose like "(@Input)".
- Not done: deprecated members found by type rather than spelling (needs a compiler, which the page does not have), deprecated
  overloads (e.g. a deprecated signature of a non-deprecated function), @angular/material and @angular/cdk (their own
  typings could be added to the generator), and `angular.json` options (the angular.json checker covers the builder).

### Follow-ups to structured outputs schemas

- Shipped 2026-11-23: `schema-tools.html` (`/schema`). The subset is Learn's Azure OpenAI one (read 23 November 2026), which
  lists `pattern`, `format`, `minLength`, `minimum`, `minItems` and others as unsupported. OpenAI's own API has since accepted
  some of these; this page does not claim anything about it, and says it checks Azure's subset. When Learn's list changes,
  update `UNSUPPORTED` in `schema-tools.js` and rerun the Learn examples test (`learn-examples.json`, refreshed from the page).
- Nesting is counted in objects (root = level 1) and `$ref`s are not followed for depth (Learn supports recursion). If a
  real request is rejected for depth where this says it is fine, the counting rule is the place to look.
- Real data: 1,026 JSON files from four code searches; 318 contain a schema the page recognises (809 schemas), most of them
  general JSON Schemas never meant for structured outputs. Of the 51 that declare strict: true, 40 pass and 11 use pattern,
  minLength, minItems or minimum, or leave a property out of required.
- Not done: Pydantic or Zod source (paste the generated JSON), enum and string-length limits (Learn gives none for Azure),
  the supported-models list (the radar and Azure OpenAI deployments page cover model dates), and `const`.

### Follow-ups to the SAML decoder

- Shipped 2026-11-20: `saml-tools.html` (`/saml`), next to the JWT decoder. Decodes POST (base64), Redirect (base64 of raw
  DEFLATE via the browser's DecompressionStream; Node has it too, so the test round-trips with zlib) and XML; a bare
  `<Assertion>` is read as a response's assertion. It decodes and never verifies a signature, and says why.
- XML goes through ApimPolicy.parse, after CRLF normalisation and with any DOCTYPE reported and blanked. Against Python's
  xml.etree on 558 real files (SAML library fixtures, mostly via ory/saml20's corpus): 495 identical trees, 50 both refuse,
  7 differ only in attribute-value whitespace normalisation or attributes with one local name in two namespaces (the tool
  reads exact names, so the unprefixed ID/Destination SAML defines). Not normalising whitespace in attribute values is a
  known gap with no effect on findings.
- Real data: 542 of the files decode: 349 responses, 115 AuthnRequests, 5 bare assertions. Of the responses, 104 SHA-1
  signatures, 59 RSA-1024 signing keys, 51 unsigned and 36 with a DOCTYPE (mostly libraries' attack fixtures, which is why
  they are on GitHub); every "signature covers another element" hit was a deliberate wrapping test.
- Not done: SAML 1.1 and WS-Federation (RequestSecurityTokenResponse) tokens, LogoutRequest/Response details, attribute-value
  whitespace normalisation, decrypting EncryptedAssertion (needs the SP's private key; never ask for it), verifying
  signatures (needs canonicalisation and the IdP certificate from the SP's configuration).

### Follow-ups to Azure Pipelines YAML

- Shipped 2026-11-20: `pipelines-tools.html` (`/pipelines`). Image dates are hard-coded from Learn's hosted agents page and
  deprecation schedule (read 20 November 2026): refresh `IMAGES` in `pipelines-tools.js` when Learn announces the next
  deprecation; there is no feed to copy from. Labels Learn no longer lists (ubuntu-16.04/18.04, vs2017-win2016, macOS 10.x-12)
  are reported as gone without a date.
- The YAML parser is the GitHub Actions checker's, now with `${{ }}` keys. Comparing it with js-yaml 4.1.0 on 796 real
  pipelines found five defects in it (template-expression keys, folded blank lines, escaped and blank line breaks in double
  quotes, spaces beyond a block's indentation, tabs inside block text), all fixed with regression cases in
  test-actions-tools.mjs; 783 files now parse identically. Left: a `|+` block's trailing whitespace-only line, spaces before
  an escaped line break, and comment-looking lines inside multi-line quoted values; none changes a finding.
- Real data: 796 files from eight code searches, 789 parse. 301 persistCredentials, 245 addSpnToEnvironment, 119 windows-2019,
  65 pushed values ($(Build.SourceBranch…)) and 144 secrets pasted into scripts by macros. The survey removed three false positives before shipping: bash's own
  $(pwd), the Key Vault task's SecretsFilter (secret names) and service connection names in *Credentials inputs.
- Not done: templates are not fetched (`template:` / `extends:`), so their steps are unchecked; fork-build, queue-time and
  argument-validation settings live outside the file; task major versions that are deprecated (Learn has no single list);
  `resources.repositories` without a pinned `ref`.

### Follow-ups to the web.config checker

- Shipped 2026-11-20: `webconfig-tools.html` (`/webconfig`), plus a release radar row for .NET Framework 4.6.2 (support ends
  12 January 2027 per Microsoft's lifecycle listing) and a `.NET Framework` stack entry. `check.mjs` now accepts
  `.NET Framework <version>` names besides `.NET <major>`; the project, runtime and SDK checkers match only `^.NET (\d+)$`, so
  they ignore the row. Remove the row once it is six months past (check.mjs will insist).
- The target-framework finding talks about the servers' runtime, not the target: Microsoft's lifecycle FAQ says 4.6.2+ are
  in-place updates that run apps built for earlier 4.x without recompiling. Retired versions (4.0 to 4.6.1) are hard-coded with
  their lifecycle dates because check.mjs keeps rows more than six months past off the radar.
- Real data: 835 files from eight GitHub code searches; 809 parse. 82 have fixed machine keys (71 distinct validation keys; 4
  of them appear in two different repositories), 60 set ASPNETCORE_ENVIRONMENT=Development, 336 compile with debug="true",
  11 set enableViewStateMac="false", 109 connection strings carry a password. The survey caught one false positive before
  shipping: an app setting named ApiKeyHeader holding a header name.
- The first example's machine keys were replaced in the fixture (SOURCES.md says so): republishing real keys copied from a
  public repository is exactly how they spread.
- Not done: machine.config and applicationHost.config (what a site inherits), URL rewrite rules (open redirects, http to
  https), requestFiltering limits, HSTS and other response headers set in customHeaders (the security headers tool checks
  responses), WCF bindings (OWASP's legacy section mentions them), and a list of publicly disclosed keys (Microsoft publishes
  hashes on GitHub; comparing would mean hashing the pasted key, which the page could do locally).

### Follow-ups to Entra app registrations

- Shipped 2026-11-17: `entra-tools.html` (`/entra`). Reads either manifest format (Microsoft Graph, or the older Azure AD Graph one
  that Teams Toolkit's `aad.manifest.json` still uses), `az ad app show`/`list` output and Graph responses; any object with app
  registration properties counts as an app. Teams Toolkit `${{…}}`, `${…}`, the sample scripts' `{auto}`, `<your-app>`, ARM
  expressions and values masked with `***` are not judged (masked IDs were read as wildcards until that rule).
- Graph permission names come from `public/graph-permissions.js` (1,547 IDs), built by `scripts/graph-permissions.mjs` from Learn's
  permissions reference. IDs never change, so it is not a morning step and has no status row; rerun it when a real manifest shows
  an unnamed Graph permission. Today's unnamed ones in the survey are mistyped IDs (465a38f9-…-9f6f-…, one digit run off
  Calendars.Read's delegated ID) and invented ones.
- Real data: 600 JSON files from four GitHub code searches; 587 hold 696 apps (the rest are schemas, test data and one broken
  file). 152 apps issue access tokens by the implicit flow, 181 are multitenant, 95 request application permissions, and 21
  requests are permissions that let the app grant itself more (RoleManagement.ReadWrite.Directory, Application.ReadWrite.All…).
- The escalation list (10 permissions) is my reading of each permission's own description, not a Microsoft classification. If
  Learn ever publishes a list of privileged Graph permissions, use it.
- Not done: owners, federated identity credentials and admin consent grants (not in the manifest; would need
  `az ad app owner list`, `federated-credential list` and the service principal's grants), app roles and exposed scopes,
  optionalClaims, SAML settings, Terraform `azuread_application` (HCL), service principal objects (`az ad sp show`).

### Follow-ups to Azure OpenAI deployments

- Shipped 2026-11-15: `aoai-tools.html` (`/aoai`) and a new content file, `public/models.json`: the Azure OpenAI table of Learn's
  model retirement schedule, written by `scripts/models.mjs` (morning run, after kev.mjs; check.mjs validates it, the status page
  lists it, verify-live compares it). The script refuses to write when the page loses the section or its columns change, so a
  redesign shows up as a late file, not an empty one. Footnotes are attached to their rows (gpt-4o 2024-05-13's says Regional
  Standard retired on 31 March 2026, and Global/Data Zone Standard upgrade to gpt-5.1 while provisioned deployments do not).
- One block-span reader serves Bicep, ARM, az output and Terraform: a model block with a name is a deployment, its sku and
  versionUpgradeOption come from the nearest enclosing blocks, comments are blanked first. On JSON, every one of 183 survey files
  with deployments (305 deployments) matched JSON.parse; 89 of 90 files with accounts matched (the other uses Resource Graph's
  "Type", which the tool reads and the oracle did not). No Bicep oracle: the Bicep CLI is not installed here.
- Real data: 892 files from four GitHub code searches (884 readable); 625 hold 1,000 deployments, and there are 547 accounts. 429 deployments take their
  model from parameters (not judged). Of the accounts, 403 leave keys on and 398 are reachable from any network.
- Not done: Foundry projects and connections (accounts/projects), content filters (raiPolicyName), capacity and quota, other
  providers' tables on the same Learn page (Meta, Mistral, DeepSeek… have their own retirement dates), fine-tuned model
  deployment dates (a separate table on the page), Bicep parameter files (.bicepparam) feeding a module.

### Follow-ups to Node.js versions

- Shipped 2026-11-15: `node-tools.html` (`/node`). It reads releases.json at run time, so the morning run's radar refresh is the
  only upkeep: no Node version is written into the tool except the LTS codenames up to Lithium (a newer codename is taken from the
  radar note's quotes, as Node 26's 'Lithium' is today). Rules from nodejs.org's release table, setup-node's README and advanced
  usage, the docker-library node README, Learn's UseNode@1 / NodeTool@0 references (defaults 10.x and 6.x) and App Service's
  Node.js configuration page.
- Real data: 1,411 files from nine GitHub code searches (.nvmrc, .node-version, .tool-versions, Dockerfiles, workflows, Azure
  Pipelines, package.json engines, linuxFxVersion, WEBSITE_NODE_DEFAULT_VERSION). 1,254 hold 1,641 pins; the other 157 are
  READMEs, LiveScript package files and the like, or name a node-version-file. Search results lean old, so the shares say more
  about what code search finds than about live projects: 1,124 pins are end of life, 100 cannot reach their line's newest patch,
  15 follow the newest release, 335 are on a supported line. Microsoft's own Planetary-Explorer sample deploys NODE|20-lts and
  ~20.
- The majors a range admits come from probe versions (each major's bottom and top, each line's newest, and every version written in
  the range). Checked against the real release list (nodejs.org/dist/index.json with node-semver 7.8.6): all 501 distinct ranges
  in the survey plus 12 written to stress it agreed.
- Not done: .nvmrc aliases other than lts/* lts/<name> lts/-n node stable (nvm's own aliases set with nvm alias), io.js
  (reported as not a range), Azure Functions' own Node settings beyond WEBSITE_NODE_DEFAULT_VERSION/linuxFxVersion (Flex
  Consumption's functionAppConfig.runtime), pnpm's use-node-version in .npmrc, Bun/Deno. Node 27 changes the cycle (every major
  becomes LTS after Current): the tool judges by the radar's lines, not by odd/even, so nothing to change when 27 reaches LTS
  except the radar row.

### Follow-ups to Function app security settings

- Shipped 2026-11-14: `funcsec-tools.html` (`/funcsec`). Rules from MicrosoftDocs/azure-docs (2acd0be): azure-functions/
  security-concepts.md, app-service/overview-tls.md, deploy-ftp.md and configure-basic-auth-disable.md, azure-functions/
  functions-app-settings.md (functionsRuntimeAdminIsolationEnabled, AzureWebJobsStorage and its identity settings,
  WEBSITE_RUN_FROM_PACKAGE_BLOB_MI_RESOURCE_ID) and functions-versions.md (2.x/3.x out of extended support since 13 December 2022).
- Reads ARM templates (array or languageVersion 2.0 object resources, nested deployments, child config/appsettings/
  basicPublishingCredentialsPolicies resources), a site resource, az show / config show output and an app settings list. ARM
  expressions are not judged; booleans written as strings are.
- Real data: 223 template files with 335 sites from five GitHub searches (the rest of the 386 downloads are REST API specs and other
  JSON, refused by name). 79 sites leave httpsOnly off, 48 run on runtime ~1/~2/~3, 35 still use the in-process worker, 178 leave
  FTP at its default, 316 never set basic-auth publishing policies, 142 build AzureWebJobsStorage from an account key, 3 restrict the
  main site but not Kudu (including Azure's own multi-region Front Door quickstart). Fixtures: that quickstart,
  azure-search-power-skills' HelloWorld and AzureSearch_JFK_Files (MIT).
- Not done: Bicep source (compile first), slots (Microsoft.Web/sites/slots are not read), App Service Authentication (authsettingsV2),
  client certificates, VNet integration and private endpoints, Key Vault reference validity, Flex Consumption's functionAppConfig.

### Follow-ups to ASP.NET Core Program.cs review

- Shipped 2026-11-14: `aspnet-tools.html` (`/aspnet`). Rules from dotnet/AspNetCore.Docs (692feee): middleware order and forwarded
  headers order, CORS (AllowAnyOrigin "insecure", with AllowCredentials or SetIsOriginAllowed(_ => true) "an insecure
  configuration"), JWT bearer ("use the default values if possible"), enforcing-ssl (UseHsts not in development),
  proxy-load-balancer ("Don't … clear both lists by default", AllowedHosts for X-Forwarded-Host, ForwardLimit = null only with known
  proxies) and the developer exception page include; the .NET API reference for RequireHttpsMetadata ("should be disabled only in
  development environments") and TokenValidationParameters; the webapi template (dotnet/aspnetcore 37e809e) for OpenAPI in Development.
- Real data: 491 Program.cs files from seven GitHub searches (some searches targeted the patterns, so these are not base rates). 109
  use AllowAnyOrigin and 69 allow any origin with credentials; 98 clear both forwarded-header lists and 21 forward X-Forwarded-Host
  with no AllowedHosts; 82 set RequireHttpsMetadata = false outside a Development check; 73 turn off audience validation; 92 expose
  OpenAPI/Swagger in production; 42 process forwarded headers too late; 13 run the developer exception page in production; 4 write
  the signing key in the source. Fixtures: jamesgurung/organisation-ai, fightroad/DicomSCP, LightJack05/AnonKey-Backend (MIT).
- Limits: environment checks are followed only through if/else on IsDevelopment/IsProduction/IsStaging, not helper methods or
  compound conditions; values from configuration are not judged; Startup.cs's Configure is read the same way.
- Not done: cookie options (SameSite/Secure/HttpOnly), antiforgery, authorization fallback policy, rate limiting policies, Kestrel
  limits, Data Protection key storage.
- Lesson again: a `\b` written through a shell heredoc became a literal backspace in a regex; the test caught it. Keep writing
  scripts with the file tool.

### Follow-ups to Angular SSR security

- Shipped 2026-11-12: `ngssr-tools.html` (`/ssr`). Sources: angular.dev's security guide (SSRF, allowedHosts, trustProxyHeaders,
  NG_ALLOWED_HOSTS / NG_TRUST_PROXY_HEADERS) and SSR guide (maxResponseBodySize, transfer cache options) in angular/angular adev
  (0118dc6); @angular/ssr in angular/angular-cli (c4028e8): app-engine.ts (engine and angular.json hosts merged; "*" warns),
  node app-engine.ts (options before environment), common-engine.ts (deprecated since v22; environment before options),
  validation.ts (hosts compared with URL.hostname, so ports never match and IPv6 keeps brackets); GHSA-x288-3778-4hhx
  (CVE-2026-27739) for the fixed versions 21.1.5, 20.3.17 and 19.2.21.
- Real data: 387 files from six GitHub searches (247 code files, 76 angular.json, 64 package.json), none refused. 69 still use
  CommonEngine, 26 trust every proxy header, 24 cache responses to authorised requests into the page, 6 allow every host, and 53
  package.json files pin or allow @angular/ssr versions before the CVE-2026-27739 fix. Fixtures: the CLI's own server.ts template,
  ifuyun/ifuyun.com and AhsanAyaz/ngx-device-detector (MIT).
- Fixed during the run: "[::1]" was reported as not a host name (URL.hostname keeps the brackets); hosts set from a variable no
  longer also produce "no allowedHosts"; package.json alone no longer produces the allowedHosts note; the no-fix message named 18.x
  for every old major.
- Not done: evaluating values held in variables or environment files, `REQUEST`-based URL construction in app code (the advisory's
  second path), Express middleware order, server routes' render modes, and CSP for SSR (autoCsp is the angular.json checker's).

### Follow-ups to MCP authorization discovery

- Shipped 2026-11-11: `mcpauth-tools.html` (`/mcpauth`). Rules from the MCP specification 2026-07-28 read in
  modelcontextprotocol/modelcontextprotocol (0b22bfe): authorization/index.mdx (canonical server URI, scope selection, refresh tokens,
  token requirements, iss validation), authorization-server-discovery.mdx (protected resource metadata, discovery order),
  client-registration.mdx (Client ID Metadata Documents, deprecated DCR) and security-considerations.mdx (HTTPS, PKCE S256, OIDC must
  list code_challenge_methods_supported); RFC 9728 §1.2, §2, §3.1, §3.3 and §5.1 from rfc-editor.org.
- Real data, 11 November: 12 public MCP servers' 401 challenges, protected resource metadata and authorization server metadata
  (GitHub, Linear, Notion, Stripe, Sentry, Atlassian, Asana, PayPal, Vercel, Supabase, Canva, Zapier). Linear and Notion are clean.
  Asana's resource names the host while its endpoint is /sse, and Vercel's has a trailing slash: both fail RFC 9728 §3.3's exact
  match for metadata found through resource_metadata. GitHub has neither metadata-document nor dynamic registration. Atlassian's 401
  has no resource_metadata and neither well-known URL answers. Nine of the eleven with metadata send no scope in the challenge; six authorization servers do not advertise the iss parameter.
- Not done: fetching (the CSP forbids it, and a proxy would need a backend), Client ID Metadata Document validation (the client's own
  JSON: client_id equals its URL, redirect_uris), signed metadata (RFC 9728 §2.2), DPoP, and scope-challenge (403 insufficient_scope).

### Follow-ups to Functions in-process to isolated

- Shipped 2026-11-11: `isolated-tools.html` (`/isolated`). Rules from Microsoft Learn read in MicrosoftDocs/azure-docs (fbf9102):
  migrate-dotnet-to-isolated-model.md (ms.date 2026-09-14) with its includes (the .NET 10 project file with `Azure.Functions.Sdk/1.0.0`
  and the example's package versions, the package replacement table, Program.cs, JSON serialization, HTTP stream I/O, the slot-swap
  order and AZFD0013), dotnet-isolated-in-process-differences.md (IBinder, HTTP types, out/IAsyncCollector) and
  dotnet-isolated-process-guide.md (Azure.Functions.Sdk, worker minimums per target). Functions 1.x detection from
  migrate-version-1-version-4.md.
- Real data: 401 files from five GitHub searches (271 C# files, 93 projects, 37 local.settings.json), none refused. 93 projects still
  build with Microsoft.NET.Sdk.Functions, 49 are not on the 4.x runtime, 80 out of support by target; 98 code files take an ILogger
  parameter, 65 write through IAsyncCollector, 3 use IBinder. Fixtures: Microsoft's own guide example, christopheranderson/pxdraw (a
  Functions 1.x app) and the Azure OpenAI extension's legacy FilePrompt sample (both MIT).
- Fixed during the run: local.settings.json from Python, Node or Java apps was told it needs "dotnet-isolated" (now a Note that the
  retirement does not apply); long tokens in findings made the page scroll sideways at 375px (fixed for every tool in style.css by the review that night).
- Not done: rewriting code (the .NET Upgrade Assistant does that), per-binding attribute parameter changes (each binding's reference
  page), C# script (.csx) apps, host.json changes beyond the Service Bus 4.x note (the host.json checker covers the file).

### Follow-ups to NuGet restore settings

- Shipped 2026-11-09: `restore-tools.html` (`/restore`). Rules from NuGet's docs source (NuGet/docs.microsoft.com-nuget 2c5fff2):
  Auditing-Packages.md (NuGetAudit, NuGetAuditMode with `all` from net10.0 and `direct` before, NuGetAuditLevel, NU1900-NU1905,
  NuGetAuditSuppress "a last resort", the conditional audit-pipeline pattern and WarningsNotAsErrors advice),
  Central-Package-Management.md, Package-References-in-Project-Files.md (lock files, locked mode, floating versions) and the NU1008,
  NU1010, NU1011 and NU1604 pages. `dotnet msbuild -getProperty` from the MSBuild command-line reference.
- Real data: 398 MSBuild files from five GitHub searches (one deliberately for `NoWarn NU1903`, so that count is not a base rate).
  51 hide high or critical audit warnings with NoWarn, 17 turn NuGetAudit off, 31 get `direct` by default on pre-.NET 10 targets and
  10 set it explicitly, 10 raise the level to high or critical, 82 suppress advisories, 89 have TreatWarningsAsErrors without the audit
  codes excepted, and 15 use the conditional audit-pipeline pattern (Azure Functions' own repositories among them).
- Fixed during the run: an old-style ProjectReference's nested `<Project>{GUID}</Project>` was taken for a second file;
  `NuGetAuditSuppress Include="a;b"` is two items; "has no Version" is only a Note when Central Package Management may be on in a file
  not pasted.
- Limits: MSBuild is not evaluated (Conditions are shown, not tested; imports, Choose/When and the SDK's own props are not read), and
  several project files pasted together are read as one. packages.config is refused.
- Not done: reading `packages.lock.json` itself (format versions, a lock file out of step with the project), `GlobalPackageReference`
  checks, NU1507 (needs nuget.config: that tool's job) and `auditSources`.

### Follow-ups to package-lock.json for npm 12

- Shipped 2026-11-09: `lockfile-tools.html` (`/lockfile`). Rules from npm/cli v12.2.2: the npm-install-scripts and package-lock.json
  docs, the allow-git / allow-remote / allow-scripts definitions (workspaces/config definitions.js), 12.0.0's release notes, and
  arborist's `script-allowed.js` (ported: identity from the registry URL via version-from-tgz, bare names and exact versions joined by
  `||`, ranges/dist-tags/aliases ignored, deny wins, bundled never runs), `unreviewed-scripts.js` (links, workspaces and bundled
  skipped) and `install-scripts.js`.
- Real data: 282 lockfiles from GitHub (132 Angular projects) and 131 package.json files with `allowScripts`. 232 lockfiles have
  install scripts; npm 12 would skip 915 packages' scripts across them, 608 in the Angular projects alone (esbuild, @parcel/watcher,
  lmdb, msgpackr-extract and fsevents come mostly through the Angular CLI's build tooling). 137 have a git dependency that `allow-git=none`
  refuses. The 131 policies hold 258 pinned keys, 51 name-only, 19 denials and 1 git key, and no range keys npm would ignore.
- Limits: the lockfile says a package has install scripts, not what they run (the registry's packument does); `prepare` for git
  dependencies is assumed; `.npmrc` (allow-scripts, ignore-scripts, allow-git=root) is not read; packages that npm skips on this
  platform (os/cpu) are shown with "darwin only" and the like but still counted.
- Not done: yarn.lock and pnpm-lock.yaml (pnpm's `onlyBuiltDependencies` is the same idea), the root package's own preinstall (now run
  before dependencies), and comparing two lockfiles.

### Follow-ups to the sshd_config checker

- Shipped 2026-11-09: `sshd-tools.html` (`/sshd`). Keyword table (which keywords exist, which a Match block allows, deprecated
  names and aliases) from openssh-portable's `servconf.h` at 1d28115; parsing rules (first value wins, Match to the next Match or end
  of file, global keywords in a Match are fatal, unknown keywords are fatal, `found` for SetEnv/AuthorizedKeysFile/PermitOpen means
  first line only) from `servconf.c`; defaults and algorithm lists from sshd_config(5) for OpenSSH 10.6; UsePAM from the portable
  manual; DSA removal and the 10.0 modp change from the release notes; CVE-2026-123158's conditions from Alpine's advisory.
- Real data: 585 sshd_config files from GitHub parse (79 templates). 197 accept passwords with PAM off (the SSHole shape on musl),
  125 have PermitRootLogin yes, 18 PermitEmptyPasswords yes, 83 put Include before the auth settings it can override, 61 still list a
  DSA host key, 30 leave keyboard-interactive on with PAM after turning PasswordAuthentication off, 8 repeat a keyword with a different
  value (Bryce-MW/EVIX-config's PasswordAuthentication yes on line 123 never applies; OsbornePro's template turns
  KbdInteractiveAuthentication off too late).
- Judged against 10.6's lists only. An older sshd (Ubuntu 22.04's 8.9) does not know the ML-KEM names and has older defaults; a
  version picker would need each release's lists. Distribution-patched keywords (DebianBanner, GSSAPIKeyExchange) are reported as
  unknown with that caveat.
- Not done: evaluating Match criteria against a test connection (sshd -T -C does that), following Include, PermitOpen/ChannelTimeout
  syntax, AuthorizedKeysCommand ownership, and the client's ssh_config (refused by name).

### Follow-ups to tsconfig.json for Angular

- Shipped 2026-11-09: `tsconfig-tools.html` (`/tsconfig`). Sources: TypeScript 6.0's announcement (devblogs, 23 March: `strict` on by
  default, the deprecation list, `ignoreDeprecations: "6.0"`, "TypeScript 7.0 will not support any of these"); angular.dev's compiler
  options and template type checking pages (angular/angular 934673b: `strictTemplates` default true, `strictInjectionParameters`
  "recommended value is true, but the default value is false", basic mode's limits); the CLI's `ng new` tsconfig template
  (angular/angular-cli f3d9ef6), which omits `strict` and `strictTemplates` because both now default on; TypeScript-Website's
  tsconfigRules for the nine strict-family flags. The page asks TypeScript 6 or 5 (ngversion-tools' table: Angular 22 needs 6.0,
  21.2 accepts 5.9 or 6.0).
- Real data: 155 Angular tsconfig.json files from GitHub; 137 parse (the rest are templates, .ts/.ejs sources and API error bodies).
  73 set `downlevelIteration`, an error on TypeScript 6; 20 use `moduleResolution: node`; 9 `baseUrl`; 35 still carry
  `fullTemplateTypeCheck`. bluehalo/ngx-leaflet-markercluster has already moved to TypeScript 6 and silences `baseUrl` with
  `ignoreDeprecations`. Fixed during the run: a list of deprecations was cut at six; every one is now named.
- Not done: merging `extends` chains (one file at a time; `tsc --showConfig` is suggested, and it omits angularCompilerOptions),
  `types` (TypeScript 6 defaults it to `[]`), `rootDir`, and the `extendedDiagnostics` options.
- Considered and dropped tonight: a Foundry/Azure OpenAI deployment checker against Microsoft's model retirement schedule. The schedule's
  source is not in a public repository (MicrosoftDocs/azure-ai-docs is not public), so its data would have to be scraped from a page
  the link checker often times out on, and refreshed every morning. Reconsider if Microsoft publishes the schedule as data.

### Follow-ups to OpenAPI to API Management

- Shipped 2026-11-09: `openapi-tools.html` (`/openapi`). Rules from Microsoft Learn's "API import restrictions and known issues",
  read in its source (MicrosoftDocs/azure-docs `articles/api-management/api-management-api-import-restrictions.md`, 4a74bf2), and
  ASP.NET Core's OpenAPI version docs (dotnet/AspNetCore.Docs e0756e5): .NET 10 writes 3.1 and .NET 11 writes 3.2 by default, set with
  `options.OpenApiVersion`. API Management lists 2.0, 3.0.x up to 3.0.3 and 3.1 import-only, so 3.2 is a Check from tomorrow's
  release on. YAML comes from `ActionsWorkflow.parse`, loaded rather than copied.
- Real data: 200 documents from GitHub code search (120 YAML-heavy, 80 JSON/Swagger 2.0); 184 parse, 3,519 operations. Refusals: JSON
  Schema files and templates that are not OpenAPI, two failed downloads, and two real YAML files whose plain keys contain quote
  marks (`Inflected forms of "United States" in Russian:`), which the shared Actions YAML parser does not accept. That is a parser
  limit, also in the Actions checker; fixing it means changing a shared file and bumping every token. Checked by hand: tsoa's
  `/user/authenticate` reuses `RegisterUser` (fixture); go-swagger output with `$ref`s to a `#/responses` section it never defines;
  Azure-Samples' AI gateway accelerator imports Document Intelligence's spec with four self-referencing schemas, so "doesn't support
  recursion" cannot mean the import fails, and the finding says so. API Management's own exports carry apiKeyHeader/apiKeyQuery
  schemes; they get a Note, not the "security ignored" Check.
- Not done: the 128-character API URL limit (Learn's wording is ambiguous about which URL), WSDL and WADL, x-ms-paths semantics,
  full OpenAPI schema validation, and comparing two versions of a document to predict which operations a re-import deletes (a
  possible next slice: paste old and new).

### Follow-ups to the nuget.config checker

- Shipped 2026-11-09: `nuget-tools.html` (`/nuget`). Rules from NuGet's own docs, read in their source (NuGet/docs.microsoft.com-nuget
  2c5fff2, 30 October): the nuget.config reference (sources, `allowInsecureConnections`, `disableTLSCertificateValidation`,
  credentials, `_x0020_` names, apikeys, trustedSigners, `%VAR%` but never `$VAR`), Package Source Mapping (patterns "Must end with a
  *", exact keys, shared patterns "not recommended", metadata commands still query every source, the global packages folder bypass),
  security best practices (`<clear />`, dependency confusion), NU1302/NU1803 and NU1507. XML comes from `ApimPolicy.parse`, loaded
  rather than copied; its "policy" wording is rewritten for this page.
- Real data: 415 nuget.config files from GitHub code search; 406 parse, and the 9 refusals are fragments, API error bodies, an
  element name with `@` (not XML; NuGet refuses it too) and a truncated value. Checked by hand: NuGet/NuGet.Client maps packages to a
  source "VS" that its `<clear />`ed file never defines; dotnet/systemweb-adapters maps `"*"` to all six feeds; 40 files carry a
  literal ClearTextPassword. Fixed during the run: HTTP to localhost/127.x/[::1]/host.docker.internal is a Note, not a Risk; one
  finding for all shared patterns (NuGet.Client had seven); `%VAR%` API keys are not flagged; a near-miss mapping key no longer counts
  its patterns for the source. dotnet/systemweb-adapters and dotnet/interactive-window (MIT) are fixtures.
- Not done: merging user/machine configs (only one file is seen), `auditSources` (NU1905), `fallbackPackageFolders`, proxy settings,
  trusted signer certificate details, and testing a package list against the mapping (that needs `dotnet list package
  --include-transitive` output: a possible next slice). A `%VAR%` source URL counts as neither remote nor local.

### Follow-ups to the dependabot.yml checker

- Shipped 2026-11-07: `dependabot-tools.html` (`/dependabot`). Rules from GitHub's Dependabot options reference, read in its
  source (github/docs `content/code-security/reference/supply-chain-security/dependabot-options-reference.md`, 92ac1df, 4 November):
  required keys and intervals, ecosystem values, `directories` globs only, the separate fixed limit of 10 for security updates,
  `insecure-external-code-execution` (bundler, mix, pip; "could allow a compromised package to steal credentials"), cooldown (a 3-day
  default, never for security updates, semver-*-days not for docker/actions/helm/…), ignore applying to security updates too (the
  section's security-updates icon), target-branch, and registry auth "stored securely and referenced". YAML comes from
  `ActionsWorkflow.parse`, loaded rather than copied.
- Real data: 147 committed dependabot.yml files from GitHub code search. All parse. Each finding kind was checked by hand on samples:
  nextcloud/news has a real `interval: "docker"` that Dependabot would reject; basecamp/fizzy's bundler entry uses a registry with
  `insecure-external-code-execution: allow`, which its own zizmor suppression comment (`dependabot-execution`) also flags. The first
  pass gave one finding per ignored dependency (118 for dotnet/aspnetcore) and per `open-pull-requests-limit: 0` entry; both are now
  one finding. dotnet/aspnetcore and dotnet/extensions (MIT) are fixtures.
- Not done: `allow` rules, `groups` (`applies-to: security-updates`), `multi-ecosystem-groups`, `exclude-paths`, `versioning-strategy`,
  GHES-only intervals, and whether the directories exist.

### Follow-ups to the ng version checker

- Shipped 2026-11-07: `ngversion-tools.html` (`/ngversion`). Rules read that day from Angular's own code: angular-cli
  `packages/angular/cli/bin/version.js` and `ng.js` (f52fb53; the Node.js rule is ported line for line and tested case by case),
  angular `packages/compiler-cli/src/typescript_support.ts` (the TypeScript error message), and npm metadata (exact `@angular/core`
  peers on every framework package; `@angular/build` N requires `@angular/compiler-cli` ^N).
- **The per-minor table (Node, TypeScript) is in `ngversion-tools.js` and needs a row for each new Angular minor.** Get it with:
  `npm view @angular/core@<x.y> engines peerDependencies` and `npm view @angular/compiler-cli@<x.y> peerDependencies`. Until a row
  exists, the tool says the minor is not in its table rather than guessing. angular.dev's compatibility table (last changed 15 July
  2026) had no 22.1/22.2 rows and is narrower than the packages for 21.2 (TypeScript <6.1, not <6.0) and Node (>=24, not ^24); the
  packages are what Angular enforces, so they win.
- Real data: 60 `ng version` outputs from angular/angular-cli and angular/angular issues since May 2026 (both layouts, CLI 20 to 22).
  All parse; five were header-only (ng run outside a project), which the tool says. One had Node 25, which the CLI's rule calls
  untested-but-runnable. Not kept as fixtures (issue text). The fixture is a real CLI 22.2.4 run in a throwaway project with
  `@angular/common` one patch behind; npm refused that install with ERESOLVE until `--legacy-peer-deps`.
- Not done: Angular Material/CDK versions (their own major must match), zone.js ranges, yarn/pnpm-specific output.

### Follow-ups to installed .NET runtimes

- Shipped 2026-11-06: `runtime-tools.html` (`/runtimes`). Sources read that day: the .NET support policy ("need the latest
  patch update installed to qualify for support"; cumulative patches on Patch Tuesday; self-contained apps patch themselves),
  Learn's version selection (framework-dependent apps use the latest patch installed; rollForward Disable binds exactly) and
  Learn's removal page ("you only need the latest SDK and latest patch version of the runtimes"; Apps & features, the Visual
  Studio Installer for VS-owned versions, the .NET Uninstall Tool).
- Depends on the radar's `.NET N` rows carrying the latest patch in `version` (8.0.33, 9.0.22, 10.0.14 that day, matching the
  support policy page). If the morning run ever stores something else there, patch checks go quiet rather than wrong: only
  a parseable x.y.z of the same major is used.
- Real data: this machine's `dotnet --info` (fixture) and 42 `dotnet --info` outputs from dotnet/runtime and dotnet/sdk issues
  since June 2026. Two had their `[path]` trimmed and were refused on the first pass; paths are now optional (a bare SDK
  version only under the "SDKs installed" heading).
- Not done: which CVEs each missing patch fixes (dotnet/core's releases.json has them, but the CSP blocks fetching it, and a
  copy would need its own refresh); SDK patch levels (the radar has none); the x86/arm64 "other architectures" installs that
  `--info` names but does not list.

### Follow-ups to coding agent permissions

- Shipped 2026-11-05: `agent-tools.html` (`/agent`). Sources read that day: Claude Code's permissions page (modes and the
  bypassPermissions warning; `Bash`/`Bash(*)`; everything before the first `*` limits the rule; `:*` only at the end; tool-name
  globs in allow rules are skipped unless after `mcp__<server>__`; `command:` parameter rules ignored; runners such as npx and
  docker exec match whatever follows; deny rules match command text, not the program; WebFetch bare vs `domain:*`), its settings
  page (strict JSON; bypassPermissions/auto from project or local files ignored since v2.1.257) and settings reference index
  (enableAllProjectMcpServers, apiKeyHelper, hooks, env, skipDangerousModePermissionPrompt); the schemastore schema (no top-level
  defaultMode; `delegate` is a mode); VS Code's approvals page (vscode-docs ff8e923: global auto-approve, terminal rules, false
  asks rather than blocks, best-effort not a boundary, URL request/response approvals, the Claude agent skip setting) and the 1.104
  release notes (chat.tools.autoApprove renamed with no migration).
- Real data: 79 committed `.claude/settings.json` and 40 `.vscode/settings.json` files from GitHub code search. Every file parsed.
  The first pass flagged `CLAUDE_CODE_TOTAL_TOKENS_REMINDER: "off"` as a secret because of its name; values under 12 characters
  and `${VAR}` references are now skipped. Three MIT files are fixtures, with contributors' user names in local paths scrubbed.
- The program classes (runs anything, network, destructive, subcommands) are this site's judgement from what each program does,
  not a vendor list; the docs only name runners (npx, docker exec, direnv, devbox, mise) and `git -c`. Keep them small.
- Not done: Codex `config.toml` (TOML), managed settings, `sandbox.*` beyond the deny note, `ask` rules, PowerShell-specific
  wrappers, Cursor and Windsurf settings.
- Rejected: a Note on every file that does not deny reading `.env`. Claude Code reads the working directory without asking, but
  most real files would get it, and the hardening checklist already carries that advice.

### Follow-ups to the Service Bus entity checker

- Shipped 2026-11-05: `servicebus-tools.html` (`/servicebus`). Learn pages read that day: message-transfers-locks-settlement
  (default lock 1 minute, maximum 5), service-bus-dead-letter-queues (max delivery 10 by default; no DLQ cleanup; TTL not
  observed in the DLQ; paths; TDLQ), message-expiration (default TTL TimeSpan.MaxValue, Basic 14 days; expired messages dropped
  unless dead-lettering on expiration; topic TTL wins if smaller; auto-delete minimum 5 minutes, not stopped by CanNotDelete),
  duplicate-detection (window 20 s to 7 days, default 10 minutes; throughput; MessageId+PartitionKey when partitioned),
  service-bus-auto-forwarding (no receivers on the source; destination full/disabled/deleted → source DLQ; four hops; sessions
  can't be a source; don't auto-delete a destination), message-sessions (one expired message expires the session) and
  entity-suspend (status meanings per entity kind).
- Real data: 117 queue/topic/subscription responses from the Azure CLI's test recordings (`Azure/azure-cli`,
  `command_modules/servicebus/tests/latest/recordings`, commit 1dd7524). The first pass called a forwarding chain that simply
  ends a loop; fixed, and the fixture keeps the last response per entity so it stays fixed.
- Not done: .NET TimeSpan durations (`00:01:00`, as Service Bus Explorer and the .NET admin client print them), Bicep, the
  namespace (tier, local auth, network rules, minimum TLS), subscription rules and filters, `enableExpress`. The Basic tier's
  limits (no sessions, duplicate detection or forwarding; 14-day TTL) need the namespace's tier, which an entity does not carry.
- Rejected: a Note on every entity whose messages never expire. It is the default on Standard and Premium, so it would be on
  nearly every paste; the table shows "never" instead.

### Follow-ups to the angular.json checker

- Shipped 2026-11-05: `ngjson-tools.html` (`/ngjson`). Sources read that day: angular.dev's workspace configuration
  (optimization, sourceMap with its "deployment must not serve them" warning, sourcesContent), build (budget types; initial
  defaults 500kb/1mb; allowedCommonJsDependencies), build-system migration (browser builder deprecated; ng update @angular/cli
  --name use-application-builder; output moves to dist/<project>/browser) and security (AOT in all production deployments;
  autoCsp: scripts only, not with SSR, frame-ancestors via header).
- Tried on five real workspaces from GitHub (realworld example app, angular2-hn, angular-elements-dashboard, two SSR apps):
  the findings matched each file by hand. Only angular2-hn (MIT) is kept as a fixture; the realworld app has no clear licence.
- Code review 2026-11-05 fixed the merge rule against Angular's own source (`node-modules-architect-host.ts`,
  `getOptionsForTarget`): a shallow spread, and with no `defaultConfiguration` **no** configuration at all, not production.
  A missing named configuration throws ("is not set in the workspace"). Recheck that file if the checker's merge is touched.
- Not checked: the Angular version (package.json, which the project checker reads), serve/test targets, `i18n`, and whether
  a `server` entry with `outputMode: "static"` counts as SSR for autoCsp (angular.dev says "server-side rendering"; the tool
  stays quiet rather than suggest autoCsp there).
- Rejected: flagging `outputHashing` other than "all", or `namedChunks: true`, in production. angular.dev does not call either
  wrong, and both have legitimate uses (a CDN with its own cache keys, readable chunk names in error reports).

### Follow-ups to the MCP tool definitions review

- Shipped 2026-11-05: `tooldefs-tools.html` (`/tooldefs`). Rules from the MCP 2026-07-28 tools page (name rules, inputSchema,
  x-mcp-header constraints and "SHOULD NOT mark sensitive parameters"), the schema page's ToolAnnotations (defaults:
  readOnlyHint false, destructiveHint true, idempotentHint false, openWorldHint true; "hints", untrusted), Microsoft's MCP
  security guide MCP03 (tool poisoning: hidden or obfuscated instructions in descriptions and schemas; any change should go back
  for review) and OWASP's community page. The MCP security best-practices page does not cover tool poisoning (checked).
- Tested against 133 real tools from github/github-mcp-server's `__toolsnaps__` (commit 3366807): the first run called
  "repository_ruleset_read" a write ("set" inside "ruleset", a /i flag defeating the camelCase boundary), fixed by splitting
  names into words. 51 of those tools are a regression fixture (MIT, notice in the file).
- Severity is deliberately split: only "ignore other instructions", "keep this from the user", invisible/tag characters and a
  sensitive x-mcp-header are Risks. `<IMPORTANT>` blocks, URLs with "send/upload", conversation references and credentials
  file names all appear in honest descriptions, so they are Checks.
- Not done: tool *results* (the OWASP page's main case; they arrive at call time, not in tools/list), prompts and resources
  lists, and cross-server shadowing (needs every server's list at once). Add prompts/list when someone has one to check.

### Follow-ups to "Moving off .NET 8 and 9"

- Shipped 2026-11-05: `dotnet-upgrade.html` (`/upgrade`), 17 breaking changes from Learn's .NET 9/10, ASP.NET Core 10 and
  EF Core 9/10 lists, each read that day, chosen for a containerised ASP.NET Core API on SQL Server. Static HTML, no content
  file: these pages do not change once the release ships. Linked from the home footer and the radar's closing note.
- In site search since 2026-11-05: each change is a result in a "Pages" group, linked to its id (as are the About page's
  sections, whose headings got ids that day).
- Not done: ASP.NET Core 9's own list (nothing in it stood out for an API on the index read), Blazor and MAUI changes, and
  .NET 11 (STS, launching 10 November). Revisit the footer link once .NET 8 and 9 have been out of support for a few months.
- 2026-11-15: the opening still said .NET 8 and 9 "leave support" on 10 November, five days after they had. It now says they
  left, that .NET 10 LTS is the target, and that .NET 11 (STS, released the same day) shares its 14 November 2028 end date
  (dotnet.microsoft.com support policy, read that day). .NET 11's own breaking changes are still not on the page: add a section
  from Learn's .NET 11 breaking-change list if readers move straight to 11. Dated prose like this needs a look whenever a
  radar date passes; the radar itself now says "Support ended" for a past date.

### Follow-ups to the vulnerable packages report

- Shipped 2026-11-05: `audit-tools.html` (`/audit`). Reads `dotnet list package --vulnerable` (JSON and table), NU1901–NU1904
  warnings anywhere in a log (Azure Pipelines/GitHub `##[warning]` prefixes and MSBuild's trailing `[project]` included), and
  `npm audit --json` v2. Fixtures in `scripts/fixtures/audit/` are real output from a throwaway project (dotnet 10.0.202;
  npm lock-file only, `--ignore-scripts`). Steps are from Learn's "Auditing package dependencies" (updated July 2026) and
  npm's `npm audit` page, read that day.
- NuGet output names advisories only by GHSA URL: no CVE id and no fixed version, so the report cannot say "CISA lists this"
  or "fixed in X" for NuGet. The page says so. Mapping GHSA to CVE needs GitHub's API, which the CSP rightly blocks.
- Not done: `npm audit` text output (no stable shape), pnpm/yarn audit, `dotnet package update --vulnerable` dry runs, and
  Dependabot alert exports. Add one when someone pastes it.
- Seen while making the fixtures: on net10.0, a direct `System.Text.Json` 8.0.0 reference gets NU1510 ("will not be
  pruned… likely unnecessary") alongside its audit warnings. Learn's NU1510 page (read the same day for the upgrade page)
  says such a package "had no effect on the build output". The report could add a Note when a log shows both NU1510 and an
  audit warning for the same package; not done yet.

### Follow-ups to the Functions host.json checker

- Shipped 2026-11-02: `hostjson-tools.html` (`/hostjson`). Sources read that day: Learn's host.json reference (updated June
  2026), Extension bundles (4.x Active; 3.x, 2.x, 1.x Deprecated), the scale page's timeout table (revised September 2026:
  Consumption 5 default / 10 maximum, every other plan 30 / unbounded, 230 s for HTTP) and the error-handling page (retry
  policies are per function, not host.json). Override names reuse `AppSettings.flatten`, loaded from appsettings-tools.js.
- A top-level `http`/`queues`/… section is reported as "not read" from Learn's layout (binding settings live under
  `extensions` in 2.x+); not run against the real host, which the sandbox cannot start.
- Not done: the binding settings inside `extensions` (Service Bus `maxConcurrentCalls`, queue `maxDequeueCount`, HTTP
  `routePrefix`; each has its own Learn page), Durable Functions settings, `local.settings.json`, and the 1.x host.json
  schema itself (refused only by the missing version). Add one when someone pastes a file that needs it.
- Rejected: a bundle-to-extension-version table (which Service Bus or Cosmos DB extension each 4.x bundle carries). It moves
  with every bundle release and the bundle's own `extensions.json` is the source.

### Follow-ups to the global.json SDK resolver

- Shipped 2026-11-02: `sdk-tools.html` (`/sdk`). Rules from Learn's "global.json overview" (revised March 2026), read that
  day, including Learn's own examples as test cases. Policy names are matched without case; an unknown one is reported
  as an error rather than guessed. The chosen SDK's major goes through `ProjectTools.support`.
- Checked against the real host in the 2026-11-02 review: 16 global.json files run with `dotnet --version` on this
  machine's only SDK (10.0.202, hostfxr 10.0.6) are now test cases. That found one wrong rule: an invalid version or
  unknown policy does not stop dotnet; hostfxr ignores the whole sdk section (visible only with `COREHOST_TRACE=1`) and
  uses the latest SDK, previews included. Multi-SDK cases (bands, previews) still rest on Learn's table.
- Not done: the directory search (which global.json applies), `paths` contents, Visual Studio's prerelease default, and
  `msbuild-sdks`. Runtime roll-forward (`RollForward` in a project or runtimeconfig.json) is a different mechanism.

### Follow-ups to the hardening checklist's AI coding agent items

- Shipped 2026-11-02: five items in the existing "AI and MCP" area (now 8): approvals and no global auto-approve,
  restricted mode for unreviewed repositories, sandboxed agent commands, manual approval for edits to secret files, MCP
  servers from trusted providers. Sources read that day: VS Code's "Security considerations for AI" page (anchors
  `_approvals-and-review`, `_trust-boundaries`, `_recommended-security-baseline` checked in its HTML) and Claude Code's
  security page (`#mcp-security`). Kept in the existing area rather than a new one: they are the same reader's AI setup.
- Not done: GitHub Copilot coding agent (cloud) settings such as its firewall and branch rules, and Cursor/Windsurf
  equivalents. Add from the vendor's own docs when someone uses them.
- Rejected: a checker tool for Claude Code `settings.json` / VS Code auto-approve settings. The checklist says what to set;
  a tool would need each product's whole permission-rule syntax, which changes monthly.

### Follow-ups to the hardening checklist's Containers area

- Shipped 2026-11-02: four items (non-root user, pinned and rebuilt base images, no secrets in ARG/ENV/copied files,
  the smallest .NET image that works), each from Docker's best practices or build secrets page or Learn's .NET container
  images page, read that day. Area added to check.mjs's AREAS; the Dockerfile checker links to the checklist.
- Not done: image vulnerability scanning (Defender for Containers or a registry scanner) and Kubernetes
  securityContext items. Add from Microsoft Learn when someone deploys to AKS.
- The weekly page now carries each exploited story's soonest CISA due date and sorts by it, as the patch list does;
  the copied note adds "(CISA due …)". A story listing three CVEs shows the earliest (the Ivanti zero-day's 16 October).

### Follow-ups to the Angular security scan

- Shipped 2026-11-01: `angular-tools.html` (`/angular`), the first Angular-specific tool. Every rule comes from
  angular.dev's security guide (anchors checked that day). Angular's own security examples (adev's bypass-security and
  inner-html-binding) give the two expected Risks for variable values and nothing else.
- It reads patterns line by line, so it cannot follow a value from where it is read to where it is trusted: a trust call
  on a variable is a Risk even when the variable is safe. That is stated on the page. A call split across lines (the
  argument on the next line) is judged on the first line only, so it is treated as not fixed.
- Rejected: flagging every ElementRef or [innerHTML] binding. Angular sanitizes [innerHTML], and ElementRef is common
  and harmless on its own; only the writes that skip sanitization are reported.
- Not done: angular.json (`security.autoCsp`), the CSP itself (the security headers tool checks it), and SSR-specific
  advice (trusted proxy headers).

### Follow-ups to the Dockerfile checker

- Shipped 2026-11-01: `docker-tools.html` (`/docker`). Sources read that day: Docker's building best practices (anchors
  checked), the build checks reference and its SecretsUsedInArgOrEnv page, the build secrets page, and Learn's .NET 8
  breaking changes for the 8080 port and the `app` user. Radar dates come from `ProjectTools.support`, exported from
  the project checker so both tools read versions the same way.
- Tried on nine of dotnet/dotnet-docker's sample Dockerfiles (.NET 11, SHA-free tags, `USER $APP_UID`, port 8080): no
  findings, as they follow the guidance. A VS Code dev-container Dockerfile gets the root Check, which is fair: dev
  containers often run as root on purpose.
- Not done: `.dockerignore` (CopyIgnoredFile needs it), Docker Compose files, Windows-container specifics, and the
  style-only build checks (casing rules). A base image's own default USER cannot be seen, so the root Check fires for
  images that already switch user (node's images do not; distroless "nonroot" tags do).

### Follow-ups to MCP server configs

- Shipped 2026-11-01: `mcp-tools.html` (`/mcp`). Reads VS Code's `servers` (mcp.json or settings' `mcp.servers`) and any
  `mcpServers` file (Claude Code `.mcp.json`, Claude Desktop, Cursor). Sources read that day: the MCP spec's security
  best practices for 2026-07-28 (local server compromise, HTTPS except loopback), its transports page (only stdio and
  Streamable HTTP), VS Code's MCP configuration reference (inputs, `${env:}`, sandbox) and Claude Code's MCP page
  (`${VAR}` expansion, SSE deprecated, a url with no type read as stdio).
- `jsonc.js` was extracted from the appsettings tool on its second use; both tools load it.
- Line numbers point at the first occurrence of the server name or key in the file, which is right for every config
  seen; a server named like an unrelated key elsewhere could be pointed one place early.
- Not done: Cursor- and Windsurf-specific fields, VS Code's `inputs` checks (a token input without `"password": true`),
  `envFile` contents (outside the paste), and anything about a server's tools (needs running it).

### Follow-ups to CISA KEV due dates

- Shipped 2026-11-01: `scripts/kev.mjs` writes `public/kev.json` (CISA's KEV entries for CVEs the stories name: added,
  due, ransomware use, product). The patch list shows the due date on each listed CVE, sorts exploited CVEs soonest due
  first, and treats a KEV listing as exploited by itself; the week page, search and the copy note agree. On its first
  day 10 of the brief's 17 CVEs were listed, including the Ivanti zero-day CVE-2026-104935 that no story marked.
- Rejected: making check.mjs fail when a KEV-listed CVE's story lacks `exploited`. Six older stories (the .NET Brotli
  update, the first PHP2Shell report) predate CISA's listing; flagging them would mean rewriting news that belongs to
  the morning run. A KEV entry marks the CVE per CVE instead.
- **Snapshot retention fixed (2026-11-01):** patch snapshots and backups retain validated KEV metadata for the CVEs
  they name. After archive pruning, badges, due-date ordering and ransomware notes survive; fallback lines say
  they are saved data and to check CISA for updates. Current entries replace saved values; absence clears a saved
  listing only when a current story still names that CVE and the catalog loaded successfully. Failed catalog loads
  preserve prior metadata. Older backups remain readable. Previously lost KEV data cannot be reconstructed locally.
- Not done: KEV `requiredAction` and `notes` text (long, and the story already says what to do), and a reminder in
  .ics form for due dates (federal deadlines are a priority signal for most readers, not their own deadline).
- If CISA is unreachable one morning, `kev.json` keeps yesterday's entries and the status page shows it late after 30
  hours. A new CVE in that day's news simply has no KEV line until the next refresh.

### Follow-ups to appsettings.json to app settings

- Shipped 2026-10-31: `appsettings-tools.html` (`/appsettings`). Flattening follows .NET's `JsonConfigurationFileParser`
  (read in dotnet/runtime main that day): comments and trailing commas skipped, keys case-insensitive, a second leaf value
  for a key throws "A duplicate key '…' was found", an empty object is null, an empty array is "". Names and the
  Linux period rule come from Learn's "Configure an App Service app". Tried on four real files (eShop WebApp and
  Identity.API, a microsoft-identity-web sample, and the aspnetcore Web API template, which is template source with
  `#if` lines and correctly refused).
- Values are written as the file has them (`true`, not .NET's `True`); both bind the same.
- Not done: the reverse direction (app settings JSON or `az … list` output back to appsettings.json), Container Apps
  and Functions `local.settings.json` formats, and App Service's separate Connection strings list (typed, prefixed).
  Add one when someone asks; the App Service JSON already works with `az webapp config appsettings set --settings @file`.
- Not done: merging appsettings.json with appsettings.{Environment}.json to show the effective values. Possible
  (same flattening, later file wins), but it needs two inputs, and showing which file set each value is the bigger part of the UI.

### Follow-ups to GitHub Actions workflows

- Shipped 2026-10-31: `actions-tools.html` (`/actions`). Own YAML subset parser (block/flow collections, block
  scalars, anchors and aliases; merge keys refused, as GitHub refuses them, per its September 2025 changelog). Findings
  from GitHub Docs' secure-use, script-injections and workflow-syntax pages and Learn's OIDC page. Tested against five
  real workflows (actions/checkout, angular/angular, dotnet/aspnetcore, microsoft/vscode, github/codeql-action): all
  parsed; Angular's CI had no findings.
- Untrusted-property list follows GitHub's suffix pattern (body, title, message, name, email, label, ref, head_ref,
  page_name, default_branch). `github.event.repository.*`, `.organization.*` and `.enterprise.*` matches are a Check, not a
  Risk: the repository's admins set those, but GitHub's list still includes them.
- Not done: composite actions and `action.yml` (refused with a message), Azure Pipelines YAML (different schema; the
  checklist's Azure DevOps item is also still open), `${{ }}` in `with:` inputs of arbitrary actions (whether that is
  injection depends on the action), and artifact poisoning in `workflow_run` (needs to know what the downloaded artifact
  is used for).
- Not done: the repository's default token setting and whether a workflow lockfile exists are outside the file; the
  page says so instead of guessing.
- Added 2026-11-14: a Note on any `pull_request_target` trigger about GitHub's 2 November changelog (blocked by default in
  public repositories from 2 December unless an Actions event policy allows it; brownouts 9 and 16 November). The tool
  cannot see whether the repository is public or which policy applies, so it stays a Note. Drop or reword it once the
  block is in force and the changelog is old news (early 2027).

### Follow-ups to Front Door WAF policies

- Shipped 2026-10-31: `waf-tools.html` (`/waf`). Custom rules as sentences in priority order with what happens next,
  managed rule sets, and Learn-sourced findings (custom rules, policy settings, DRS, service tag, rate limit, exclusion
  pages and the ARM reference, API 2026-04-01). Rule-set types are recognised by "DefaultRuleSet"/"BotManager" in
  `ruleSetType`, because no Learn page read today states the exact strings.
- Not done: Application Gateway WAF policies (different resource and rule semantics), Bicep input (paste the JSON
  from `az ... show` or the portal's JSON view), and per-rule DRS details (which rule IDs a disabled override turns
  off would need the 2.2 rule table, ~200 rows that change with each version).
- Not done: checking IP ranges in `IPMatch` values (overlaps, private ranges that never reach Front Door). The
  CIDR tool does the arithmetic; worth combining only if a real policy shows the problem.

### Follow-ups to the About page

- Shipped 2026-10-30: `about.html` ("How this brief is made"), linked from the news footer. Who writes the brief
  (AI agents; the changelog names each model), the story rules from `prompts/morning.md` in reader's terms, what the
  badges mean, and what stays in the browser (no cookies: checked with `curl -sI` on the live site; CSP 'self').
  It restates the prompt, so it can drift: AGENTS.md and morning.md now say to keep them in step, and a code review's
  "docs match code" step should read it.
- Not done: a corrections address. The site has no contact channel and publishing the owner's email is the owner's
  call. Add a line if the owner wants one.
- Rejected: an Angular version-compatibility check (TypeScript, RxJS, zone.js per Angular release) in the project
  checker. The truth is each release's peerDependencies, and it moves per minor: @angular/compiler-cli 21.0.0 wants
  TypeScript >=5.9 <6.0, 21.2.0 wants >=5.9 <6.1, while angular.dev/reference/versions still lists <6.0 for 21.2 and
  stops at 22.0.x. An embedded table would be stale within one Angular minor and the site cannot fetch the registry
  (CSP). `ng update` already reports it from the real packages.

### Follow-ups to API Management policies

- Shipped 2026-10-30: `apim-tools.html` (`/apim`). A tolerant parser (APIM accepts `condition="@(x.Get("a") == "b")"`
  and `<value>@(Body.As<JObject>())</value>`, which DOMParser refuses), the run order per section with choose
  branches and retry/wait/limit-concurrency bodies, `base` explained for the chosen scope, and findings each linked to
  the Learn page that says so (policy reference pages, set-edit-policies, the OWASP mitigation page, named values).
  Secrets reuse the Redact secrets rules; `{{named values}}` are blanked first, and redact-tools.js now treats an
  `@(`/`@{` expression as a computed value, not a secret.
- Not done: which sections and scopes each policy is allowed in. That needs every policy page's Usage block (about 60),
  and the portal already refuses a misplaced policy on save; worth it only for policies kept in APIOps repositories
  that never pass through the portal.
- Not done: merging several scopes into an effective policy (paste global, product, API and operation, see the
  result). The portal's Calculate effective policy does it from the real instance; a local version would need all four
  pasted and would still miss workspace and product-subscription rules.
- Not done: reading expressions (what `context.Variables["x"]` holds, typos in context members). A C# parser is out of
  scope; the expression is shown as written.

### Follow-ups to "This week"

- Shipped 2026-10-30: `week.html`, linked from the news footer. Stories published in the last seven UTC days
  from news.json and archive.json, exploited CVEs grouped per story, deadlines in 30 days, dates in 14, and
  a markdown note (titles and links only). On its first night it had only 6 stories: the 29 and 30 October
  morning runs had not happened, so most of the front page is older than a week.
- Not done: choosing the week (last week, a given Monday). The archive's week grouping covers history;
  add a picker only if someone wants a past week's note.
- Rejected: summaries in the note. A 22-story paste with summaries is too long for a chat; the links carry them.

### Follow-ups to site status

- Shipped 2026-10-29: `status.html`, one row per content file with its morning.md cadence (news and
  tips late after 30 hours, the radar after 8 days, the rest "as needed"), plus the latest change and
  code review from the changelog. On its first night it truthfully showed news and tips late: the
  29 October morning run had not happened by 21:00 UTC.
- Not done: last deploy time. Pages does not expose it to a static page without an API token,
  and the newest changelog entry is a close proxy (every run logs before deploying).
- Rejected: a status badge in the nav. The news page already warns when the news is stale, which
  is the only lateness a reader acts on; the rest is for the owner, who has the link.

### Follow-ups to "Coming up"

- Shipped 2026-10-29: `events.json` (.NET Conf 2026, Ignite 2026) plus the next Patch Tuesday,
  computed, on `events.html` and as three lines under the news. Dates came from the organisers'
  own pages (the .NET Blog post; Ignite's from the Moscone Center listing, since ignite.microsoft.com
  renders its dates in script). GitHub Universe (28-29 October) was left out: it ends today.
- Calendar downloads now cover each conference/launch and the computed Patch Tuesday.
  They are all-day entries covering the inclusive date range, with no alarm or subscription;
  the file points back to the source for session times. Support-deadline exports keep their
  existing two-week reminder. Calendar subscriptions need a separately maintained feed and
  are deferred until requested.
- Not done: support deadlines on the same list. The radar owns them: a separate calendar page of
  deadlines was rejected when the radar gained its Deadline grouping, as a copy of its data.
- Under the news, not above it: the controls are already the biggest cost on a phone.
- 2026-11-17: Azure OpenAI retirements from `models.json` joined the list (next 30 days, one row per date, linked to the
  Azure OpenAI deployments tool), on the home page, `events.html`, This week (14 days) and site search. On the first day the
  home page's three lines were gpt-chat-latest (today), Ignite and the seven o-series versions on 19 November, which pushed
  Patch Tuesday (8 December) to "All dates". If retirements of models nobody here uses start crowding out conferences, cap
  them at one home line or filter by the reader's stack (the stack catalog has no model entries yet); not done until it happens.

### Follow-ups to the deadline banner

- It shows three items. If `releases.json` ever carries a lot more, consider a threshold
  other than 30 days rather than a longer line.
- `deadlines.js` now has six pages (news, radar, week and three tools through `Deadlines.load()`); `pressing()` is used by
  the news page and week.js. Corrected in the 2026-11-02 review; nothing in it is unused.

### Follow-ups to "my stack"

- Stack selections now have Export stack / Import stack on the radar. Backups contain only
  catalog IDs; import previews recognized labels, new-selection counts and ignored old IDs,
  then merges after Apply. Existing selections survive; storage failures keep the old set.
  Async reads and previews are invalidated by picker edits or cancellation. No replacement
  import or cloud sync: Clear all is still the explicit way to start fresh.

- Storage failures now keep the previous selection and show a message in the picker.
  Damaged stored values are rejected; retired catalog IDs no longer activate Mine or
  inflate the selection count. Changes take effect only after storage succeeds.
- The picker lives on the radar page only. If it starts feeling buried, give it its own
  page — but do not duplicate it onto the news page; one picker, one place.
- `hits()` runs over every story on every render. Fine at 27 stories; if a morning run
  ever ships hundreds, memoise per story url.
- Possible next step: sort "affects you" stories to the top of the grid rather than only
  badging them. Deliberately not done tonight — reordering the page by a heuristic is a
  much bigger trust ask than adding a badge to it, and the badge should earn trust first.

### Keep the phone nav compact

- Tools hub search matches card titles, descriptions and explicit keywords (PEM, sha256,
  csproj, epoch and similar). Every word must match; filtering stays in the current visit.
  Add useful keywords to a new tool's card. The hub still works without JavaScript.
- 2026-11-01: the hub, at 29 cards, is grouped into Review for security (9), Azure and .NET (7) and Everyday
  formats (13), each a heading with a one-line description and jump links at the top. Search runs across all
  groups and hides a group left empty. Card titles became h3 under the group h2 (styled in tools.html, so the shared
  `article h2` rule and the URL inspector's h3s are untouched); search.html reads either. The meta description now
  describes the groups instead of listing ten tools. Not done: favourites or recently used tools (needs evidence
  that people return to the hub rather than to a tool's short address).
- Browser tools now share the Tools hub, leaving six main links. Before adding another
  main link, check 360px and 375px; do not shrink text further to force more links in.

### Changelog

- Entry titles link to the page a change lives on (optional `link`, 2026-10-28). 49 of 87 older
  entries were given one where the change is one page's feature; fixes, reviews and prompt
  changes have none, on purpose. Not linked to anchors inside a page (`#section`): ids are not
  stable and check.mjs could not prove them.
- Search matches titles, summaries, model and agent names; it intersects with model and
  New since last visit filters. Model counts remain totals for the whole history. Reset
  restores all entries. Filters are per-visit and do not mark or remove entries.
- New since last visit uses the existing browser-local markers, so a first visit has none.
  Query links and date-range filters are deferred until the simpler controls prove insufficient.

### Follow-ups to the patch list

- Report comparison shipped 2026-11-16. Pasted scanner or ticket text filters the available patch cards by exact CVE ID,
  with unknown IDs listed separately. Closing the comparison clears the paste and restores the underlying search and status.
  The brief only covers its stories and local snapshots. A full vulnerability catalog lookup would need a different data source.

- Copy view now makes a markdown work note of the current search/status intersection,
  including local statuses, exploitation flags, source links and feed-failure notices.
  It is a snapshot, not an importable backup. Clipboard denial offers selected text;
  filtering or changing status clears that fallback. No shared status link: each browser
  still owns its own marks and snapshots.

- 2026-10-26: each CVE heading links to its CVE.org record (the official description and the
  CNA's score), built only from a validated id. The Patch Tuesday line names radar rows whose
  support ends that day (.NET dates align with Patch Tuesday by policy), read from
  `releases.json`. The previous Patch Tuesday date was dropped from the line to keep it short
  on a phone, where it sits above the first CVE. NVD was not linked as well: one record link
  is enough, and NVD often has no entry yet for a fresh CVE.

- Search covers CVE IDs, titles, summaries and sources, including retained snapshots.
  A full CVE ID selects only that CVE even when a story mentions several. Status counts
  narrow with the query; the header remains the overall workload. Search is per-visit.
  No query sharing or saved searches yet: local snapshots differ between browsers.
- Patch Tuesday line shipped 2026-10-26: computed (second Tuesday, 10:00 Pacific), never
  stored, so nothing to refresh. Left out on purpose: a calendar download (would need
  recurring-event support in `ics.js`, and most people who care already have it in their
  calendar), and other vendors' cycles (Oracle's quarterly CPU, Chrome) until one is asked for.
  It says when updates land, not what is in them; Microsoft does not publish that in advance.

- Retention is fixed: visiting the page stores validated snapshots in `patch-stories`,
  alongside existing `patch-state` marks. Current stories supersede cached copies, including
  corrections removing a CVE. Missing feeds show cached work with an incomplete-list notice.
  Cache limit is 500 stories/2 MB: resolved history is evicted first; unresolved overflow
  reports failure and preserves the old cache. Clearing site data removes both stores.
- Cross-browser patch backup shipped 2026-10-25: Export/Import on the patch list carries the
  marks and the snapshots behind them. All or nothing, imported marks win for the same CVE,
  and it cannot reopen anything (open is the absence of a mark). Real cross-device sync still
  needs a backend; see that section.

- It reads CVE ids from story titles and summaries, so it depends on the morning run naming
  them; `prompts/morning.md` now asks for that. A story that says "a critical flaw" without
  its id will never appear.
- There is no severity sort: the stories give CVSS inconsistently, and inventing an order
  would be worse than ordering by date. **Exploitation is recorded (2026-10-27):** a story's
  optional `exploited` array names the CVEs its source reports attacked in the wild, and those
  sort first with an Exploited badge. The night run that added it seeded three stories from
  their own summaries; the morning run fills it from then on. Not done: an exploited badge on
  the home page (the patch list is where triage happens, and the home page is short of room) and
  reading exploitation from story text (negations like "no exploitation reported" make that a
  badge nobody could trust).
- An "N open" count on the home page would make it visible without a visit. It was left
  out because the home page controls are already the biggest cost on a phone.

### Follow-ups to the archive

- Copy view includes only the displayed stories, in week order, with publication and
  retirement dates and explainable stack matches. Clipboard denial reveals a manual-copy
  note. Copy link now preserves category, query, Mine and week grouping, including empty views.
  Mine uses the recipient's local stack; a link cannot freeze the archive as stories age out.
- **It launched with two stories on purpose.** Of the 17 the first morning run dropped,
  most were removed for being wrong (a homepage link, unverified claims, duplicates of live
  stories) or had day-one dates that could not be verified, and the archive must not quietly
  bring those back. It grows from the next morning run, which moves retirees in.
- Category pills, text search, `Mine` stack filtering, `Published week` / `Retired week`
  grouping, visible publication and retirement dates on phones, and `Save` / `Saved` buttons
  shipped on 2026-10-25. Filter state is per-visit so returning to the archive always shows
  the full history first. Explicit links restore `cat`, `q`, `mine=1` and `by=retired`.
  The news page's existing `archive.html?q=` links still work. URL filters are not stored.

### Follow-ups to date checking

- 11 of 18 pages state no machine-readable publication date. Two kinds are ignored on
  purpose, because reading them would produce false "wrong" results: `<time>` elements
  (one Tech Community page carries an unrelated 2017 stamp) and Microsoft Learn's `ms.date`,
  which is a revision date. Do not loosen the extraction without a case showing it is
  safe. A false "wrong" is worse than "not stated".
- Sites that block automated requests (cybersecuritynews.com, redmondmag.com) cannot be
  date-checked. Do not make the checker impersonate a browser to get past that.

### Follow-ups to the browser tools (JSON tools, JWT decoder)

- Retry budget (`/retry`) shows fixed/doubling delays with a cap, optional full jitter and
  all-timeout completion bounds. The first attempt starts immediately, retries are additional,
  and the budget is compared rather than silently cutting the plan short. It sends no requests.
  SDK-specific defaults, Retry-After and nested retry policies are excluded: those depend on
  a real client and server. No generated config until one particular SDK is explicitly wanted.

- JSON Pointer (`/pointer`) resolves plain pointers and # fragments over source tokens,
  preserving large numbers and string escapes. Root/parent/child navigation stays in the tab;
  duplicate target keys fail instead of silently selecting one. JSONPath, wildcard queries,
  editing and persisted payloads were deferred to keep this a precise lookup tool.

- Version ranges (`/versions`, 2026-10-29) reads npm ranges as node-semver 7.8.4 does and NuGet
  ranges as the .NET 10 SDK's NuGet.Versioning does; both were checked against those libraries on
  tens of thousands of generated cases. **Floating NuGet versions (`1.*`, `1.0.0-beta*`) are refused**:
  their prerelease-prefix rules are subtle and which one restore takes depends on the feed. If
  wanted, port NuGet's FloatRange.Satisfies and test it against the SDK the same way. Not done:
  npm's includePrerelease/loose options, pnpm/yarn workspace: protocols, Maven/pip ranges.
  When node-semver or NuGet change their rules, update the version named on the page and in the test.
- Hidden characters (`/hidden`, 2026-10-30): bidi controls with per-line open/close tracking (embeddings
  closed by PDF, isolates by PDI), tag characters decoded to the text they hide, zero-width/BOM/Hangul fillers,
  unusual spaces, C0/C1 controls, other Cf generically, and Latin words containing Cyrillic, Greek, Armenian
  or Cherokee letters. Not done: whole-word confusables (a word written entirely in Cyrillic that looks Latin)
  needs Unicode's confusables.txt skeleton table, about 6,000 mappings; worth it only if mixed-script misses real
  cases. Not done: a "strip" button. Removing a ZWJ breaks emoji and RLM is correct in Hebrew; the reveal view
  is safer than guessing which ones to delete.
- CVSS vectors (`/cvss`, 2026-10-29) scores 3.1 and 3.0 with FIRST's formulas; it agreed with an independent
  exact-decimal transcription of the specification on 100,000 generated vectors. Running FIRST's own
  calculator script locally as an oracle was refused by the sandbox (downloaded code), so it was read, not run.
  **Not done: CVSS 4.0.** Its score is a lookup in a table of macro-vectors plus a severity-distance
  interpolation, not a formula; porting it means copying FIRST's table and its reference tests. Worth
  doing once 4.0 vectors show up in the brief's own stories (NVD and GitHub publish them; MSRC still uses 3.1).
  Rejected: a severity sort on the patch list from CVSS: the stories still do not carry vectors.
- SQL connection strings (`/sql`, 2026-10-29) ports Microsoft.Data.SqlClient 7.1.1's own parser and
  constructor checks (`SqlConnectionOptions`), and was run against the real library on 60,000 generated
  strings with no differences. The oracle was `new SqlConnection(s)` for accept/refuse, since the
  builder has bugs of its own (it throws on an empty typed value and validates every duplicate, not the
  last). Not done: `AttachDbFilename` with `|DataDirectory|` (depends on the running app and needs a
  local server), System.Data.SqlClient and .NET Framework differences beyond the Encrypt default and the
  Framework-only keywords, ODBC/OLE DB/JDBC strings (recognised and pointed elsewhere, not read), and
  a "copy without the password" button (add it if people paste these into tickets). When SqlClient
  ships a new major, compare again: a console app that builds `new SqlConnection(s)` and a
  `SqlConnectionStringBuilder` per input line is the oracle, and the test's cases are its answers.
- UUID inspector (`/uuid`) handles hex text, braces and URNs, Nil/Max, variants and
  v1/v6/v7 timestamps; generation is native crypto.randomUUID v4 only. Deliberately no
  byte arrays (.NET endianness is a separate concern), bulk generation, name-based
  generation or proof of uniqueness. No refreshable content file.
- Text compare shows a line diff with before/after line numbers and final-newline changes.
  It normalizes CR/CRLF to LF and treats spaces, tabs and case as significant. Limits are
  2,000 lines/100,000 characters per side. File-byte comparison, word-level highlighting,
  whitespace-ignore options and patch-file export are deferred; nothing is stored.
- Base64 text supports standard padded Base64 and padded/unpadded Base64url, with strict
  UTF-8 and canonical padding bits. Optional whitespace removal is explicit. Binary files
  and data URLs are deferred: this is a text tool, not a file converter. Inputs are not saved.
- Base64 Copy output preserves decoded CR/CRLF from the original result. The textarea
  preview normalizes these to LF; the manual-copy fallback now explicitly explains that.
- **Signature verification was deliberately left out of the JWT decoder.** HS256 would
  need the shared secret pasted into a web page, which is exactly the habit the page exists
  to break; RS256 against the issuer's JWKS needs a network fetch to a third party, and
  for Entra ID that reveals the tenant to anyone watching the request. If it is ever
  wanted, RS256-from-pasted-JWKS via WebCrypto is the only shape that keeps the page
  offline. Decide that on purpose; do not add it as a convenience.
- Browser tools now live under one Tools link: JSON, JWT, timestamps, URL inspection,
  timer schedules, SHA-256, SAS, IPv4 CIDR, Base64 text, Text compare, Security headers, Project checker, Certificate decoder, JSON to C#/TypeScript, UUID inspector, Version ranges and SQL connection strings. Tool pages link back through All tools.
  Keep new tools in this hub instead of adding main-nav pills.
- SAS explainer shipped 2026-10-26: Storage account / service / user delegation SAS and
  Service Bus or Event Hubs tokens. Permission letters are read with Microsoft's table for
  each kind, because they differ (`p`, `f`). It never verifies (that needs the key) and never
  echoes `sig`. Connection strings: one carrying a SAS is read; one carrying a key is refused
  with a rotate-the-key message. Left out: service SAS letter ORDER checking (Azure rejects a misordered SAS itself); the 30-day "long-lived" threshold is
  this page's judgement, not a Microsoft limit. If Microsoft adds letters, they show as Unknown
  rather than being guessed, which is the signal to update the tables from Learn.
- SAS inputs now reject impossible dates, duplicate parameter names and malformed percent
  encoding/UTF-8. Oversized pastes remain intact and get a length error rather than being
  silently truncated by the input field. These checks are parser safeguards, not verification.
- Tool pages now use one All tools link back to the hub. The eighth tool, IPv4 CIDR,
  triggered the planned replacement of the three-row phone sub-navigation. Keep new tools
  on the hub; do not restore a growing list on every page.
- CIDR shows mathematical IPv4 boundaries and optional address membership, not deployable
  host counts or network reachability. IPv6 and provider-specific reserved
  addresses are deferred to keep the first slice precise. All /0–/32 ranges are supported.
- SHA-256 checks text or file bytes locally, up to 50 MiB, with an optional expected hash.
  Larger files and extra algorithms were deferred: Web Crypto reads the whole input into
  memory, and a desktop checksum tool is the better fit for large downloads. Text uses
  UTF-8/LF; File preserves exact bytes. Nothing is persisted. A checksum is not a file scan.
- URL inspection preserves the input and shows browser-normalized components, ordered
  duplicate query parameters, and one-pass decoding. It never navigates or fetches the URL.
  Editing/rebuilding URLs was deliberately left out: signed URLs may depend on exact
  spelling and parameter order. It rejects raw controls and backslashes instead of letting
  the browser silently rewrite them; malformed percent encodings remain visible.
- Timestamp input uses explicit units and requires an offset for ISO dates. Local wall-time
  input was deliberately omitted: daylight-saving transitions can make it ambiguous or nonexistent.
- Claim meanings are a hand-kept dictionary of RFC 7519, OIDC and Entra ID claims. Add
  entries as real tokens show gaps rather than trying to cover every issuer.
- Calendar export shipped: the radar downloads non-expired deadlines from its current
  filtered view. It is a file import, so later vendor changes require another download.

### Candidate pages

Each of these is useful to someone who came for the news and has ten minutes.
Release radar shipped 2026-10-24; the pattern it set (content JSON + validator entry +
morning refresh instructions + nav link) is the one to copy for the rest.

- Daily one-thing shipped 2026-10-26 as `tips.json` + a card under the news + `tips.html`.
  It launched with one tip, not backdated ones nobody saw. It sits under the news, not above:
  the controls are already the biggest cost on a phone. If the morning run skips tips for
  days, the card keeps showing an old one with its date; a staleness note was left out until
  that actually happens. Past tips now have category filters and search across titles, explanations,
  code and sources, with counts, empty states and Reset. Filters are per visit. Pagination and saved
  filters remain deferred: the retained list is small and a single search covers it.

### Needs a backend — do not build these here

- Email or push digest, comment threads, cross-device sync of read/saved state,
  server-side search, anything with a login or an API key.

## Known issues

- The patch-copy equality flake was reproduced in the latest review: separate copy clicks produced timestamps 1 ms apart.
  The fallback assertion now compares with the text from the rejecting call, with a separate timestamp-independent content
  check. The older incomplete-load failure below may be a different race; retain full output if it recurs.

- **Do not write files containing backslashes through a shell heredoc.** They are eaten:
  a regex character class `[...\]\]` arrives with one backslash too few and the file
  is a syntax error. Python raw strings through the same path are mangled the same way.
  Write such files with your editor/file-write tool rather than `cat <<EOF`, and run
  `node --check <file>` on any new .js regardless of which agent you are.
  This cost a broken deploy's worth of debugging on 2026-10-24.
- `test-patch-copy.mjs` failed once on 2026-10-31 inside `npm run check` (an assertion on the copied text
  "  Vendor · 2026-10-28"), then passed on the rerun and six standalone runs. The page under test is driven with the real
  `setTimeout`, so a timing race is the likely cause. If it fails again, save the full output before rerunning.
  On 2026-11-02 (second review) a deploy's pre-deploy check failed once with only "Node.js v26.5.0" kept from the output,
  then passed on the rerun; `test-patch-copy.mjs` passed 8 standalone runs afterwards. Unknown which script. Pipe
  `npm run deploy` through `tee` to a file so the next one is caught.
- The stack catalog only covers what has appeared in the news so far. Expect gaps for
  anything the owner runs that has not been in a story yet; add entries as they come up
  rather than trying to enumerate a whole stack up front.

- No APIM row on the release radar. The only APIM retirement found (trusted service
  connectivity, 15 Mar 2026) is over 180 days past and would trip the staleness check in
  `check.mjs`, which exists to catch unrefreshed data. It is covered in the news instead.
  If a future APIM retirement is announced, add it.

- **Escaping was audited on 2026-10-25 and is correct.** Every `innerHTML` write on every
  page was read; every interpolated value goes through `esc()` or is an internal constant,
  boolean or number. It rests on three conditions, so a change to any of them needs a
  second look:
  1. `esc()` does not neutralise a `javascript:` URL in an `href`. Links are safe only
     because both URL sources require `https://`: `check.mjs` for `news.json`/`releases.json`,
     and `saved.js` on read *and* on import for saved stories. Relax either check and
     links become an injection point.
  2. `esc()` does not escape `'`. Every interpolated attribute is double-quoted today;
     a single-quoted one would be breakable.
  3. `esc()` is copy-pasted in `index.html`, `releases.html` and `changelog.html`, and the
     three copies are identical. Change one and change all three, or extract it.
- Cloudflare Pages serves `/releases.html` as `/releases` and redirects. The nav links
  to `releases.html` because the local `python -m http.server` preview does not do
  extensionless URLs. Costs one redirect per click in production. Harmless; do not
  "fix" it by switching to `/releases` without checking the local preview still works.
- `releases.json` dates for Angular v21 and v22 are month-only upstream, stored as the
  last day of the month. If angular.dev ever publishes exact days, take them.

## Notes for future runs

- Release radar now filters by selected stack and next-60-days/ended dates; Reset filters
  leaves the selected stack intact. Date filters reset on navigation so a later visit
  cannot silently hide deadlines. Saved filter preferences were deliberately deferred.
- Radar can group by Technology (the default) or Deadline (ended, today, then UTC months).
  Grouping changes presentation only: stack/date filters and calendar export keep the same
  rows. Reset filters leaves grouping intact; a new visit starts with Technology. A separate
  calendar page was rejected because it would duplicate the radar's data and controls.
- Changed since last visit (2026-10-27): the radar remembers each row's version and end date per
  browser (`radar-seen`) and marks "was 10.0.13", "moved from <date>" or "new on the radar" on the
  next visit; the header counts them. Keyed by row NAME, like the project checker, so a renamed
  row shows as new once. First visit shows nothing. There are now three "since last visit"
  implementations (news, changelog, radar) with different shapes (url set, stamp, name map); a
  shared helper for the session-hold part would be the next step if a fourth appears. Not done:
  a changes list on the home page (the deadline banner is the home page's radar summary).
- Timeline (2026-10-26) is a third view of the same filtered rows: one accent-coloured bar per
  runtime from today to end of support, soonest first, axis to the 1 January after the latest
  date. Deliberately ONE colour: the stack colours fail a categorical-palette check (teal vs
  blue too close; green vs pink indistinguishable with deuteranopia), so identity is carried
  by each row's text, never by colour. Do not colour the bars by stack without a validated
  palette. Ended rows have no bar. Release history (when support began) is not drawn: the
  data has no start dates, and inventing them would be worse than leaving them out.

- News filters live in the page link (`?cat=&q=&hide=read&mine=1&saved=1`), not in
  localStorage. A plain visit shows every story. Do not persist filters silently — a later
  visit must not hide stories the reader did not ask to hide. Mine in the link applies only
  after a stack is selected; do not strip that parameter on the way to the picker.
- Copy view is a markdown note of the stories on screen, not a backup. Saved export remains
  the backup. Do not merge them. The note flattens story text so a title cannot become a
  heading or a link. Phone uses the button under the list, not a fixed bar.
- JSON tools formats and minifies locally, preserving large numbers and duplicate keys.
  Draft persistence was deliberately omitted: pasted payloads may contain secrets, so
  the page keeps nothing in browser storage. No morning content refresh is needed.
- The JWT decoder (2026-10-25) follows the same rules: nothing stored, nothing sent, no
  content file. It renders with DOM methods and `textContent` like the archive, so it adds
  no fourth copy of `esc()`. The tool-page CSS (`.editors`, `.editor`, `.tool-status`,
  `.tool-note`) moved from `json-tools.html` into `style.css` when the second page needed it.

- The first scheduled code review fixed theme initialization and malformed visit snapshots,
  and made live verification discover all pages/scripts/styles plus test a nested 404.
  `node scripts/test-verify.mjs` exercises the verifier against a loopback fixture; it may
  require network permission in a sandbox. It is separate from the content/deploy gate.
- Keyboard reading now uses `j`/`k` for visible cards, `o`/Enter to open a focused title,
  `r` to toggle read, `c` to copy the view, `/` to search and Escape to leave search. The help disclosure has a
  persistent letter-shortcut toggle (`letter-shortcuts` in localStorage). Focus follows
  the next visible card after Hide read removes one, and returns to search if none remain.
  Arrow-key navigation was deferred: it would compete with normal page scrolling.
- Saved stories shipped in the 2026-10-24 Codex night run. Snapshots use the
  `saved-stories` localStorage key, do not need morning refreshes, and are only on that
  browser/origin. Clearing site data removes them. A backend archive was not needed for
  this slice; a public weekly archive remains a separate candidate.
- Codex on Windows needed network escalation for `npm run dev`, `deploy`, and `verify`,
  plus filesystem escalation for Git metadata. The existing Wrangler OAuth login works;
  absent API-token environment variables alone do not mean credentials are unavailable.
- `npm run verify` now compares deployed HTML, CSS and JS bytes to local files with
  cache-busting requests, so code changes are verified even when news stamps are unchanged.
  It also compares complete parsed JSON, so schema fields added without moving the morning
  freshness stamp cannot silently fail to deploy. The loopback suite covers same-stamp drift,
  malformed JSON and a stale response that catches up on retry.

- Prompts are agent-neutral as of 2026-10-25 (Claude Code / ChatGPT-Codex / Copilot).
  `AGENTS.md` is the only real instruction file; `CLAUDE.md` and
  `.github/copilot-instructions.md` are pointers. Never fork content into them.
  Codex can report its model id in some configurations and not others; when it cannot,
  ask the owner rather than writing "unknown model". (History of the first cross-agent
  runs lives in `devlog.md`, not here.)

- (Claude Code specific) The preview pane's console buffer is per preview session, not per tab: errors from an
  earlier broken load keep showing up after the fix and make working pages look broken.
  Open a fresh tab to read a clean console. This has fooled two runs now.
- `public/_headers` is deliberately one `/*  no-cache` rule. Do not add long `max-age`
  values without content-hashed filenames; the site redeploys nightly and every file
  changes together.

- Deployed and live since 2026-10-24: https://mb.taveslabs.com, Pages project
  `morning-brief`, direct upload (no git integration — pushing a commit deploys nothing,
  only `npm run deploy` does). The Pages subdomain is `morning-brief-25w.pages.dev`;
  plain `morning-brief.pages.dev` belongs to someone else, do not link it.

- **The first morning run happened on 2026-10-25** (`claude-opus-5-5`). The seed stories
  are all replaced or re-verified, the SecurityWeek homepage link is gone, and the two
  unverified AI stories are resolved: one MCP advisory is confirmed and published, while
  the OAuth one stayed blog-only and was dropped.
- Angular is the category most likely to come up thin. There was no Angular release this
  week, and the decent sources were InfoQ and a vendor blog. Expect to lean on angular.dev,
  the angular/angular GitHub releases, and NgRx and other ecosystem releases.

- **Security headers (2026-10-26).** `_headers` sends a CSP (`default-src 'self'`,
  `connect-src 'self'`, `frame-ancestors 'none'`, `object-src`/`base-uri 'none'`) and
  `nosniff`. Its ceiling is `'unsafe-inline'` for scripts and styles, because every page keeps
  its script inline; moving those into files would let it go, which would make an injected
  inline script inert too. Not done: it touches every page for no visible change. HSTS and
  Permissions-Policy were left out: Cloudflare's edge settings own HSTS, and the site uses no
  device features for a Permissions-Policy to restrict. The local preview ignores `_headers`;
  to test a policy change for real, deploy a preview branch first
  (`npx wrangler pages deploy public --project-name=morning-brief --branch=<name>`), then run
  `node scripts/verify-live.mjs https://<name>.morning-brief-25w.pages.dev`.

- **Colour contrast is gated (2026-10-26).** `scripts/test-contrast.mjs` checks every text
  colour in both themes against BOTH the card and the page background (read stories, resolved
  CVEs and code samples sit on the page), the page-coloured text on pressed pills and the
  "affects you" badge, and that the two copies of the dark palette are identical. Page-local
  colours (a tool's own `<style>`) are not covered; they all use these variables today.

- **Short addresses (2026-10-27).** `public/_redirects` maps `/jwt`, `/json`, `/sas` and the rest
  to their tool pages, plus `/radar` and `/patch`, all 302. A new tool page fails `npm run check`
  until it gets an alias. The local preview ignores `_redirects`; test changes on a preview branch
  (`--branch=<name>`) and run `node scripts/verify-live.mjs https://<name>.morning-brief-25w.pages.dev`.
  Not added: aliases for news, archive, tips or changelog, whose addresses are already short.

- **Atom feed (2026-10-27).** `public/feed.xml` is rendered from `news.json` by
  `node scripts/feed.mjs` (the morning run does this after writing the news), and `npm run check`
  fails if it is stale. Entry ids are story URLs and dates are the published day, so a story
  carried over unchanged is not re-announced. Not done: a feed for the archive, the changelog or
  tips (one feed of the brief is what a reader subscribes to), and full article content (the
  summary is what the brief adds; the link goes to the source).

- **Security headers checker (2026-10-27).** Rules are OWASP's HTTP Headers and Session Management
  cheat sheets plus MDN's CORS page; each finding says which. It never fetches a URL (that would
  need a server, and would leak internal hostnames to one), and never echoes cookie values or
  Authorization. Left out: grading the whole response with a score (a letter grade invites
  gaming one header and ignoring the finding that matters), and a full CSP parser (it flags
  the script-source weaknesses that defeat a CSP; the rest is in OWASP's CSP cheat sheet). The
  `.findings` / `.fields` styles moved to `style.css` when this second tool needed them.

- **CVE links from the news (2026-10-27).** CVE ids in story summaries link to
  `patches.html?q=CVE-…`; the patch list pre-fills its search only from such an explicit link and,
  for a complete id, shows every status so an already-patched CVE still appears. Only the story
  TITLE marks a story read now; a CVE link is a side trip. Titles are not linkified (a title is
  already the link to the source, and nested links are invalid).

- **Project checker (2026-10-27).** `project-tools.html` (`/project`) checks a pasted project file
  against `releases.json`. It finds radar rows by NAME (`.NET N`, `Angular N`, `in-process`,
  `Service Bus legacy`, `Front Door (classic)`); `prompts/morning.md` says so. Left out on purpose:
  Node from `engines` (always a range, so any answer would be a guess), Azure OpenAI model
  versions in Bicep (the deployment's `name` is free text, so false matches), transitive
  packages (needs the restore graph; the page points at `dotnet list package --include-transitive`),
  and pasting several files at once (one file at a time keeps the JSON detection honest).
  When the radar gains a retirement that a file can show (a package or a resource type), add
  a rule to `RETIRED` with its Learn source.

- **Certificate decoder (2026-10-27).** `cert-tools.html` (`/cert`) decodes X.509 locally and refuses
  private keys. Left out on purpose: signature/chain verification, revocation and trust-store checks
  (need the issuer and the network), PFX/PKCS#12 input (password-protected and carries the private
  key, which this page refuses by design), CSR decoding (a different structure; add it if asked) and
  fetching a live site's certificate (needs a server). The example chain's leaf expires 2027-10-27;
  after that the example shows an "expired" finding, which is still a fair demo. Regenerate it with
  OpenSSL then if a cleaner example is wanted, and update `scripts/test-cert-tools.mjs` with it.
- **Hardening checklist (2026-10-27).** `hardening.html` (`/harden`) lists 19 settings in seven areas,
  each sourced from Microsoft Learn, angular.dev, OWASP or the MCP spec, with ticks stored by item id
  in this browser (`hardening-done`). Ids are permanent: `prompts/morning.md` says so and why. It sits
  on the Tools hub because the nav is full. Left out on purpose: per-project lists (one list until
  someone asks for more; per-project means naming and managing projects), a score or grade (it would
  invite ticking for the number), Node/npm items (nothing on this stack's radar needed one yet), and
  items the sources only imply. Possible next step if it earns use: link a news story to the item it
  is about.
- Hardening checklist copies as a markdown task list (2026-10-30): "Copy what's left" for a backlog, "Copy all"
  with ticked items as `[x]`, grouped by area with the why and official source under each. The note says ticks
  are one browser's. Not done: creating the issue directly (needs a GitHub token, so a backend).
- Hardening ticks now have Export and preview-before-import JSON backups. Import merges
  current IDs, preserves existing ticks and reports unknown/retired IDs; a blocked write
  leaves the old state intact. No replacement mode or cross-device sync: clearing ticks
  remains a separate explicit action. Backups carry IDs only, never checklist content.
  Long setting names in checklist labels wrap on phones; functionsRuntimeAdminIsolationEnabled
  previously widened the page by one pixel at 375px with a desktop scrollbar.
- **JSON to C# and TypeScript (2026-10-28).** `type-tools.html` (`/types`) infers types from one pasted
  sample. Numbers are typed from their source text via `JSON.parse`'s reviver `context.source`
  (Chrome/Node; where a browser lacks it the page says 10.0 may have read as a whole number).
  Output: sealed classes with `{ get; set; }`, `[JsonPropertyName]` on every renamed member, `= []`
  collection expressions (C# 12), `JsonElement` for anything it cannot type. Left out on purpose:
  records/`required`/`init` styles and a decimal toggle (one honest default beats a settings
  panel; the page says to swap double for decimal on money), singularising array names
  (`OrdersItem`, never a wrong English guess), merging identical nested shapes into one type,
  enums from repeated strings and DateTime detection from ISO strings (both guesses from one
  sample), and TypeScript unions for mixed types (`unknown`, matching C#'s `JsonElement`).
