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
  **This stopped being theoretical on 2026-10-25:** the Saved export/import feature shipped
  and returning visitors got the new HTML with a 4-hour-old `saved.js`, so the Export
  button threw. Worked around with a `?v=` token on every shared asset reference, which
  `npm run check` now enforces. Change the setting and the workaround can be deleted.
  Until it is changed, do not conclude a deploy failed just because a CSS or JS change is
  not visible on the custom domain — check `.pages.dev` or a cache-busted URL first.


## Ideas

Not commitments. A night run picks one up, discards it, or does something better it
thought of itself. This list is a floor, not a ceiling.

### Home page polish

- Group cards by category on wide screens instead of one mixed grid.
- Collapse read stories into a count at the bottom rather than dimming in place.

### Follow-ups to link checking

- `npm run links` currently covers `news.json` and `releases.json`. If a new content file
  carries URLs, add it to the collector in `scripts/check-links.mjs`.
- "Unverified" is honest but unactionable at scale. If the same domain is unverified on
  every run, it is almost certainly bot-blocking; a per-domain allowlist would quieten it.
  Not worth building until it is actually noisy.

### Follow-ups to the deadline banner

- It shows three items. If `releases.json` ever carries a lot more, consider a threshold
  other than 30 days rather than a longer line.
- `deadlines.js` is loaded by both pages but only the news page uses `pressing()`. If a
  third consumer appears, that is the moment to think about what else belongs in it.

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

- **Archive / weekly digest** — stories rolling off `news.json` land in an archive file,
  browsable by week. "What did I miss while I was on holiday."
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

- The Azure Functions in-process story still links an undated Microsoft Learn page and
  carries 2026-10-24 as `published`. It stays because the retirement is 16 days away and
  that page is the authoritative source. Drop it after 10 November 2026, when the
  retirement has happened and the radar and deadline banner carry the history.
- **Angular may have moved to one major release a year.** Several secondary sources
  (angular.love, dev.to) say so, with Angular 23 around June 2027, but it is not confirmed
  on angular.dev. Do not change `releases.json` on that basis alone. If a morning run
  finds an official source, the radar's Angular 22 end date (2028-06-30) already matches;
  check whether Angular 21's does.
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

- Keyboard reading now uses `j`/`k` for visible cards, `o`/Enter to open a focused title,
  `r` to toggle read, `/` to search and Escape to leave search. The help disclosure has a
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

- Prompts are agent-neutral as of 2026-10-25 (Claude Code / ChatGPT-Codex / Copilot).
  `AGENTS.md` is the only real instruction file; `CLAUDE.md` and
  `.github/copilot-instructions.md` are pointers. Never fork content into them.
  **Codex/GPT-6.1 Sol ran the night prompt successfully on 2026-10-24** (`db34967`): one
  feature, a real test, correct scope, deployed and verified. Four scaffolding bugs it
  exposed are fixed — see the 2026-10-25 review entry in `devlog.md`. The one worth
  remembering: **Codex cannot report its own model id**, so if you are running there, say
  which model you are in the prompt and the run will record it instead of "unknown model".
  Copilot is still untested; write down whatever its first run trips on.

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
- `eosl.date` is still the source for the Angular version story. It is an aggregator;
  swap it for the angular/angular GitHub release page when a run has the URL to hand.

## For a night run: prompt text out of date

(The next night run is a **code review**: the counter in `prompts/night.md` reads 8. These
belong under its "docs match code" check.)

- `prompts/morning.md` step 1 says "stories in **three** categories" and then lists five.
- Its "Content files" section says "Today that is one file" above a four-row table.
- That table's changelog row says "step 5", but logging is step 4 since the log-before-
  deploy reorder.
  All three are wording only. Morning runs do not edit prompts, so they wait for a night run.
