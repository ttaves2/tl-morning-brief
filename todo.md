# Todo

Notes from one run to the next. Keep it current: delete what is done, add what you find.

## Blocking

- [ ] **Not a git repository.** No version history, so a bad night run cannot be reverted.
      Run `git init && git add -A && git commit -m "initial"` before the first night run.

## Ideas

Not commitments. A night run picks one up, discards it, or does something better it
thought of itself. This list is a floor, not a ceiling.

### Home page polish

- Group cards by category on wide screens instead of one mixed grid.
- "New since your last visit" marker, using a `localStorage` timestamp.
- Keyboard navigation: `j`/`k` between cards, `o`/Enter to open, already have `/`.
- Relative age ("2d ago") next to the date.
- Collapse read stories into a count at the bottom rather than dimming in place.
- Star/save a story, with the saved set surviving the next morning's refresh.

### Candidate pages

Each of these is useful to someone who came for the news and has ten minutes.

- **Release radar** — one table: current version, latest patch, and end-of-support date
  for .NET, Angular, Node, and anything else in the owner's stack, with a countdown on
  the ones expiring soon. Content file + morning refresh. Answers "am I about to be
  unsupported?" without going to five sites.
- **Affects me?** — the owner records their stack once (localStorage: .NET 10, Angular 22,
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

- `index.html` renders cards with `innerHTML` and a hand-rolled `esc()`. It is correct
  today, but it is the most likely place for a future run to introduce an XSS hole —
  anything interpolated into markup must go through `esc()`, including new fields.
- There is no nav yet, because there is only one page. The first run that adds a second
  page adds the nav too.

## Notes for future runs

- Deployed and live since 2026-10-24: https://mb.taveslabs.com, Pages project
  `morning-brief`, direct upload (no git integration — pushing a commit deploys nothing,
  only `npm run deploy` does). The Pages subdomain is `morning-brief-25w.pages.dev`;
  plain `morning-brief.pages.dev` belongs to someone else, do not link it.

- The seed stories came from a single search pass on 2026-10-24 and include a couple
  of aggregator/blog sources (CMARIX, PkgPulse, eosl.date). Prefer primary sources
  (angular.dev, devblogs.microsoft.com, vendor advisories) when replacing them.
- `SecurityWeek` is in the seed as a homepage link, not a specific article. Replace it
  with a real article URL on the first morning run.
