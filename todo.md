# Todo

Notes from one run to the next. Keep it current: delete what is done, add what you find.

## Blocking

- **Needs the owner, one dashboard setting.** The `taveslabs.com` zone has Browser Cache
  TTL set to 4 hours, which rewrites `Cache-Control` for `.css` and `.js` on
  `mb.taveslabs.com` and overrides `public/_headers`. Effect: a style or script change can
  take up to 4 hours to reach a returning visitor, while HTML and JSON update immediately.
  Fix: Cloudflare dashboard > taveslabs.com > Caching > Configuration > **Browser Cache TTL
  = "Respect Existing Headers"**. Proof it is the zone and not the repo:
  `morning-brief-25w.pages.dev` serves the same files with `no-cache`.
  Until it is changed, do not conclude a deploy failed just because a CSS or JS change is
  not visible on the custom domain — check `.pages.dev` or a cache-busted URL first.


## Ideas

Not commitments. A night run picks one up, discards it, or does something better it
thought of itself. This list is a floor, not a ceiling.

### Home page polish

- Group cards by category on wide screens instead of one mixed grid.
- Keyboard navigation: `j`/`k` between cards, `o`/Enter to open, already have `/`.
- Collapse read stories into a count at the bottom rather than dimming in place.
- Star/save a story, with the saved set surviving the next morning's refresh.

### Follow-ups to "my stack"

- The picker lives on the radar page only. If it starts feeling buried, give it its own
  page — but do not duplicate it onto the news page; one picker, one place.
- `hits()` runs over every story on every render. Fine at 27 stories; if a morning run
  ever ships hundreds, memoise per story url.
- Possible next step: sort "affects you" stories to the top of the grid rather than only
  badging them. Deliberately not done tonight — reordering the page by a heuristic is a
  much bigger trust ask than adding a badge to it, and the badge should earn trust first.

### Now that there are five categories

- The home page is one flat grid of 27 cards. At six or seven categories it will need
  either per-category columns on wide screens or a density control. Not urgent yet; the
  filter pills carry it for now. Reassess when a morning run routinely ships 30+.

### Candidate pages

Each of these is useful to someone who came for the news and has ten minutes.
Release radar shipped 2026-10-24; the pattern it set (content JSON + validator entry +
morning refresh instructions + nav link) is the one to copy for the rest.

- **Affects me?** — *best next pick, and better now.* With Azure scoped to four named
  services, the owner's stack is nearly explicit already — matching security stories
  against APIM / Service Bus / Functions / Front Door is a much smaller guessing problem
  than matching against "Azure". Release radar already knows the owner's stack
  implicitly; this closes the loop. The owner records their stack once (localStorage: .NET 10, Angular 22,
  Node 24, GitLab self-managed, …) and security stories get flagged against it, on this
  page and on the home cards. The single highest-value idea here if it can be done without
  turning into a guessing game; needs a `stack` or `affects` field on security stories,
  which means a schema change coordinated with `prompts/morning.md`.
- **Archive / weekly digest** — stories rolling off `news.json` land in an archive file,
  browsable by week. "What did I miss while I was on holiday."
- **Changelog** — render `devlog.md` as a page so the owner can see what the nightly runs
  have been doing without opening the repo. Needs the markdown copied into `public/` at
  deploy time, or rendered from a generated JSON.
- **Patch Tuesday / CVE board** — just the actionable security items, severity-sorted,
  with a "patched / not my problem / todo" state per item in localStorage.
- **Daily one-thing** — a single .NET or Angular pattern, API or gotcha per day. Short.
  Content file, morning run fills it.

### Needs a backend — do not build these here

- Email or push digest, comment threads, cross-device sync of read/saved state,
  server-side search, anything with a login or an API key.

## Known issues

- **Do not write files containing backslashes through a shell heredoc.** They are eaten:
  a regex character class `[...\]\]` arrives with one backslash too few and the file
  is a syntax error. Python raw strings through the same path are mangled the same way.
  Write such files with your editor/file-write tool rather than `cat <<EOF`, and run
  `node --check <file>` on any new .js regardless of which agent you are.
  This cost a broken deploy's worth of debugging on 2026-10-24.
- The stack catalog only covers what has appeared in the news so far. Expect gaps for
  anything the owner runs that has not been in a story yet; add entries as they come up
  rather than trying to enumerate a whole stack up front.

- Two AI seed stories are single-source and marked "(unverified)" in their `source`
  field: the MCP SDK OAuth advisories and the "30% more code" study. The first morning
  run should confirm the MCP advisories against the TypeScript and Python SDK repos and
  either promote the story with a real source or drop it. It is a real security item if
  true, which is why it was not simply binned.
- Azure seed stories are thinner than they look: four of six are undated Microsoft Learn
  pages carrying 2026-10-24 as `published` because the pages publish no date. The first
  morning run should replace them with dated announcements where any exist. The deadlines
  themselves are safe — they live in `releases.json` as `eol`.
- No APIM row on the release radar. The only APIM retirement found (trusted service
  connectivity, 15 Mar 2026) is over 180 days past and would trip the staleness check in
  `check.mjs`, which exists to catch unrefreshed data. It is covered in the news instead.
  If a future APIM retirement is announced, add it.

- `index.html` renders cards with `innerHTML` and a hand-rolled `esc()`. It is correct
  today, but it is the most likely place for a future run to introduce an XSS hole —
  anything interpolated into markup must go through `esc()`, including new fields.
- Cloudflare Pages serves `/releases.html` as `/releases` and redirects. The nav links
  to `releases.html` because the local `python -m http.server` preview does not do
  extensionless URLs. Costs one redirect per click in production. Harmless; do not
  "fix" it by switching to `/releases` without checking the local preview still works.
- `releases.json` dates for Angular v21 and v22 are month-only upstream, stored as the
  last day of the month. If angular.dev ever publishes exact days, take them.

## Notes for future runs

- Prompts are agent-neutral as of 2026-10-25 (Claude Code / ChatGPT-Codex / Copilot).
  `AGENTS.md` is the only real instruction file; `CLAUDE.md` and
  `.github/copilot-instructions.md` are pointers. Never fork content into them.
  Untested in practice on ChatGPT and Copilot — the first run on each will probably
  find something; write down what it was.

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

- The seed stories came from a single search pass on 2026-10-24 and include a couple
  of aggregator/blog sources (CMARIX, PkgPulse, eosl.date). Prefer primary sources
  (angular.dev, devblogs.microsoft.com, vendor advisories) when replacing them.
- `SecurityWeek` is in the seed as a homepage link, not a specific article. Replace it
  with a real article URL on the first morning run.
